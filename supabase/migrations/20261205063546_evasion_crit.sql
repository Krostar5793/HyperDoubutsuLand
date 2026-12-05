-- =========================================================
-- 回避率と会心率
--   Skills.crit_rate: 特技ごとの会心率（%。空なら標準の 5%）
--   パッシブ特技・装備の効果に evasion（攻撃の回避率。ポイント）と crit_rate（会心率。ポイント。対象を選べる）を追加
--   計算は src/lib/game/battle.ts の hitRateOf / critRateOf
-- =========================================================
alter table public."Skills" add column crit_rate numeric check (crit_rate is null or crit_rate between 0 and 100);

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'status_resist', 'status_resist_step', 'skill_mp', 'skill_power', 'skill_chance',
  'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'status_resist', 'status_resist_step', 'skill_mp', 'skill_power', 'skill_chance',
  'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate'
));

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
    hits_chance = coalesce((p_skill->>'hits_chance')::numeric, 0),
    hits_only = coalesce((p_skill->>'hits_only')::boolean, false),
    crit_rate = (p_skill->>'crit_rate')::numeric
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
