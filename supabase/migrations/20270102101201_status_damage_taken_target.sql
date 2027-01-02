-- 状態異常の被ダメージ増減（damage_taken）: 受ける攻撃の属性（element_id）・特技のタイプ（skill_type_id）で絞れるようにする
alter table public."Status_Effects" add column element_id bigint references public."Elements" (id) on delete set null;

create or replace function public.save_status_effect(p_id bigint, p_effect jsonb, p_resistances jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
            case when kind in ('type_seal', 'damage_taken') or bkind = 'type_seal' then nullif(p_effect->>'skill_type_id', '')::bigint end, bkind)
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
    -- タイプ封印は封じるタイプ、被ダメージ増減は受ける攻撃のタイプ（空ならすべて）
    skill_type_id = case when kind in ('type_seal', 'damage_taken') or bkind = 'type_seal' then nullif(p_effect->>'skill_type_id', '')::bigint end,
    -- 被ダメージ増減の、受ける攻撃の属性（空ならすべて）
    element_id = case when kind = 'damage_taken' then nullif(p_effect->>'element_id', '')::bigint end,
    barrier_kind = bkind,
    trigger_status_ids = case when kind = 'endure' then coalesce(trig, '{}') else null end,
    trigger_buffs = case when kind = 'endure' then coalesce(p_effect->'trigger_buffs', '[]'::jsonb) else null end
  where id = eid;
  if not found then
    raise exception '状態異常が見つかりません';
  end if;

  delete from public."Species_Status_Resistances" where status_effect_id = eid;
  if kind = 'barrier' or not coalesce((p_effect->>'has_resist')::boolean, true) then
    return eid;
  end if;
  insert into public."Species_Status_Resistances" (species_id, status_effect_id, level)
  select r.species_id, eid, r.level
    from jsonb_to_recordset(coalesce(p_resistances, '[]'::jsonb)) as r(species_id bigint, level text)
   where r.level is not null and r.level <> 'normal';

  return eid;
end;
$function$;
