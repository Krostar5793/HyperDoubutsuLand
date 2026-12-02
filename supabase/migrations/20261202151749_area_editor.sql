-- =========================================================
-- エリアエディタ: エリア・マス・出現モンスター・落とし物/宝箱・ボスをまとめて保存する（管理者のみ）
-- =========================================================

-- p_area_id が null なら新しく作る。戻り値: エリアの id
--   p_area      : { name, description, clear_currency_code, clear_amount, min_enemies, max_enemies, is_active, is_tutorial, sort_order }
--   p_squares   : [{ monster_rate, item_rate, chest_rate, choice_rate }]（並び順がマスの順番）
--   p_encounters: [{ species_id, weight, min_level, max_level }]
--   p_loot      : [{ source, item_id, currency_code, weight, min_quantity, max_quantity }]
--   p_bosses    : [{ species_id, level }]（並び順が slot）
create function public.save_area(
  p_area_id bigint,
  p_area jsonb,
  p_squares jsonb,
  p_encounters jsonb,
  p_loot jsonb,
  p_bosses jsonb
)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  aid bigint := p_area_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけがエリアを編集できます';
  end if;

  if aid is null then
    insert into public."Areas" (name) values (coalesce(p_area->>'name', '新しいエリア'))
    returning id into aid;
  end if;

  update public."Areas" set
    name = coalesce(nullif(p_area->>'name', ''), name),
    description = nullif(p_area->>'description', ''),
    clear_currency_code = coalesce(p_area->>'clear_currency_code', 'perica'),
    clear_amount = coalesce((p_area->>'clear_amount')::bigint, 0),
    min_enemies = coalesce((p_area->>'min_enemies')::int, 1),
    max_enemies = coalesce((p_area->>'max_enemies')::int, 3),
    is_active = coalesce((p_area->>'is_active')::boolean, true),
    is_tutorial = coalesce((p_area->>'is_tutorial')::boolean, false),
    sort_order = coalesce((p_area->>'sort_order')::int, 0)
  where id = aid;
  if not found then
    raise exception 'エリアが見つかりません';
  end if;

  delete from public."Area_Squares" where area_id = aid;
  insert into public."Area_Squares" (area_id, position, monster_rate, item_rate, chest_rate, choice_rate)
  select aid, s.ord::int, coalesce(s.monster_rate, 0), coalesce(s.item_rate, 0), coalesce(s.chest_rate, 0), coalesce(s.choice_rate, 0)
    from rows from (
      jsonb_to_recordset(coalesce(p_squares, '[]'::jsonb))
        as (monster_rate numeric, item_rate numeric, chest_rate numeric, choice_rate numeric)
    ) with ordinality as s(monster_rate, item_rate, chest_rate, choice_rate, ord);

  delete from public."Area_Encounters" where area_id = aid;
  insert into public."Area_Encounters" (area_id, species_id, weight, min_level, max_level)
  select aid, e.species_id, coalesce(e.weight, 1), coalesce(e.min_level, 1), coalesce(e.max_level, coalesce(e.min_level, 1))
    from jsonb_to_recordset(coalesce(p_encounters, '[]'::jsonb))
      as e(species_id bigint, weight numeric, min_level int, max_level int);

  delete from public."Area_Loot" where area_id = aid;
  insert into public."Area_Loot" (area_id, source, item_id, currency_code, weight, min_quantity, max_quantity)
  select aid, l.source, l.item_id, l.currency_code, coalesce(l.weight, 1), coalesce(l.min_quantity, 1), coalesce(l.max_quantity, coalesce(l.min_quantity, 1))
    from jsonb_to_recordset(coalesce(p_loot, '[]'::jsonb))
      as l(source text, item_id bigint, currency_code text, weight numeric, min_quantity int, max_quantity int);

  delete from public."Area_Bosses" where area_id = aid;
  insert into public."Area_Bosses" (area_id, slot, species_id, level)
  select aid, b.ord::int, b.species_id, coalesce(b.level, 1)
    from rows from (
      jsonb_to_recordset(coalesce(p_bosses, '[]'::jsonb)) as (species_id bigint, level int)
    ) with ordinality as b(species_id, level, ord);

  return aid;
end;
$$;

-- エリアを削除する（管理者のみ）。探索の記録が残っているエリアは削除できない（「探索できる」をオフにする）
create function public.delete_area(p_area_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけがエリアを削除できます';
  end if;
  if exists (select 1 from public."Expeditions" e where e.area_id = p_area_id) then
    raise exception 'このエリアには探索の記録があるため削除できません。「探索できる」をオフにしてください';
  end if;
  delete from public."Areas" where id = p_area_id;
end;
$$;

revoke execute on function public.save_area(bigint, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_area(bigint) from public, anon;
grant execute on function public.save_area(bigint, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.delete_area(bigint) to authenticated;
