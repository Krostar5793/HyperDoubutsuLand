-- =========================================================
-- カウンターの発動率
--   Skill_Passives.chance / Equipment_Effects.chance: 発動率（%。null なら 100%）。いまはカウンター（counter）で使う
--   計算は src/lib/game/battle.ts（runCounters）
-- =========================================================

alter table public."Skill_Passives" add column chance numeric check (chance is null or chance between 0 and 100);
alter table public."Equipment_Effects" add column chance numeric check (chance is null or chance between 0 and 100);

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
    self_hp_percent = nullif((p_skill->>'self_hp_percent')::numeric, 0),
    self_condition = coalesce(nullif(p_skill->>'self_condition', ''), 'always'),
    drain_percent = nullif((p_skill->>'drain_percent')::numeric, 0),
    stat_curve = case
      when jsonb_typeof(p_skill->'stat_curve') = 'array' and jsonb_array_length(p_skill->'stat_curve') > 0 then p_skill->'stat_curve'
    end,
    -- HP・MP のときだけ使う
    stat_ref_percent = case
      when coalesce(p_skill->>'attack_stat', 'atk') in ('hp', 'mp') then nullif((p_skill->>'stat_ref_percent')::numeric, 0)
    end,
    -- 攻撃の特技だけ
    ignore_substitute = coalesce(p_skill->>'category', 'attack') = 'attack' and coalesce((p_skill->>'ignore_substitute')::boolean, false),
    speed_mod = nullif((p_skill->>'speed_mod')::int, 0),
    status_bonus = case
      when jsonb_typeof(p_skill->'status_bonus') = 'array' and jsonb_array_length(p_skill->'status_bonus') > 0 then p_skill->'status_bonus'
    end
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
      target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id, s.chance
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint, chance numeric
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, ord);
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
    update public."Skills" set self_faint = false, self_hp_percent = null, self_condition = 'always', drain_percent = null, stat_curve = null, status_bonus = null, stat_ref_percent = null, speed_mod = null where id = sid;
  end if;

  return sid;
end;
$$;

revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;


create or replace function public.save_equipment(p_id bigint, p_equipment jsonb, p_effects jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := p_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけが装備を編集できます';
  end if;
  if eid is null then
    insert into public."Equipments" (name) values (coalesce(nullif(p_equipment->>'name', ''), '新しい装備')) returning id into eid;
  end if;
  update public."Equipments" set
    name = coalesce(nullif(p_equipment->>'name', ''), name),
    description = nullif(p_equipment->>'description', ''),
    image_path = nullif(p_equipment->>'image_path', ''),
    growth_per_level = coalesce((p_equipment->>'growth_per_level')::numeric, 10),
    sell_price = (p_equipment->>'sell_price')::int
  where id = eid;
  if not found then
    raise exception '装備が見つかりません';
  end if;
  delete from public."Equipment_Effects" where equipment_id = eid;
  insert into public."Equipment_Effects" (
    equipment_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
    target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance
  )
  select eid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
         s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id, s.chance
    from rows from (jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as (
      effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
      target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint, chance numeric
    )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, ord);
  return eid;
end;
$$;
