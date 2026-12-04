-- =========================================================
-- 特技ごとのヒット数: hits_min〜hits_max 回。最小回数のあと hits_chance（%）の確率で 1 回ずつ追加（失敗したら終わり）
--   パッシブ特技の複数回ヒットと重なったときは、最小・最大・確率をそれぞれ大きい方で使う（src/lib/game/battle.ts）
-- =========================================================
alter table public."Skills"
  add column hits_min int not null default 1,
  add column hits_max int not null default 1,
  add column hits_chance numeric not null default 0,
  add constraint "Skills_hits" check (
    hits_min between 1 and 10 and hits_max between hits_min and 10 and hits_chance between 0 and 100
  );

create or replace function public.save_skill(
  p_skill_id bigint, p_skill jsonb, p_effects jsonb, p_passives jsonb default null, p_buffs jsonb default null
)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  sid bigint := p_skill_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけが特技を編集できます';
  end if;

  if sid is null then
    insert into public."Skills" (name) values (coalesce(nullif(p_skill->>'name', ''), '新しい特技'))
    returning id into sid;
  end if;

  update public."Skills" set
    name = coalesce(nullif(p_skill->>'name', ''), name),
    description = nullif(p_skill->>'description', ''),
    category = coalesce(p_skill->>'category', 'attack'),
    attack_stat = coalesce(p_skill->>'attack_stat', 'atk'),
    defense_stat = coalesce(p_skill->>'defense_stat', 'def'),
    power = coalesce((p_skill->>'power')::numeric, 100),
    mp_cost = coalesce((p_skill->>'mp_cost')::int, 0),
    target = coalesce(p_skill->>'target', 'enemy'),
    accuracy = coalesce((p_skill->>'accuracy')::numeric, 100),
    element_id = (p_skill->>'element_id')::bigint,
    slot_cost = coalesce((p_skill->>'slot_cost')::int, 1),
    hits_min = coalesce((p_skill->>'hits_min')::int, 1),
    hits_max = coalesce((p_skill->>'hits_max')::int, coalesce((p_skill->>'hits_min')::int, 1)),
    hits_chance = coalesce((p_skill->>'hits_chance')::numeric, 0)
  where id = sid;
  if not found then
    raise exception '特技が見つかりません';
  end if;

  delete from public."Skill_Effects" where skill_id = sid;
  insert into public."Skill_Effects" (skill_id, status_effect_id, chance)
  select sid, e.status_effect_id, coalesce(e.chance, 100)
    from jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as e(status_effect_id bigint, chance numeric);

  -- パッシブ特技の効果（p_passives が null なら変えない）
  if p_passives is not null then
    delete from public."Skill_Passives" where skill_id = sid;
    insert into public."Skill_Passives" (
      skill_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
      target_skill_id, target_element_id, target_category, min_count, max_count
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, ord);
  end if;
  -- ステータスアップ・デバフ解除（p_buffs が null なら変えない）
  if p_buffs is not null then
    delete from public."Skill_Buffs" where skill_id = sid;
    insert into public."Skill_Buffs" (skill_id, sort_order, kind, stat, stats, percent, turns_min, turns_max, chance)
    select sid, (b.ord - 1)::int, b.kind, b.stat, b.stats, b.percent, b.turns_min, b.turns_max, coalesce(b.chance, 100)
      from rows from (jsonb_to_recordset(p_buffs) as (
        kind text, stat text, stats text[], percent numeric, turns_min int, turns_max int, chance numeric
      )) with ordinality as b(kind, stat, stats, percent, turns_min, turns_max, chance, ord);
  end if;
  -- パッシブ特技は追加効果（状態異常の付与・ステータスアップなど）を持たない
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
    delete from public."Skill_Buffs" where skill_id = sid;
  end if;

  return sid;
end;
$$;


revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;
