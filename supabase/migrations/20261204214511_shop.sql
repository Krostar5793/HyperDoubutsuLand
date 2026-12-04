-- =========================================================
-- ショップ: ペリーカでアイテム・装備を買う / 持っているアイテム・装備を売る
--   Shop_Items        : 売っている品（アイテムか装備のどちらか）と値段。在庫は無限
--   Items.sell_price  : アイテムの売値（null なら売れない）。装備は Equipments.sell_price
--   装備の売値は sell_price × (1 + 強化値 × 0.5)。身に着けている装備は売れない
-- =========================================================

alter table public."Items" add column sell_price int check (sell_price is null or sell_price >= 0);

create table public."Shop_Items" (
  id bigint generated always as identity primary key,
  item_id bigint references public."Items" (id) on delete cascade,
  equipment_id bigint references public."Equipments" (id) on delete cascade,
  price int not null check (price > 0),
  sort_order int not null default 0,
  constraint "Shop_Items_one" check ((item_id is not null)::int + (equipment_id is not null)::int = 1)
);
alter table public."Shop_Items" enable row level security;
create policy "ログインユーザーはショップの品を読める" on public."Shop_Items" for select to authenticated using (true);
grant select on public."Shop_Items" to authenticated;
grant all on public."Shop_Items" to service_role;

-- 買う（p_quantity 個）。代金はペリーカ
create function public.shop_buy(p_shop_item_id bigint, p_quantity int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 99 then
    raise exception '買う数は 1〜99 にしてください';
  end if;
  select * into s from public."Shop_Items" where id = p_shop_item_id;
  if not found then
    raise exception 'その品は売っていません';
  end if;
  perform public.spend_currency(uid, 'perica', s.price::bigint * p_quantity);
  if s.item_id is not null then
    perform public.grant_item(uid, s.item_id, p_quantity);
  else
    for i in 1..p_quantity loop
      perform public.grant_equipment(uid, s.equipment_id, 0);
    end loop;
  end if;
end;
$$;

-- アイテムを売る
create function public.shop_sell_item(p_item_id bigint, p_quantity int)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  price int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception '売る数が不正です';
  end if;
  select i.sell_price into price from public."Items" i where i.id = p_item_id;
  if price is null then
    raise exception 'そのアイテムは売れません';
  end if;
  perform public.consume_item(uid, p_item_id, p_quantity);
  perform public.grant_currency(uid, 'perica', price::bigint * p_quantity);
  return price::bigint * p_quantity;
end;
$$;

-- 装備を売る（身に着けているものは売れない）
create function public.shop_sell_equipment(p_equipment_id uuid)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r record;
  amount bigint;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select pe.monster_id, pe.plus, e.sell_price into r
    from public."Player_Equipments" pe join public."Equipments" e on e.id = pe.equipment_id
   where pe.id = p_equipment_id and pe.owner_id = uid
   for update of pe;
  if not found then
    raise exception '装備が見つかりません';
  end if;
  if r.sell_price is null then
    raise exception 'その装備は売れません';
  end if;
  if r.monster_id is not null then
    raise exception '身に着けている装備は売れません。先に外してください';
  end if;
  amount := floor(r.sell_price * (1 + r.plus * 0.5));
  delete from public."Player_Equipments" where id = p_equipment_id;
  perform public.grant_currency(uid, 'perica', amount);
  return amount;
end;
$$;

revoke execute on function public.shop_buy(bigint, int) from public, anon;
revoke execute on function public.shop_sell_item(bigint, int) from public, anon;
revoke execute on function public.shop_sell_equipment(uuid) from public, anon;
grant execute on function public.shop_buy(bigint, int) to authenticated;
grant execute on function public.shop_sell_item(bigint, int) to authenticated;
grant execute on function public.shop_sell_equipment(uuid) to authenticated;

-- ショップを保存する（管理者のみ）。
--   p_listing : 売る品の一覧 [{ item_id | equipment_id, price }]（並び順のまま。全部置き換える）
--   p_item_sell / p_equipment_sell: 売値 { "アイテムid": 値段 | null }
create function public.save_shop(p_listing jsonb, p_item_sell jsonb, p_equipment_sell jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  r record;
begin
  if not public.is_admin() then
    raise exception '管理者だけがショップを編集できます';
  end if;
  delete from public."Shop_Items" where true;
  insert into public."Shop_Items" (item_id, equipment_id, price, sort_order)
  select x.item_id, x.equipment_id, x.price, (x.ord - 1)::int
    from rows from (jsonb_to_recordset(coalesce(p_listing, '[]'::jsonb)) as (item_id bigint, equipment_id bigint, price int))
      with ordinality as x(item_id, equipment_id, price, ord);
  for r in select key, value from jsonb_each(coalesce(p_item_sell, '{}'::jsonb)) loop
    update public."Items" set sell_price = case when jsonb_typeof(r.value) = 'null' then null else (r.value #>> '{}')::int end where id = r.key::bigint;
  end loop;
  for r in select key, value from jsonb_each(coalesce(p_equipment_sell, '{}'::jsonb)) loop
    update public."Equipments" set sell_price = case when jsonb_typeof(r.value) = 'null' then null else (r.value #>> '{}')::int end where id = r.key::bigint;
  end loop;
end;
$$;
revoke execute on function public.save_shop(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_shop(jsonb, jsonb, jsonb) to authenticated;
