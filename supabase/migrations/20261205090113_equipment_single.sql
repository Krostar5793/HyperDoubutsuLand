-- =========================================================
-- 装備の種類（武器・防具・アクセサリ）をなくして、モンスター 1 体につき装備 1 つにする
--   いま 2 つ以上身に着けているモンスターは、いちばん古く手に入れた 1 つだけ残して外す
-- =========================================================

update public."Player_Equipments" pe set monster_id = null
 where pe.monster_id is not null
   and exists (
     select 1 from public."Player_Equipments" o
      where o.monster_id = pe.monster_id
        and (o.obtained_at, o.id) < (pe.obtained_at, pe.id)
   );

create unique index "Player_Equipments_one_per_monster" on public."Player_Equipments" (monster_id) where monster_id is not null;

alter table public."Equipments" drop column slot;

-- 装備を身に着ける（p_monster_id が null なら外す）。そのモンスターがほかの装備を着けていたら、そちらは外れる
create or replace function public.equip_equipment(p_equipment_id uuid, p_monster_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  perform 1 from public."Player_Equipments" pe where pe.id = p_equipment_id and pe.owner_id = uid for update;
  if not found then
    raise exception '装備が見つかりません';
  end if;
  if p_monster_id is not null then
    if not exists (select 1 from public."Player_Monsters" m where m.id = p_monster_id and m.owner_id = uid) then
      raise exception 'モンスターが見つかりません';
    end if;
    update public."Player_Equipments" set monster_id = null
     where owner_id = uid and monster_id = p_monster_id and id <> p_equipment_id;
  end if;
  update public."Player_Equipments" set monster_id = p_monster_id where id = p_equipment_id;
end;
$$;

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
    target_skill_id, target_element_id, target_category, min_count, max_count
  )
  select eid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
         s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count
    from rows from (jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as (
      effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
      target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int
    )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, ord);
  return eid;
end;
$$;
