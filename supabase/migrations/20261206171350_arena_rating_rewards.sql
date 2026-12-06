-- =========================================================
-- 闘技場: レート・勝利報酬・闘技場ショップ
--   Arena_Ratings : プレイヤーごとのレート（はじめは 1500）と勝ち負けの数。全員が読める（ランキング用）
--     リアルタイム対戦は 2 人とも、登録パーティとの対戦は挑戦した人だけ変わる（公開した人は変わらない）
--     変わる量はイロレーティング（K = 32）。引き分け（相打ち）は 0.5 勝として数える
--   Arena_Settings: 勝利報酬のアイテムと個数（リアルタイム・登録パーティ別）、1 日に報酬をもらえる回数（null なら無制限）
--   Arena_Daily_Rewards: その日（日本時間）に報酬をもらった回数
--   Arena_Matches.result: 対戦が終わったときのレートの変化と報酬（画面に出す）
--   Arena_Shop_Items: 闘技場ショップ。cost_item_id のアイテムを cost_quantity 個と交換で、アイテムか装備をもらう
--   精算は arena_settle（Edge Function が対戦の終わりに 1 回だけ呼ぶ）
-- =========================================================

create table public."Arena_Ratings" (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  rating int not null default 1500,
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public."Arena_Ratings" enable row level security;
create policy "ログインユーザーはレートを読める" on public."Arena_Ratings" for select to authenticated using (true);
grant select on public."Arena_Ratings" to authenticated;
grant all on public."Arena_Ratings" to service_role;

create table public."Arena_Settings" (
  id int primary key default 1 check (id = 1),
  reward_item_id bigint references public."Items" (id) on delete set null,
  reward_live int not null default 3 check (reward_live >= 0),
  reward_ghost int not null default 1 check (reward_ghost >= 0),
  daily_reward_limit int check (daily_reward_limit is null or daily_reward_limit >= 0)
);
insert into public."Arena_Settings" (id) values (1);
alter table public."Arena_Settings" enable row level security;
create policy "ログインユーザーは闘技場の設定を読める" on public."Arena_Settings" for select to authenticated using (true);
grant select on public."Arena_Settings" to authenticated;
grant all on public."Arena_Settings" to service_role;

create table public."Arena_Daily_Rewards" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (owner_id, day)
);
alter table public."Arena_Daily_Rewards" enable row level security;
create policy "自分の報酬の回数を読める" on public."Arena_Daily_Rewards" for select to authenticated using (owner_id = auth.uid());
grant select on public."Arena_Daily_Rewards" to authenticated;
grant all on public."Arena_Daily_Rewards" to service_role;

alter table public."Arena_Matches" add column result jsonb;

create table public."Arena_Shop_Items" (
  id bigint generated always as identity primary key,
  item_id bigint references public."Items" (id) on delete cascade,
  equipment_id bigint references public."Equipments" (id) on delete cascade,
  cost_item_id bigint not null references public."Items" (id) on delete cascade,
  cost_quantity int not null check (cost_quantity > 0),
  sort_order int not null default 0,
  constraint "Arena_Shop_Items_one" check ((item_id is not null)::int + (equipment_id is not null)::int = 1)
);
alter table public."Arena_Shop_Items" enable row level security;
create policy "ログインユーザーは闘技場ショップの品を読める" on public."Arena_Shop_Items" for select to authenticated using (true);
grant select on public."Arena_Shop_Items" to authenticated;
grant all on public."Arena_Shop_Items" to service_role;

-- 今日（日本時間）
create function public.arena_today()
returns date
language sql
stable
as $$ select (now() at time zone 'Asia/Tokyo')::date $$;

-- レートを 1 人ぶん更新する（score: 1 勝ち / 0 負け / 0.5 引き分け）。戻り値: 変化量
create function public.arena_rate(p_owner_id uuid, p_opponent_rating int, p_score numeric)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  cur int;
  expected numeric;
  delta int;
begin
  insert into public."Arena_Ratings" (owner_id) values (p_owner_id) on conflict do nothing;
  select rating into cur from public."Arena_Ratings" where owner_id = p_owner_id for update;
  expected := 1 / (1 + power(10, (p_opponent_rating - cur) / 400.0));
  delta := round(32 * (p_score - expected));
  update public."Arena_Ratings"
     set rating = greatest(0, cur + delta),
         wins = wins + (p_score = 1)::int,
         losses = losses + (p_score = 0)::int,
         draws = draws + (p_score = 0.5)::int,
         updated_at = now()
   where owner_id = p_owner_id;
  return delta;
end;
$$;

-- 勝利報酬（1 日の上限まで）。戻り値: もらった個数（0 なら上限・設定なし）
create function public.arena_reward(p_owner_id uuid, p_quantity int)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  st record;
  used int;
begin
  select * into st from public."Arena_Settings" where id = 1;
  if st.reward_item_id is null or coalesce(p_quantity, 0) <= 0 then
    return 0;
  end if;
  insert into public."Arena_Daily_Rewards" (owner_id, day) values (p_owner_id, public.arena_today()) on conflict do nothing;
  select count into used from public."Arena_Daily_Rewards" where owner_id = p_owner_id and day = public.arena_today() for update;
  if st.daily_reward_limit is not null and used >= st.daily_reward_limit then
    return 0;
  end if;
  update public."Arena_Daily_Rewards" set count = count + 1 where owner_id = p_owner_id and day = public.arena_today();
  perform public.grant_item(p_owner_id, st.reward_item_id, p_quantity);
  return p_quantity;
end;
$$;

-- 終わった対戦を精算する（レートと勝利報酬）。1 つの対戦につき 1 回だけ（result が入っていれば何もしない）
create function public.arena_settle(p_match_id uuid)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  m record;
  st record;
  host_rating int;
  opp_rating int;
  host_score numeric;
  res jsonb;
  host_delta int;
  guest_delta int := null;
  host_reward int := 0;
  guest_reward int := 0;
  opp uuid;
begin
  select * into m from public."Arena_Matches" where id = p_match_id for update;
  if not found or m.status <> 'finished' or m.result is not null then
    return coalesce(m.result, 'null'::jsonb);
  end if;
  select * into st from public."Arena_Settings" where id = 1;
  opp := coalesce(m.guest_id, m.opponent_id);
  insert into public."Arena_Ratings" (owner_id) values (m.host_id) on conflict do nothing;
  if opp is not null then
    insert into public."Arena_Ratings" (owner_id) values (opp) on conflict do nothing;
  end if;
  select rating into host_rating from public."Arena_Ratings" where owner_id = m.host_id;
  select coalesce((select rating from public."Arena_Ratings" where owner_id = opp), 1500) into opp_rating;
  host_score := case when m.winner_id is null then 0.5 when m.winner_id = m.host_id then 1 else 0 end;

  host_delta := public.arena_rate(m.host_id, opp_rating, host_score);
  if m.mode = 'live' and m.guest_id is not null then
    guest_delta := public.arena_rate(m.guest_id, host_rating, 1 - host_score);
  end if;
  -- 勝利報酬（対戦に参加した人だけ。登録パーティの持ち主はもらわない）
  if m.winner_id = m.host_id then
    host_reward := public.arena_reward(m.host_id, case when m.mode = 'live' then st.reward_live else st.reward_ghost end);
  elsif m.mode = 'live' and m.winner_id = m.guest_id then
    guest_reward := public.arena_reward(m.guest_id, st.reward_live);
  end if;

  res := jsonb_build_object(
    'host', jsonb_build_object('delta', host_delta, 'rating', (select rating from public."Arena_Ratings" where owner_id = m.host_id), 'reward', host_reward),
    'guest', case when guest_delta is null then null else
      jsonb_build_object('delta', guest_delta, 'rating', (select rating from public."Arena_Ratings" where owner_id = m.guest_id), 'reward', guest_reward) end,
    'reward_item_id', st.reward_item_id
  );
  update public."Arena_Matches" set result = res where id = p_match_id;
  return res;
end;
$$;

revoke execute on function public.arena_rate(uuid, int, numeric) from public, anon, authenticated;
revoke execute on function public.arena_reward(uuid, int) from public, anon, authenticated;
revoke execute on function public.arena_settle(uuid) from public, anon, authenticated;
grant execute on function public.arena_rate(uuid, int, numeric) to service_role;
grant execute on function public.arena_reward(uuid, int) to service_role;
grant execute on function public.arena_settle(uuid) to service_role;

-- ランキング（上位 p_limit 人。名前付き）
create function public.arena_ranking(p_limit int default 20)
returns table (owner_id uuid, name text, rating int, wins int, losses int, draws int)
language sql
stable
security definer set search_path = ''
as $$
  select r.owner_id, coalesce(nullif(p.display_name, ''), '名無しのトレーナー'), r.rating, r.wins, r.losses, r.draws
    from public."Arena_Ratings" r
    left join public.profiles p on p.id = r.owner_id
   where r.wins + r.losses + r.draws > 0
   order by r.rating desc, r.wins desc, r.updated_at
   limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;
revoke execute on function public.arena_ranking(int) from public, anon;
grant execute on function public.arena_ranking(int) to authenticated;

-- 闘技場ショップで交換する（p_quantity 回ぶん）
create function public.arena_shop_buy(p_shop_item_id bigint, p_quantity int)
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
    raise exception '交換する数は 1〜99 にしてください';
  end if;
  select * into s from public."Arena_Shop_Items" where id = p_shop_item_id;
  if not found then
    raise exception 'その品はありません';
  end if;
  perform public.consume_item(uid, s.cost_item_id, s.cost_quantity * p_quantity);
  if s.item_id is not null then
    perform public.grant_item(uid, s.item_id, p_quantity);
  else
    for i in 1..p_quantity loop
      perform public.grant_equipment(uid, s.equipment_id, 0);
    end loop;
  end if;
end;
$$;
revoke execute on function public.arena_shop_buy(bigint, int) from public, anon;
grant execute on function public.arena_shop_buy(bigint, int) to authenticated;

-- 闘技場の設定と闘技場ショップを保存する（管理者のみ）
--   p_settings: { reward_item_id, reward_live, reward_ghost, daily_reward_limit }
--   p_listing : [{ item_id | equipment_id, cost_item_id, cost_quantity }]（並び順のまま。全部置き換える）
create function public.save_arena_settings(p_settings jsonb, p_listing jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  update public."Arena_Settings" set
    reward_item_id = (p_settings->>'reward_item_id')::bigint,
    reward_live = coalesce((p_settings->>'reward_live')::int, 0),
    reward_ghost = coalesce((p_settings->>'reward_ghost')::int, 0),
    daily_reward_limit = (p_settings->>'daily_reward_limit')::int
  where id = 1;
  delete from public."Arena_Shop_Items" where true;
  insert into public."Arena_Shop_Items" (item_id, equipment_id, cost_item_id, cost_quantity, sort_order)
  select x.item_id, x.equipment_id, x.cost_item_id, x.cost_quantity, (x.ord - 1)::int
    from rows from (jsonb_to_recordset(coalesce(p_listing, '[]'::jsonb)) as (item_id bigint, equipment_id bigint, cost_item_id bigint, cost_quantity int))
      with ordinality as x(item_id, equipment_id, cost_item_id, cost_quantity, ord);
end;
$$;
revoke execute on function public.save_arena_settings(jsonb, jsonb) from public, anon;
grant execute on function public.save_arena_settings(jsonb, jsonb) to authenticated;

-- 勝利報酬のアイテム「闘技場メダル」（同じ名前がなければ作る）。1 日 10 回まで
-- （id は今ある一番大きい id（100 未満なら 100）の続き。手元の初期データの id と重ならないように）
insert into public."Items" (id, name, description)
select (select greatest(coalesce(max(id), 0), 100) from public."Items") + 1, '闘技場メダル',
       '闘技場で勝つともらえるメダル。闘技場ショップで、アイテムや装備と交換できる。'
 where not exists (select 1 from public."Items" where name = '闘技場メダル');
select setval(pg_get_serial_sequence('public."Items"', 'id'), (select max(id) from public."Items"));
update public."Arena_Settings"
   set reward_item_id = (select id from public."Items" where name = '闘技場メダル' order by id limit 1),
       daily_reward_limit = 10
 where id = 1;
