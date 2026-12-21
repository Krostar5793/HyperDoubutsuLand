-- 結界: 相手・味方ではなく戦場にかかる効果（effect_type = 'barrier'）。張れる結界は 1 つで、別の結界を張ると上書きされる。
--   barrier_kind: type_seal（そのタイプの特技が使えない。skill_type_id）/ damage_cap（1 ヒットのダメージの上限を value に）/
--                 crit（会心率 +value %）/ reverse_heal（回復とダメージが反転）/ reverse_speed（行動の順番が反転）
alter table public."Status_Effects" add column barrier_kind text
  check (barrier_kind is null or barrier_kind in ('type_seal', 'damage_cap', 'crit', 'reverse_heal', 'reverse_speed'));
alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in ('stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep', 'charm', 'doom', 'endure', 'substitute', 'damage_taken', 'resist_up', 'type_seal', 'barrier'));
alter table public."Status_Effects" drop constraint "Status_Effects_params";
alter table public."Status_Effects" add constraint "Status_Effects_params" check (
  case effect_type
    when 'stat_down' then stat is not null
    when 'confusion' then chance between 0 and 100
    when 'poison' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value > 0 and value <= 100
    when 'seal' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'paralysis' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'resist_down' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 4 and value = trunc(value)
    when 'sleep' then turns_min between 1 and 99 and turns_max between turns_min and 99 and chance between 0 and 100
    when 'charm' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'doom' then value between 1 and 99 and value = trunc(value)
    when 'endure' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'substitute' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'damage_taken' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between -100 and 1000 and value <> 0
    when 'resist_up' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 4 and value = trunc(value)
    when 'type_seal' then turns_min between 1 and 99 and turns_max between turns_min and 99 and skill_type_id is not null
    when 'barrier' then coalesce(turns_min between 1 and 99 and turns_max between turns_min and 99 and case barrier_kind
      when 'type_seal' then skill_type_id is not null
      when 'damage_cap' then value between 1 and 999999 and value = trunc(value)
      when 'crit' then value between -100 and 100 and value <> 0
      when 'reverse_heal' then true
      when 'reverse_speed' then true
      else false
    end, false)
    else null
  end
);

-- 状態異常の保存: 結界の種類も保存する（結界は耐性なし）
create or replace function public.save_status_effect(p_id bigint, p_effect jsonb, p_resistances jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := p_id;
  kind text := coalesce(p_effect->>'effect_type', 'stat_down');
  bkind text := case when coalesce(p_effect->>'effect_type', '') = 'barrier' then nullif(p_effect->>'barrier_kind', '') end;
  trig bigint[];
begin
  if not public.is_admin() then
    raise exception '管理者だけが状態異常を編集できます';
  end if;
  if coalesce(trim(p_effect->>'name'), '') = '' then
    raise exception '名前を入れてください';
  end if;
  if kind = 'endure' then
    select array_agg(x::bigint) into trig from jsonb_array_elements_text(coalesce(p_effect->'trigger_status_ids', '[]'::jsonb)) x;
    if exists (select 1 from public."Status_Effects" s where s.id = any (coalesce(trig, '{}')) and s.effect_type = 'endure') then
      raise exception '発動したときにかかる状態異常に、生き残る状態は選べません';
    end if;
  end if;

  if eid is null then
    insert into public."Status_Effects" (name, effect_type, stat, stages, turns_min, turns_max, value, chance, has_resist, skill_type_id, barrier_kind)
    values (trim(p_effect->>'name'), kind, p_effect->>'stat', coalesce((p_effect->>'stages')::int, 1),
            (p_effect->>'turns_min')::int, (p_effect->>'turns_max')::int, (p_effect->>'value')::numeric, (p_effect->>'chance')::numeric,
            kind <> 'barrier' and coalesce((p_effect->>'has_resist')::boolean, true),
            case when kind = 'type_seal' or bkind = 'type_seal' then nullif(p_effect->>'skill_type_id', '')::bigint end, bkind)
    returning id into eid;
  end if;

  update public."Status_Effects" set
    name = trim(p_effect->>'name'),
    description = nullif(p_effect->>'description', ''),
    effect_type = kind,
    stat = case when kind = 'stat_down' then p_effect->>'stat' else null end,
    stages = coalesce((p_effect->>'stages')::int, 1),
    turns_min = (p_effect->>'turns_min')::int,
    turns_max = (p_effect->>'turns_max')::int,
    value = (p_effect->>'value')::numeric,
    chance = (p_effect->>'chance')::numeric,
    has_resist = kind <> 'barrier' and coalesce((p_effect->>'has_resist')::boolean, true),
    skill_type_id = case when kind = 'type_seal' or bkind = 'type_seal' then nullif(p_effect->>'skill_type_id', '')::bigint end,
    barrier_kind = bkind,
    trigger_status_ids = case when kind = 'endure' then coalesce(trig, '{}') else null end,
    trigger_buffs = case when kind = 'endure' then coalesce(p_effect->'trigger_buffs', '[]'::jsonb) else null end
  where id = eid;
  if not found then
    raise exception '状態異常が見つかりません';
  end if;

  delete from public."Species_Status_Resistances" where status_effect_id = eid;
  -- 耐性なしの状態異常には、モンスターごとの耐性も残さない
  if kind = 'barrier' or not coalesce((p_effect->>'has_resist')::boolean, true) then
    return eid;
  end if;
  insert into public."Species_Status_Resistances" (species_id, status_effect_id, level)
  select r.species_id, eid, r.level
    from jsonb_to_recordset(coalesce(p_resistances, '[]'::jsonb)) as r(species_id bigint, level text)
   where r.level is not null and r.level <> 'normal';

  return eid;
end;
$$;

-- いまある「〜の結界」（敵味方全体にタイプ封印をかける特技）を、結界の仕組みに移す。
-- 使っていたタイプ封印ごとに、同じタイプ・ターン数の結界（名前は「タイプ封印の名前 + の結界」）を作り、特技の効果をそちらに付け替える
do $$
declare
  r record;
  bid bigint;
begin
  for r in
    select distinct st.id, st.name, st.turns_min, st.turns_max, st.skill_type_id
      from public."Skills" sk
      join public."Skill_Effects" se on se.skill_id = sk.id
      join public."Status_Effects" st on st.id = se.status_effect_id
     where sk.target = 'everyone' and sk.name like '%結界%' and st.effect_type = 'type_seal'
       and not exists (
         select 1 from public."Skill_Effects" se2 join public."Status_Effects" st2 on st2.id = se2.status_effect_id
          where se2.skill_id = sk.id and st2.effect_type <> 'type_seal')
  loop
    select id into bid from public."Status_Effects" where name = r.name || 'の結界';
    if bid is null then
      insert into public."Status_Effects" (name, effect_type, barrier_kind, turns_min, turns_max, skill_type_id, has_resist)
      values (r.name || 'の結界', 'barrier', 'type_seal', r.turns_min, r.turns_max, r.skill_type_id, false)
      returning id into bid;
    end if;
    update public."Skill_Effects" se set status_effect_id = bid
      from public."Skills" sk
     where se.skill_id = sk.id and se.status_effect_id = r.id and sk.target = 'everyone' and sk.name like '%結界%';
  end loop;
end;
$$;
