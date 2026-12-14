-- =========================================================
-- マイハウス: 料理と農園
--   アイテムの効果の種類を 3 つ増やす
--     dish        : 料理。編成画面でセットすると、探索 1 回につき 1 個消費して、その探索の間ずっと効く
--                   効果は Dish_Effects（パッシブ特技・装備と同じ形。味方全員にかかる）と、
--                   Items.dish_recruit_percent（敵が仲間になる確率 +%。1.5 倍なら 50）
--                   作り方（材料）は Dish_Ingredients
--     seed        : タネ。農園に植えると、seed_grow_minutes 分後に seed_crop_item_id を
--                   seed_min_quantity〜seed_max_quantity 個（ランダム）収穫できる
--     farm_expand : 農園の区画を effect_value 個増やす（アイテム画面で使う）
-- =========================================================

alter table public."Items" drop constraint "Items_effect_type_check";
alter table public."Items" add constraint "Items_effect_type_check"
  check (effect_type in ('none', 'recruit_boost', 'box_expand', 'heal_hp', 'heal_mp', 'stat_up', 'cure', 'exp_boost', 'dish', 'seed', 'farm_expand'));
-- 料理・タネは effect_value を使わない
alter table public."Items" drop constraint "Items_effect_value_required";
alter table public."Items" add constraint "Items_effect_value_required"
  check (effect_type in ('none', 'cure', 'stat_up', 'dish', 'seed') or coalesce(effect_value, 0) > 0);

alter table public."Items"
  add column dish_recruit_percent numeric not null default 0 check (dish_recruit_percent >= 0 and dish_recruit_percent <= 10000),
  add column seed_crop_item_id bigint references public."Items" (id) on delete set null,
  add column seed_grow_minutes int check (seed_grow_minutes between 1 and 525600),
  add column seed_min_quantity int check (seed_min_quantity >= 1),
  add column seed_max_quantity int check (seed_max_quantity >= 1),
  add constraint "Items_seed_quantity" check (seed_min_quantity is null or seed_max_quantity is null or seed_min_quantity <= seed_max_quantity);

-- 料理の効果（パッシブ特技・装備の効果と同じ列と制約）
create table public."Dish_Effects" (like public."Equipment_Effects" including all);
alter table public."Dish_Effects" rename column equipment_id to item_id;
alter table public."Dish_Effects"
  add constraint "Dish_Effects_item_id_fkey" foreign key (item_id) references public."Items" (id) on delete cascade,
  add constraint "Dish_Effects_element_id_fkey" foreign key (element_id) references public."Elements" (id) on delete cascade,
  add constraint "Dish_Effects_status_effect_id_fkey" foreign key (status_effect_id) references public."Status_Effects" (id) on delete cascade,
  add constraint "Dish_Effects_level_fkey" foreign key (level) references public."Resistance_Levels" (code),
  add constraint "Dish_Effects_target_skill_id_fkey" foreign key (target_skill_id) references public."Skills" (id) on delete cascade,
  add constraint "Dish_Effects_target_element_id_fkey" foreign key (target_element_id) references public."Elements" (id) on delete cascade,
  add constraint "Dish_Effects_skill_type_id_fkey" foreign key (skill_type_id) references public."Skill_Types" (id) on delete cascade;
create index "Dish_Effects_item_idx" on public."Dish_Effects" (item_id);
alter table public."Dish_Effects" enable row level security;
create policy "ログインユーザーは料理の効果を読める" on public."Dish_Effects" for select to authenticated using (true);

-- 料理の材料（料理 1 個を作るのに使うアイテムと個数）
create table public."Dish_Ingredients" (
  dish_item_id bigint not null references public."Items" (id) on delete cascade,
  item_id bigint not null references public."Items" (id) on delete cascade,
  quantity int not null default 1 check (quantity between 1 and 999),
  primary key (dish_item_id, item_id),
  check (dish_item_id <> item_id)
);
alter table public."Dish_Ingredients" enable row level security;
create policy "ログインユーザーは料理の材料を読める" on public."Dish_Ingredients" for select to authenticated using (true);

-- プレイヤー: セットした料理と、農園の区画の数
alter table public.profiles
  add column dish_item_id bigint references public."Items" (id) on delete set null,
  add column farm_slots int not null default 3 check (farm_slots between 1 and 50);

-- 探索に持っていった料理（探索を始めたときに 1 個消費した料理）
alter table public."Expeditions"
  add column dish_item_id bigint references public."Items" (id) on delete set null;

-- 農園の区画（植えたときに、収穫するアイテムと個数の範囲を固定する）
create table public."Player_Farm_Plots" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  slot int not null check (slot between 1 and 50),
  seed_item_id bigint references public."Items" (id) on delete set null,
  crop_item_id bigint not null references public."Items" (id) on delete cascade,
  min_quantity int not null check (min_quantity >= 1),
  max_quantity int not null check (max_quantity >= min_quantity),
  planted_at timestamptz not null default now(),
  ready_at timestamptz not null,
  primary key (owner_id, slot)
);
alter table public."Player_Farm_Plots" enable row level security;
create policy "自分の農園を読める" on public."Player_Farm_Plots" for select to authenticated using (owner_id = auth.uid());

-- ---------------------------------------------------------
-- 料理をセットする（null で外す）
-- ---------------------------------------------------------
create function public.set_dish(p_item_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  if p_item_id is not null and not exists (select 1 from public."Items" where id = p_item_id and effect_type = 'dish') then
    raise exception '料理ではありません';
  end if;
  update public.profiles set dish_item_id = p_item_id where id = auth.uid();
end;
$$;
revoke execute on function public.set_dish(bigint) from public, anon;
grant execute on function public.set_dish(bigint) to authenticated;

-- ---------------------------------------------------------
-- 料理を作る（材料を消費して、料理を p_count 個もらう）
-- ---------------------------------------------------------
create function public.cook_dish(p_item_id bigint, p_count int default 1)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  ing record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_count is null or p_count < 1 or p_count > 99 then
    raise exception '作る数は 1〜99 にしてください';
  end if;
  if not exists (select 1 from public."Items" where id = p_item_id and effect_type = 'dish') then
    raise exception '料理ではありません';
  end if;
  if not exists (select 1 from public."Dish_Ingredients" where dish_item_id = p_item_id) then
    raise exception 'この料理の作り方はまだありません';
  end if;
  for ing in select item_id, quantity from public."Dish_Ingredients" where dish_item_id = p_item_id order by item_id loop
    perform public.consume_item(uid, ing.item_id, ing.quantity * p_count);
  end loop;
  return public.grant_item(uid, p_item_id, p_count);
end;
$$;
revoke execute on function public.cook_dish(bigint, int) from public, anon;
grant execute on function public.cook_dish(bigint, int) to authenticated;

-- ---------------------------------------------------------
-- 農園: タネを植える（タネを 1 個消費して、空いている区画を使う）
-- ---------------------------------------------------------
create function public.plant_seed(p_slot int, p_seed_item_id bigint)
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
  insert into public."Player_Farm_Plots" (owner_id, slot, seed_item_id, crop_item_id, min_quantity, max_quantity, ready_at)
  values (uid, p_slot, p_seed_item_id, seed.seed_crop_item_id,
          coalesce(seed.seed_min_quantity, 1), greatest(coalesce(seed.seed_max_quantity, 1), coalesce(seed.seed_min_quantity, 1)), ready);
  return ready;
end;
$$;
revoke execute on function public.plant_seed(int, bigint) from public, anon;
grant execute on function public.plant_seed(int, bigint) to authenticated;

-- ---------------------------------------------------------
-- 農園: 収穫する（育ちきった区画。個数は範囲からランダム）。収穫した個数を返す
-- ---------------------------------------------------------
create function public.harvest_plot(p_slot int)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  plot record;
  qty int;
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
  delete from public."Player_Farm_Plots" where owner_id = uid and slot = p_slot;
  perform public.grant_item(uid, plot.crop_item_id, qty);
  return qty;
end;
$$;
revoke execute on function public.harvest_plot(int) from public, anon;
grant execute on function public.harvest_plot(int) to authenticated;

-- ---------------------------------------------------------
-- アイテム画面で使う: 農園の拡張チケットを追加
-- ---------------------------------------------------------
create or replace function public.use_field_item(p_item_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  item record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  perform public.assert_not_exploring(uid);

  select i.effect_type, i.effect_value, i.usable_in_field into item
    from public."Items" i where i.id = p_item_id;
  if not found then
    raise exception 'アイテムが見つかりません';
  end if;
  if not item.usable_in_field then
    raise exception 'このアイテムはここでは使えません';
  end if;

  if item.effect_type = 'farm_expand' and (select farm_slots from public.profiles where id = uid) >= 50 then
    raise exception '農園はこれ以上広げられません（50 区画まで）';
  end if;

  perform public.consume_item(uid, p_item_id, 1);

  case item.effect_type
    when 'box_expand' then
      update public.profiles
         set box_capacity = box_capacity + item.effect_value::int
       where id = uid;
    when 'farm_expand' then
      update public.profiles
         set farm_slots = least(50, farm_slots + item.effect_value::int)
       where id = uid;
    else
      raise exception 'このアイテムはここでは使えません';
  end case;
end;
$$;

-- ---------------------------------------------------------
-- 探索を始める（サーバー側専用）。セットした料理があれば 1 個消費して持っていく（なければ持たずに出発）
-- ---------------------------------------------------------
create function public.create_expedition(p_owner_id uuid, p_area_id bigint)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  dish bigint;
  eid uuid;
begin
  select dish_item_id into dish from public.profiles where id = p_owner_id for update;
  if dish is not null and exists (
    select 1 from public."Player_Items" where owner_id = p_owner_id and item_id = dish and quantity >= 1
  ) then
    perform public.consume_item(p_owner_id, dish, 1);
  else
    dish := null;
  end if;
  insert into public."Expeditions" (owner_id, area_id, dish_item_id) values (p_owner_id, p_area_id, dish) returning id into eid;
  return eid;
end;
$$;
revoke execute on function public.create_expedition(uuid, bigint) from public, anon, authenticated;
grant execute on function public.create_expedition(uuid, bigint) to service_role;

-- ---------------------------------------------------------
-- アイテムの保存（管理者のみ）: 料理の効果・材料、タネの設定も保存する
--   p_item に dish_recruit_percent / seed_crop_item_id / seed_grow_minutes / seed_min_quantity / seed_max_quantity
--   p_dish_effects: 料理の効果（save_equipment の p_effects と同じ形）。null なら変えない
--   p_ingredients : 料理の材料 [{ item_id, quantity }]。null なら変えない
-- ---------------------------------------------------------
drop function public.save_item(bigint, jsonb, jsonb);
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
    effect_value = case when etype in ('none', 'cure', 'stat_up', 'dish', 'seed') then null else (p_item->>'effect_value')::numeric end,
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
    seed_max_quantity = case when is_seed then coalesce((p_item->>'seed_max_quantity')::int, 1) end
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
