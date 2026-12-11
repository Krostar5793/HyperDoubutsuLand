-- 状態異常に「耐性あり／なし」を付ける。
-- 耐性なし（ガッツのようなバフ寄りのもの）は、耐性の画面に出さず、耐性も効かない（必ず普通扱い）。
alter table public."Status_Effects" add column has_resist boolean not null default true;
update public."Status_Effects" set has_resist = false where effect_type = 'endure';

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
    insert into public."Status_Effects" (name, effect_type, stat, stages, turns_min, turns_max, value, chance, has_resist)
    values (trim(p_effect->>'name'), kind, p_effect->>'stat', coalesce((p_effect->>'stages')::int, 1),
            (p_effect->>'turns_min')::int, (p_effect->>'turns_max')::int, (p_effect->>'value')::numeric, (p_effect->>'chance')::numeric,
            coalesce((p_effect->>'has_resist')::boolean, true))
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

-- 耐性なしの状態異常に残っていたモンスターごとの耐性は消す
delete from public."Species_Status_Resistances" r using public."Status_Effects" s where s.id = r.status_effect_id and not s.has_resist;
