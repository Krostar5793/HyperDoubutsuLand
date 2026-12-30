-- 蘇生の特技: 回復の特技（対象が味方 1 体・味方全体）に「倒れた味方を確率で生き返らせる」を付けられるようにする
--   revive_chance    : 生き返る確率（%）。null なら蘇生の特技ではない（ふつうの回復）
--   revive_hp_percent: 生き返ったときの HP（最大 HP の %）
alter table public."Skills"
  add column revive_chance numeric check (revive_chance between 0 and 100),
  add column revive_hp_percent numeric not null default 50 check (revive_hp_percent between 1 and 100);

create or replace function public.save_skill(p_skill_id bigint, p_skill jsonb, p_effects jsonb, p_passives jsonb DEFAULT NULL::jsonb, p_buffs jsonb DEFAULT NULL::jsonb, p_gamble jsonb DEFAULT NULL::jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sid bigint := p_skill_id;
  gk text;
begin
  if not public.is_admin() then
    raise exception '管理者だけが特技を編集できます';
  end if;

  if sid is null then
    insert into public."Skills" (name) values (coalesce(nullif(p_skill->>'name', ''), '新しい特技'))
    returning id into sid;
  end if;

  gk := case when coalesce(p_skill->>'category', 'attack') = 'passive' then null else nullif(p_skill->>'gamble_kind', '') end;

  update public."Skills" set
    name = coalesce(nullif(p_skill->>'name', ''), name),
    description = nullif(p_skill->>'description', ''),
    category = coalesce(p_skill->>'category', 'attack'),
    attack_stat = coalesce(p_skill->>'attack_stat', 'atk'),
    defense_stat = coalesce(p_skill->>'defense_stat', 'def'),
    power = coalesce((p_skill->>'power')::numeric, 100),
    mp_cost = coalesce((p_skill->>'mp_cost')::int, 0),
    target = case when gk is not null then 'self' else coalesce(p_skill->>'target', 'enemy') end,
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
    stat_ref_percent = case
      when coalesce(p_skill->>'attack_stat', 'atk') in ('hp', 'mp') then nullif((p_skill->>'stat_ref_percent')::numeric, 0)
    end,
    ignore_substitute = coalesce(p_skill->>'category', 'attack') in ('attack', 'support') and coalesce((p_skill->>'ignore_substitute')::boolean, false),
    speed_mod = nullif((p_skill->>'speed_mod')::int, 0),
    revive_chance = case
      when coalesce(p_skill->>'category', 'attack') = 'heal' and coalesce(p_skill->>'target', 'enemy') in ('ally', 'all_allies')
        then least(100, greatest(0, (p_skill->>'revive_chance')::numeric))
    end,
    revive_hp_percent = least(100, greatest(1, coalesce((p_skill->>'revive_hp_percent')::numeric, 50))),
    status_bonus = case
      when jsonb_typeof(p_skill->'status_bonus') = 'array' and jsonb_array_length(p_skill->'status_bonus') > 0 then p_skill->'status_bonus'
    end,
    gamble_kind = gk,
    slot_reels = coalesce((p_skill->>'slot_reels')::int, 3),
    slot_speed = coalesce((p_skill->>'slot_speed')::numeric, 6),
    slot_power_rate = coalesce((p_skill->>'slot_power_rate')::numeric, 100),
    slot_chance_rate = coalesce((p_skill->>'slot_chance_rate')::numeric, 100)
  where id = sid;
  if not found then
    raise exception '特技が見つかりません';
  end if;

  delete from public."Skill_Effects" where skill_id = sid;
  insert into public."Skill_Effects" (skill_id, status_effect_id, chance, to_self)
  select distinct on (e.status_effect_id, coalesce(e.to_self, false)) sid, e.status_effect_id, coalesce(e.chance, 100), coalesce(e.to_self, false)
    from jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as e(status_effect_id bigint, chance numeric, to_self boolean);

  if p_passives is not null then
    delete from public."Skill_Passives" where skill_id = sid;
    insert into public."Skill_Passives" (
      skill_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
      target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, dice_face, slot_symbol_id
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id, s.chance, s.dice_face, s.slot_symbol_id
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint, chance numeric,
        dice_face int, slot_symbol_id bigint
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, dice_face, slot_symbol_id, ord);
  end if;
  if p_buffs is not null then
    delete from public."Skill_Buffs" where skill_id = sid;
    insert into public."Skill_Buffs" (skill_id, sort_order, kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, to_self)
    select sid, (b.ord - 1)::int, b.kind, b.stat, b.stats, b.status_ids, b.percent, b.turns_min, b.turns_max, coalesce(b.chance, 100), coalesce(b.to_self, false)
      from rows from (jsonb_to_recordset(p_buffs) as (
        kind text, stat text, stats text[], status_ids bigint[], percent numeric, turns_min int, turns_max int, chance numeric, to_self boolean
      )) with ordinality as b(kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, to_self, ord);
  end if;
  if gk is null then
    delete from public."Skill_Gamble" where skill_id = sid;
  elsif p_gamble is not null then
    delete from public."Skill_Gamble" where skill_id = sid;
    if gk = 'dice' then
      insert into public."Skill_Gamble" (skill_id, kind, sort_order, face, weight, result_skill_id)
      select sid, 'face', f.face, f.face, greatest(0, coalesce(f.weight, 1)), f.skill_id
        from (select distinct on (x.face) x.* from jsonb_to_recordset(coalesce(p_gamble->'faces', '[]'::jsonb)) as x(face int, weight numeric, skill_id bigint) order by x.face) f
       where f.face between 1 and 20;
    else
      insert into public."Skill_Gamble" (skill_id, kind, sort_order, symbol_id, count, result_skill_id)
      select sid, 'symbol', (s.ord - 1)::int, s.symbol_id, least(50, greatest(1, coalesce(s.count, 1))), s.skill_id
        from rows from (jsonb_to_recordset(coalesce(p_gamble->'symbols', '[]'::jsonb)) as (symbol_id bigint, count int, skill_id bigint))
        with ordinality as s(symbol_id, count, skill_id, ord)
       where s.symbol_id is not null;
      insert into public."Skill_Gamble" (skill_id, kind, sort_order, weight, result_skill_id)
      select sid, 'miss', (m.ord - 1)::int, greatest(0, coalesce(m.weight, 1)), m.skill_id
        from rows from (jsonb_to_recordset(coalesce(p_gamble->'miss', '[]'::jsonb)) as (skill_id bigint, weight numeric))
        with ordinality as m(skill_id, weight, ord)
       where m.skill_id is not null;
    end if;
  end if;
  if exists (
    select 1 from public."Skill_Gamble" g join public."Skills" r on r.id = g.result_skill_id
     where g.skill_id = sid and (r.gamble_kind is not null or r.category = 'passive')
  ) then
    raise exception 'ダイス・スロットから出る特技に、ダイス・スロットやパッシブの特技は選べません';
  end if;
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
    delete from public."Skill_Buffs" where skill_id = sid;
    update public."Skills" set self_faint = false, self_hp_percent = null, self_condition = 'always', drain_percent = null, stat_curve = null, status_bonus = null, stat_ref_percent = null, speed_mod = null where id = sid;
  end if;

  return sid;
end;
$function$;
