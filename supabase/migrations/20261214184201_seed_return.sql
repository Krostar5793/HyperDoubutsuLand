-- 農園: 収穫したときに、植えたタネも 0〜2 個（タネごとに範囲を設定）戻ってくる

alter table public."Items"
  add column seed_return_min int not null default 0 check (seed_return_min between 0 and 99),
  add column seed_return_max int not null default 2 check (seed_return_max between 0 and 99),
  add constraint "Items_seed_return_range" check (seed_return_min <= seed_return_max);

-- 植えた時点の設定で戻す（植えたあとにタネの設定を変えても、その区画は変わらない）
alter table public."Player_Farm_Plots"
  add column return_min int not null default 0 check (return_min >= 0),
  add column return_max int not null default 2 check (return_max >= return_min);

create or replace function public.plant_seed(p_slot int, p_seed_item_id bigint)
returns timestamptz
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  seed record;
  slots int;
  ready timestamptz;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select farm_slots into slots from public.profiles where id = uid for update;
  if p_slot is null or p_slot < 1 or p_slot > coalesce(slots, 0) then
    raise exception 'その区画はまだ使えません';
  end if;
  if exists (select 1 from public."Player_Farm_Plots" where owner_id = uid and slot = p_slot) then
    raise exception 'その区画にはもう植えてあります';
  end if;
  select * into seed from public."Items" where id = p_seed_item_id;
  if not found or seed.effect_type <> 'seed' then
    raise exception 'タネではありません';
  end if;
  if seed.seed_crop_item_id is null or seed.seed_grow_minutes is null then
    raise exception 'このタネは植えられません（育つものが決まっていません）';
  end if;
  perform public.consume_item(uid, p_seed_item_id, 1);
  ready := now() + make_interval(mins => seed.seed_grow_minutes);
  insert into public."Player_Farm_Plots" (owner_id, slot, seed_item_id, crop_item_id, min_quantity, max_quantity, return_min, return_max, ready_at)
  values (uid, p_slot, p_seed_item_id, seed.seed_crop_item_id,
          coalesce(seed.seed_min_quantity, 1), greatest(coalesce(seed.seed_max_quantity, 1), coalesce(seed.seed_min_quantity, 1)),
          seed.seed_return_min, greatest(seed.seed_return_max, seed.seed_return_min), ready);
  return ready;
end;
$$;

-- 収穫: 戻り値を { quantity: 収穫した数, seeds: 戻ってきたタネの数 } にする
drop function public.harvest_plot(int);
create function public.harvest_plot(p_slot int)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  plot record;
  qty int;
  seeds int := 0;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into plot from public."Player_Farm_Plots" where owner_id = uid and slot = p_slot for update;
  if not found then
    raise exception 'その区画には何も植えていません';
  end if;
  if plot.ready_at > now() then
    raise exception 'まだ育っていません';
  end if;
  qty := plot.min_quantity + floor(random() * (plot.max_quantity - plot.min_quantity + 1))::int;
  -- タネのアイテムが消されていたら、タネは戻らない
  if plot.seed_item_id is not null then
    seeds := plot.return_min + floor(random() * (plot.return_max - plot.return_min + 1))::int;
  end if;
  delete from public."Player_Farm_Plots" where owner_id = uid and slot = p_slot;
  perform public.grant_item(uid, plot.crop_item_id, qty);
  if seeds > 0 then
    perform public.grant_item(uid, plot.seed_item_id, seeds);
  end if;
  return jsonb_build_object('quantity', qty, 'seeds', seeds);
end;
$$;
revoke execute on function public.harvest_plot(int) from public, anon;
grant execute on function public.harvest_plot(int) to authenticated;

-- アイテムの保存: タネの戻る数
drop function public.save_item(bigint, jsonb, jsonb, jsonb, jsonb);
create function public.save_item(p_id bigint, p_item jsonb, p_fusion_ranks jsonb, p_dish_effects jsonb default null, p_ingredients jsonb default null)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  iid bigint := p_id;
  etype text := coalesce(p_item->>'effect_type', 'none');
  is_up boolean := etype = 'stat_up';
  is_seed boolean := etype = 'seed';
begin
  if not public.is_admin() then
    raise exception '管理者だけがアイテムを編集できます';
  end if;
  if coalesce(trim(p_item->>'name'), '') = '' then
    raise exception '名前を入れてください';
  end if;
  if p_item->>'image_path' is not null and p_item->>'image_path' not like 'items/%' then
    raise exception '画像のパスが不正です';
  end if;
  if is_seed and (p_item->>'seed_crop_item_id' is null or p_item->>'seed_grow_minutes' is null) then
    raise exception 'タネは、育つアイテムと育つ時間を決めてください';
  end if;

  if iid is null then
    insert into public."Items" (name) values (trim(p_item->>'name')) returning id into iid;
  end if;
  if is_seed and (p_item->>'seed_crop_item_id')::bigint = iid then
    raise exception 'タネ自身は育つアイテムにできません';
  end if;

  update public."Items" set
    name = trim(p_item->>'name'),
    description = nullif(p_item->>'description', ''),
    image_path = p_item->>'image_path',
    effect_type = etype,
    -- 値を使わない効果は値を持たない
    effect_value = case when etype in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip') then null else (p_item->>'effect_value')::numeric end,
    effect_mode = case when etype in ('heal_hp', 'heal_mp') then coalesce(p_item->>'effect_mode', 'fixed') else 'fixed' end,
    effect_target = case when etype in ('heal_hp', 'heal_mp', 'stat_up', 'cure') then coalesce(p_item->>'effect_target', 'one') else 'one' end,
    effect_stat = case when is_up then p_item->>'effect_stat' end,
    effect_stages = case when is_up then (p_item->>'effect_stages')::int end,
    effect_turns = case when is_up then (p_item->>'effect_turns')::int end,
    usable_in_battle = coalesce((p_item->>'usable_in_battle')::boolean, false),
    usable_in_field = coalesce((p_item->>'usable_in_field')::boolean, false),
    usable_in_explore = coalesce((p_item->>'usable_in_explore')::boolean, false),
    dish_recruit_percent = case when etype = 'dish' then coalesce((p_item->>'dish_recruit_percent')::numeric, 0) else 0 end,
    seed_crop_item_id = case when is_seed then (p_item->>'seed_crop_item_id')::bigint end,
    seed_grow_minutes = case when is_seed then (p_item->>'seed_grow_minutes')::int end,
    seed_min_quantity = case when is_seed then coalesce((p_item->>'seed_min_quantity')::int, 1) end,
    seed_max_quantity = case when is_seed then coalesce((p_item->>'seed_max_quantity')::int, 1) end,
    seed_return_min = case when is_seed then coalesce((p_item->>'seed_return_min')::int, 0) else 0 end,
    seed_return_max = case when is_seed then coalesce((p_item->>'seed_return_max')::int, 2) else 2 end
  where id = iid;
  if not found then
    raise exception 'アイテムが見つかりません';
  end if;

  -- 料理の効果と材料（料理でなくなったら消す）
  if etype <> 'dish' then
    delete from public."Dish_Effects" where item_id = iid;
    delete from public."Dish_Ingredients" where dish_item_id = iid;
  else
    if p_dish_effects is not null then
      delete from public."Dish_Effects" where item_id = iid;
      insert into public."Dish_Effects" (
        item_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
        target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance
      )
      select iid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
             s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id, s.chance
        from rows from (jsonb_to_recordset(p_dish_effects) as (
          effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
          target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint, chance numeric
        )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, ord);
    end if;
    if p_ingredients is not null then
      delete from public."Dish_Ingredients" where dish_item_id = iid;
      insert into public."Dish_Ingredients" (dish_item_id, item_id, quantity)
      select iid, r.item_id, sum(greatest(coalesce(r.quantity, 1), 1))
        from jsonb_to_recordset(p_ingredients) as r(item_id bigint, quantity int)
       where r.item_id is not null and r.item_id <> iid
       group by r.item_id;
    end if;
  end if;

  -- 合成に使うランク: 外したランクは「アイテム不要」に戻し、選んだランクはこのアイテムにする
  update public."Ranks" set fusion_item_id = null, fusion_item_quantity = 1
   where fusion_item_id = iid
     and code not in (select r.code from jsonb_to_recordset(coalesce(p_fusion_ranks, '[]'::jsonb)) as r(code text, quantity int));
  update public."Ranks" k set fusion_item_id = iid, fusion_item_quantity = greatest(coalesce(r.quantity, 1), 1)
    from jsonb_to_recordset(coalesce(p_fusion_ranks, '[]'::jsonb)) as r(code text, quantity int)
   where k.code = r.code;

  return iid;
end;
$$;
revoke execute on function public.save_item(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_item(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;
