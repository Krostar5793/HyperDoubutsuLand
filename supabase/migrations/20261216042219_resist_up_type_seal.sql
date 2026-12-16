-- =========================================================
-- 状態異常「耐性アップ」「タイプ封印」と、特技の対象「敵味方全体」
--   resist_up : 状態異常・属性・タイプへの耐性が value 段階上がる（耐性低下の逆。重ねると足し算で 4 段階まで。
--               耐性低下とは差し引き）。turns_min〜turns_max ターン（ターンの終わりに数える）
--   type_seal : skill_type_id のタイプの特技が使えない（自分の番 turns_min〜turns_max 回ぶん）
--   Skills.target = 'everyone': 場にいる敵味方の全員（使った本人も含む）
--   計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Status_Effects" add column skill_type_id bigint references public."Skill_Types" (id) on delete set null;

alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in (
  'stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep', 'charm', 'doom', 'endure', 'substitute', 'damage_taken',
  'resist_up', 'type_seal'
));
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
  end
);

alter table public."Skills" drop constraint "Skills_target_check";
alter table public."Skills" add constraint "Skills_target_check" check (target in ('enemy', 'all_enemies', 'ally', 'all_allies', 'self', 'everyone'));

create or replace function public.save_status_effect(p_id bigint, p_effect jsonb, p_resistances jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := p_id;
  kind text := coalesce(p_effect->>'effect_type', 'stat_down');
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
    insert into public."Status_Effects" (name, effect_type, stat, stages, turns_min, turns_max, value, chance, has_resist, skill_type_id)
    values (trim(p_effect->>'name'), kind, p_effect->>'stat', coalesce((p_effect->>'stages')::int, 1),
            (p_effect->>'turns_min')::int, (p_effect->>'turns_max')::int, (p_effect->>'value')::numeric, (p_effect->>'chance')::numeric,
            coalesce((p_effect->>'has_resist')::boolean, true), case when kind = 'type_seal' then nullif(p_effect->>'skill_type_id', '')::bigint end)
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
    has_resist = coalesce((p_effect->>'has_resist')::boolean, true),
    skill_type_id = case when kind = 'type_seal' then nullif(p_effect->>'skill_type_id', '')::bigint end,
    trigger_status_ids = case when kind = 'endure' then coalesce(trig, '{}') else null end,
    trigger_buffs = case when kind = 'endure' then coalesce(p_effect->'trigger_buffs', '[]'::jsonb) else null end
  where id = eid;
  if not found then
    raise exception '状態異常が見つかりません';
  end if;

  delete from public."Species_Status_Resistances" where status_effect_id = eid;
  -- 耐性なしの状態異常には、モンスターごとの耐性も残さない
  if not coalesce((p_effect->>'has_resist')::boolean, true) then
    return eid;
  end if;
  insert into public."Species_Status_Resistances" (species_id, status_effect_id, level)
  select r.species_id, eid, r.level
    from jsonb_to_recordset(coalesce(p_resistances, '[]'::jsonb)) as r(species_id bigint, level text)
   where r.level is not null and r.level <> 'normal';

  return eid;
end;
$$;
