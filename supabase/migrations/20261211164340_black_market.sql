-- =========================================================
-- 闇市: ショップとは別の、日替わりの店（ペリーカで買う）
--   Black_Market_Items    : 品の候補（アイテム・装備・モンスターのどれか 1 つ）
--     weekdays    : 出る曜日（0=日〜6=土）。空ならどの曜日も
--     fixed       : 出る曜日なら、抽選なしで必ず並ぶ
--     weight      : 抽選の重み（大きいほど選ばれやすい）
--     daily_limit : 1 人が 1 日に買える数（null なら無制限）
--   Black_Market_Settings : 1 日に並ぶ品の数（slots。必ず並ぶ品も数える）
--   Player_Black_Market_Purchases: その日に買った数（daily_limit の判定）
-- 1 日の区切りは日本時間の朝 6 時（black_market_day）。並びはその日付から決まるので、全員同じで、6 時に入れ替わる
-- =========================================================

create table public."Black_Market_Items" (
  id bigint generated always as identity primary key,
  item_id bigint references public."Items" (id) on delete cascade,
  equipment_id bigint references public."Equipments" (id) on delete cascade,
  species_id bigint references public."Monster_Species" (id) on delete cascade,
  monster_level int not null default 1 check (monster_level between 1 and 99),
  price int not null check (price > 0),
  weekdays int[] not null default '{}' check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]),
  fixed boolean not null default false,
  weight int not null default 1 check (weight between 1 and 1000),
  daily_limit int check (daily_limit is null or daily_limit between 1 and 999),
  sort_order int not null default 0,
  constraint "Black_Market_Items_one" check ((item_id is not null)::int + (equipment_id is not null)::int + (species_id is not null)::int = 1)
);
alter table public."Black_Market_Items" enable row level security;
create policy "ログインユーザーは闇市の品を読める" on public."Black_Market_Items" for select to authenticated using (true);
grant select on public."Black_Market_Items" to authenticated;
grant all on public."Black_Market_Items" to service_role;

create table public."Black_Market_Settings" (
  id int primary key default 1 check (id = 1),
  slots int not null default 4 check (slots between 1 and 50)
);
insert into public."Black_Market_Settings" (id) values (1);
alter table public."Black_Market_Settings" enable row level security;
create policy "だれでも読める" on public."Black_Market_Settings" for select to anon, authenticated using (true);
grant select on public."Black_Market_Settings" to anon, authenticated;
grant all on public."Black_Market_Settings" to service_role;

create table public."Player_Black_Market_Purchases" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  listing_id bigint not null references public."Black_Market_Items" (id) on delete cascade,
  quantity int not null default 0,
  primary key (owner_id, day, listing_id)
);
alter table public."Player_Black_Market_Purchases" enable row level security;
create policy "自分の闇市の購入数を読める" on public."Player_Black_Market_Purchases" for select to authenticated using (owner_id = auth.uid());
grant select on public."Player_Black_Market_Purchases" to authenticated;
grant all on public."Player_Black_Market_Purchases" to service_role;

-- 闇市の「今日」: 日本時間の朝 6 時で切り替わる
create function public.black_market_day()
returns date
language sql
stable
as $$ select ((now() at time zone 'Asia/Tokyo') - interval '6 hours')::date $$;

-- その日に並ぶ品の id（並び順）。出る曜日の候補から、必ず並ぶ品と、日付で決まる抽選（重みつき）で slots 個まで
create function public.black_market_lineup(p_day date default null)
returns table (listing_id bigint)
language sql
stable
security definer set search_path = ''
as $$
  with d as (select coalesce(p_day, public.black_market_day()) as day),
  cand as (
    select b.*,
           -- 日付と品の id から決まる 0〜1 の値（毎日同じ日付なら同じ。重みつきの抽選の鍵）
           (('x' || substr(md5((select day from d)::text || ':' || b.id::text), 1, 8))::bit(32)::bigint + 1)::numeric / 4294967297 as u
      from public."Black_Market_Items" b
     where cardinality(b.weekdays) = 0 or extract(dow from (select day from d))::int = any (b.weekdays)
  ),
  ranked as (
    select c.id, c.sort_order,
           row_number() over (order by c.fixed desc, -ln(c.u) / c.weight, c.id) as rn
      from cand c
  )
  select r.id from ranked r
   where r.rn <= (select s.slots from public."Black_Market_Settings" s where s.id = 1)
      or r.id in (select c.id from cand c where c.fixed)
   order by r.sort_order, r.id
$$;
revoke execute on function public.black_market_lineup(date) from public, anon;
grant execute on function public.black_market_lineup(date) to authenticated;

-- 今日の闇市（並ぶ品の id・その日に自分が買った数・次の入れ替えの時刻）
create function public.black_market_today()
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
  select jsonb_build_object(
    'day', public.black_market_day(),
    'next_refresh', ((public.black_market_day() + 1)::timestamp + interval '6 hours') at time zone 'Asia/Tokyo',
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('listing_id', l.listing_id, 'bought', coalesce(p.quantity, 0)))
        from public.black_market_lineup() l
        left join public."Player_Black_Market_Purchases" p
          on p.owner_id = auth.uid() and p.day = public.black_market_day() and p.listing_id = l.listing_id
    ), '[]'::jsonb)
  )
$$;
revoke execute on function public.black_market_today() from public, anon;
grant execute on function public.black_market_today() to authenticated;

-- 闇市で買う（今日並んでいる品だけ。1 日に買える数まで）
create function public.black_market_buy(p_listing_id bigint, p_quantity int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := public.black_market_day();
  s record;
  used int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 99 then
    raise exception '買う数は 1〜99 にしてください';
  end if;
  if not exists (select 1 from public.black_market_lineup(today) l where l.listing_id = p_listing_id) then
    raise exception 'その品は今日は売っていません（朝 6 時に入れ替わります）';
  end if;
  select * into s from public."Black_Market_Items" where id = p_listing_id;
  if s.species_id is not null and p_quantity > 10 then
    raise exception 'モンスターは 1 回に 10 体まで買えます';
  end if;
  insert into public."Player_Black_Market_Purchases" (owner_id, day, listing_id) values (uid, today, p_listing_id) on conflict do nothing;
  select quantity into used from public."Player_Black_Market_Purchases"
   where owner_id = uid and day = today and listing_id = p_listing_id for update;
  if s.daily_limit is not null and used + p_quantity > s.daily_limit then
    raise exception '今日はあと % 個までしか買えません', greatest(0, s.daily_limit - used);
  end if;
  perform public.spend_currency(uid, 'perica', s.price::bigint * p_quantity);
  update public."Player_Black_Market_Purchases" set quantity = quantity + p_quantity
   where owner_id = uid and day = today and listing_id = p_listing_id;
  if s.item_id is not null then
    perform public.grant_item(uid, s.item_id, p_quantity);
  elsif s.equipment_id is not null then
    for i in 1..p_quantity loop
      perform public.grant_equipment(uid, s.equipment_id, 0);
    end loop;
  else
    for i in 1..p_quantity loop
      perform public.grant_monster(uid, s.species_id, s.monster_level, 'black_market');
    end loop;
  end if;
end;
$$;
revoke execute on function public.black_market_buy(bigint, int) from public, anon;
grant execute on function public.black_market_buy(bigint, int) to authenticated;

-- 闇市を保存する（管理者のみ）
--   p_settings: { slots }
--   p_listing : [{ id | null, item_id | equipment_id | species_id, monster_level, price, weekdays, fixed, weight, daily_limit }]（並び順のまま）
--   id のある品はそのまま残して書き換える（今日買った数が消えないように）。一覧にない品は消す
--   戻り値: 保存した品の id（p_listing の並び順。新しい品は新しい id）
create function public.save_black_market(p_settings jsonb, p_listing jsonb)
returns bigint[]
language plpgsql
security definer set search_path = ''
as $$
declare
  x record;
  ids bigint[] := '{}';
  nid bigint;
begin
  if not public.is_admin() then
    raise exception '管理者だけが闇市を編集できます';
  end if;
  update public."Black_Market_Settings" set slots = coalesce((p_settings->>'slots')::int, slots) where id = 1;

  delete from public."Black_Market_Items" b
   where b.id not in (
     select (e->>'id')::bigint from jsonb_array_elements(coalesce(p_listing, '[]'::jsonb)) e where e->>'id' is not null
   );
  for x in
    select r.*, (r.ord - 1)::int as so
      from rows from (jsonb_to_recordset(coalesce(p_listing, '[]'::jsonb)) as (
        id bigint, item_id bigint, equipment_id bigint, species_id bigint, monster_level int, price int,
        weekdays int[], fixed boolean, weight int, daily_limit int
      )) with ordinality as r(id, item_id, equipment_id, species_id, monster_level, price, weekdays, fixed, weight, daily_limit, ord)
  loop
    if x.id is not null and exists (select 1 from public."Black_Market_Items" where id = x.id) then
      update public."Black_Market_Items" set
        item_id = x.item_id, equipment_id = x.equipment_id, species_id = x.species_id,
        monster_level = coalesce(x.monster_level, 1), price = x.price, weekdays = coalesce(x.weekdays, '{}'),
        fixed = coalesce(x.fixed, false), weight = coalesce(x.weight, 1), daily_limit = x.daily_limit, sort_order = x.so
      where id = x.id;
      ids := ids || x.id;
    else
      insert into public."Black_Market_Items" (item_id, equipment_id, species_id, monster_level, price, weekdays, fixed, weight, daily_limit, sort_order)
      values (x.item_id, x.equipment_id, x.species_id, coalesce(x.monster_level, 1), x.price, coalesce(x.weekdays, '{}'),
              coalesce(x.fixed, false), coalesce(x.weight, 1), x.daily_limit, x.so)
      returning id into nid;
      ids := ids || nid;
    end if;
  end loop;
  return ids;
end;
$$;
revoke execute on function public.save_black_market(jsonb, jsonb) from public, anon;
grant execute on function public.save_black_market(jsonb, jsonb) to authenticated;
