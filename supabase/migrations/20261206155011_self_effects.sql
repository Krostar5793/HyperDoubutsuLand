-- =========================================================
-- 自爆技と、使った本人（自分）への効果
--   Skills.self_faint     : 使ったあと、自分は倒れる（自爆）
--   Skills.self_hp_percent: 使ったあと、自分の HP が最大 HP のこの % だけ増える（マイナスで減る。反動など）
--   Skill_Effects.to_self / Skill_Buffs.to_self: true なら、特技の相手ではなく自分にかける
--     （状態異常・ステータスアップ・デバフ解除。耐性・反射はなし。確率は chance）
--   自分への効果は、相手への効果がすべて終わったあとに 1 回だけ（当たらなくても）。計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Skills"
  add column self_faint boolean not null default false,
  add column self_hp_percent numeric check (self_hp_percent between -100 and 100 and self_hp_percent <> 0);

alter table public."Skill_Effects" add column to_self boolean not null default false;
alter table public."Skill_Effects" drop constraint "Skill_Effects_pkey";
alter table public."Skill_Effects" add primary key (skill_id, status_effect_id, to_self);

alter table public."Skill_Buffs" add column to_self boolean not null default false;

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
    crit_rate = (p_skill->>'crit_rate')::numeric,
    skill_type_id = (p_skill->>'skill_type_id')::bigint,
    self_faint = coalesce((p_skill->>'self_faint')::boolean, false),
    self_hp_percent = nullif((p_skill->>'self_hp_percent')::numeric, 0)
  where id = sid;
  if not found then
    raise exception '特技が見つかりません';
  end if;

  delete from public."Skill_Effects" where skill_id = sid;
  insert into public."Skill_Effects" (skill_id, status_effect_id, chance, to_self)
  select distinct on (e.status_effect_id, coalesce(e.to_self, false)) sid, e.status_effect_id, coalesce(e.chance, 100), coalesce(e.to_self, false)
    from jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as e(status_effect_id bigint, chance numeric, to_self boolean);

  -- パッシブ特技の効果（p_passives が null なら変えない）
  if p_passives is not null then
    delete from public."Skill_Passives" where skill_id = sid;
    insert into public."Skill_Passives" (
      skill_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
      target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, ord);
  end if;
  -- ステータスアップ・デバフ解除（p_buffs が null なら変えない）
  if p_buffs is not null then
    delete from public."Skill_Buffs" where skill_id = sid;
    insert into public."Skill_Buffs" (skill_id, sort_order, kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, to_self)
    select sid, (b.ord - 1)::int, b.kind, b.stat, b.stats, b.status_ids, b.percent, b.turns_min, b.turns_max, coalesce(b.chance, 100), coalesce(b.to_self, false)
      from rows from (jsonb_to_recordset(p_buffs) as (
        kind text, stat text, stats text[], status_ids bigint[], percent numeric, turns_min int, turns_max int, chance numeric, to_self boolean
      )) with ordinality as b(kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, to_self, ord);
  end if;
  -- パッシブ特技は追加効果（状態異常の付与・ステータスアップなど）を持たない
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
    delete from public."Skill_Buffs" where skill_id = sid;
    update public."Skills" set self_faint = false, self_hp_percent = null where id = sid;
  end if;

  return sid;
end;
$$;



revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;
