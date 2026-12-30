-- ボスのフェーズ移行（Area_Bosses.pattern.phases）。フェーズだけ設定したボスも pattern を残す
--   phases: [{ hp_percent, name, text, skill_ids, rules, smart, cleanse, heal_percent, stats: { atk, def, int, spd } }]
create or replace function public.save_area(p_area_id bigint, p_area jsonb, p_squares jsonb, p_encounters jsonb, p_loot jsonb, p_bosses jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    sort_order = coalesce((p_area->>'sort_order')::int, 0),
    kind = coalesce(nullif(p_area->>'kind', ''), 'story'),
    chapter_id = case when coalesce(nullif(p_area->>'kind', ''), 'story') = 'story' then (p_area->>'chapter_id')::bigint end,
    weekdays = case when p_area->>'kind' = 'event' then (
      select nullif(array_agg(distinct d::int order by d::int), '{}')
        from jsonb_array_elements_text(coalesce(p_area->'weekdays', '[]'::jsonb)) d
       where d::int between 0 and 6
    ) end,
    challenge_turns = case when p_area->>'kind' = 'event' then nullif((p_area->>'challenge_turns')::int, 0) end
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
  insert into public."Area_Bosses" (area_id, slot, species_id, level, skill_ids, lines, pattern)
  select aid, b.ord::int, b.species_id, coalesce(b.level, 1), nullif(b.skill_ids, '{}'),
         case when jsonb_typeof(b.lines) = 'array' and jsonb_array_length(b.lines) > 0 then b.lines end,
         case when jsonb_typeof(b.pattern) = 'object'
               and (coalesce((b.pattern->>'smart')::boolean, false)
                    or jsonb_array_length(coalesce(b.pattern->'rules', '[]'::jsonb)) > 0
                    or jsonb_array_length(coalesce(b.pattern->'phases', '[]'::jsonb)) > 0)
              then b.pattern end
    from rows from (
      jsonb_to_recordset(coalesce(p_bosses, '[]'::jsonb)) as (species_id bigint, level int, skill_ids bigint[], lines jsonb, pattern jsonb)
    ) with ordinality as b(species_id, level, skill_ids, lines, pattern, ord);

  return aid;
end;
$function$;
