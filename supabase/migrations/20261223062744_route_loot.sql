-- 釣り・採取の候補を道ごとにする（Area_Event_Loot.route_id）。特別な宝箱の候補はエリアごと（route_id なし）のまま
delete from public."Area_Event_Loot" where kind in ('fishing', 'gathering');
alter table public."Area_Event_Loot"
  add column route_id bigint references public."Area_Routes" (id) on delete cascade,
  add constraint "Area_Event_Loot_route_kind" check ((kind = 'special_chest') = (route_id is null));
create index "Area_Event_Loot_route_idx" on public."Area_Event_Loot" (route_id);

-- 選択イベントの設定をまとめて保存する（管理者のみ）
--   p_routes: [{name, description, events: [{kind, weight}], loot: [{kind: fishing|gathering, item_id, currency_code, weight, min_quantity, max_quantity}]}]
--   p_loot: 特別な宝箱の中身 [{kind: special_chest, …}]（ほかの kind は無視する）
create or replace function public.save_area_routes(p_area_id bigint, p_settings jsonb, p_routes jsonb, p_encounters jsonb, p_loot jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  r record;
  e jsonb;
  rid bigint;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  update public."Areas" set
    route_choices = coalesce((p_settings->>'route_choices')::int, route_choices),
    fishing_miss_rate = coalesce((p_settings->>'fishing_miss_rate')::numeric, fishing_miss_rate),
    gathering_miss_rate = coalesce((p_settings->>'gathering_miss_rate')::numeric, gathering_miss_rate)
   where id = p_area_id;
  if not found then
    raise exception 'エリアが見つかりません';
  end if;

  -- 道を消すと、その道の釣り・採取の候補も消える
  delete from public."Area_Routes" where area_id = p_area_id;
  delete from public."Area_Event_Loot" where area_id = p_area_id;
  for r in
    select x.value, x.ord from jsonb_array_elements(coalesce(p_routes, '[]'::jsonb)) with ordinality as x(value, ord)
  loop
    for e in select * from jsonb_array_elements(coalesce(r.value->'events', '[]'::jsonb)) loop
      if coalesce(e->>'kind', '') not in ('special_chest', 'monster_house', 'fishing', 'gathering') then
        raise exception 'イベントの種類が不正です: %', e->>'kind';
      end if;
      if coalesce((e->>'weight')::numeric, 0) <= 0 then
        raise exception 'イベントの出やすさは 0 より大きくしてください';
      end if;
    end loop;
    insert into public."Area_Routes" (area_id, sort_order, name, description, events)
    values (
      p_area_id,
      r.ord::int,
      trim(coalesce(r.value->>'name', '')),
      coalesce(r.value->>'description', ''),
      coalesce(r.value->'events', '[]'::jsonb)
    )
    returning id into rid;
    insert into public."Area_Event_Loot" (area_id, route_id, kind, item_id, currency_code, weight, min_quantity, max_quantity)
    select p_area_id, rid, x.kind, x.item_id, x.currency_code, x.weight, x.min_quantity, x.max_quantity
      from jsonb_to_recordset(coalesce(r.value->'loot', '[]'::jsonb))
        as x(kind text, item_id bigint, currency_code text, weight numeric, min_quantity int, max_quantity int)
     where x.kind in ('fishing', 'gathering');
  end loop;

  delete from public."Area_Event_Encounters" where area_id = p_area_id;
  insert into public."Area_Event_Encounters" (area_id, species_id, weight, min_level, max_level)
  select p_area_id, x.species_id, x.weight, x.min_level, x.max_level
    from jsonb_to_recordset(coalesce(p_encounters, '[]'::jsonb)) as x(species_id bigint, weight numeric, min_level int, max_level int);

  insert into public."Area_Event_Loot" (area_id, kind, item_id, currency_code, weight, min_quantity, max_quantity)
  select p_area_id, x.kind, x.item_id, x.currency_code, x.weight, x.min_quantity, x.max_quantity
    from jsonb_to_recordset(coalesce(p_loot, '[]'::jsonb))
      as x(kind text, item_id bigint, currency_code text, weight numeric, min_quantity int, max_quantity int)
   where x.kind = 'special_chest';
end;
$$;
