-- 期間限定イベント: 期間（開始・終了）・バナー・イベントページ・限定エリア・限定アイテム・特別交換・ミッション
--   期間は starts_at <= now() < ends_at。期間外のイベントはプレイヤーから読めない（管理者は読める）
create table public."Events" (
  id bigint generated always as identity primary key,
  name text not null check (trim(name) <> ''),
  -- バナーの下に出す一言
  summary text not null default '',
  -- イベントページの説明（Markdown）
  description text not null default '',
  banner_path text check (banner_path is null or banner_path like 'events/%'),
  -- バナー・イベントページから開く攻略記事
  wiki_page_id bigint references public."Wiki_Pages"(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
alter table public."Events" enable row level security;
create policy "開催中のイベントは誰でも読める" on public."Events"
  for select to anon, authenticated using ((starts_at <= now() and now() < ends_at) or public.is_admin());
grant select on public."Events" to anon, authenticated;
grant all on public."Events" to service_role;

-- イベントが開催中か
create function public.event_active(p_event_id bigint)
returns boolean
language sql
stable
security definer set search_path = ''
as $$ select exists (select 1 from public."Events" where id = p_event_id and starts_at <= now() and now() < ends_at) $$;
grant execute on function public.event_active(bigint) to anon, authenticated, service_role;

-- 限定エリア（期間外は出発・スキップできない）・限定アイテム（期間が終わっても持ったまま）
alter table public."Areas" add column event_id bigint references public."Events"(id) on delete set null;
alter table public."Items" add column event_id bigint references public."Events"(id) on delete set null;

-- 報酬の種類: item（アイテム × quantity）/ equipment（装備 × quantity）/ monster（モンスター Lv level × quantity）/ perica（ペリーカ quantity）
create function public.grant_event_reward(p_owner_id uuid, p_kind text, p_ref_id bigint, p_quantity int, p_level int)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if p_quantity is null or p_quantity < 1 then
    return;
  end if;
  case p_kind
    when 'item' then perform public.grant_item(p_owner_id, p_ref_id, p_quantity);
    when 'equipment' then
      for i in 1..p_quantity loop perform public.grant_equipment(p_owner_id, p_ref_id, 0); end loop;
    when 'monster' then
      for i in 1..p_quantity loop perform public.grant_monster(p_owner_id, p_ref_id, greatest(1, coalesce(p_level, 1)), 'event'); end loop;
    when 'perica' then perform public.grant_currency(p_owner_id, 'perica', p_quantity::bigint);
    else raise exception '報酬の種類が不正です: %', p_kind;
  end case;
end;
$$;
revoke execute on function public.grant_event_reward(uuid, text, bigint, int, int) from public, anon, authenticated;
grant execute on function public.grant_event_reward(uuid, text, bigint, int, int) to service_role;

-- ---------------------------------------------------------------- 特別交換
create table public."Event_Exchanges" (
  id bigint generated always as identity primary key,
  event_id bigint not null references public."Events"(id) on delete cascade,
  cost_item_id bigint not null references public."Items"(id) on delete cascade,
  cost_quantity int not null check (cost_quantity between 1 and 999999),
  reward_kind text not null check (reward_kind in ('item', 'equipment', 'monster', 'perica')),
  reward_id bigint,
  reward_quantity int not null default 1 check (reward_quantity between 1 and 999999),
  reward_level int check (reward_level is null or reward_level between 1 and 99),
  -- 1 人が交換できる回数（空なら無制限）
  limit_per_player int check (limit_per_player is null or limit_per_player >= 1),
  sort_order int not null default 0,
  check ((reward_kind = 'perica') = (reward_id is null))
);
create index on public."Event_Exchanges" (event_id);
alter table public."Event_Exchanges" enable row level security;
create policy "開催中のイベントの交換を読める" on public."Event_Exchanges"
  for select to authenticated using (public.event_active(event_id) or public.is_admin());
grant select on public."Event_Exchanges" to authenticated;
grant all on public."Event_Exchanges" to service_role;

create table public."Player_Event_Exchanges" (
  owner_id uuid not null references auth.users(id) on delete cascade,
  exchange_id bigint not null references public."Event_Exchanges"(id) on delete cascade,
  count int not null default 0,
  primary key (owner_id, exchange_id)
);
alter table public."Player_Event_Exchanges" enable row level security;
create policy "自分の交換回数を読める" on public."Player_Event_Exchanges" for select to authenticated using (owner_id = auth.uid());
grant select on public."Player_Event_Exchanges" to authenticated;
grant all on public."Player_Event_Exchanges" to service_role;

-- ---------------------------------------------------------------- ミッション
--   kind: period（期間中の合計）/ daily（毎朝 6 時（日本時間）にリセット。game_day() ごと）
--   metric: clear（探索をクリア）/ win（戦闘に勝つ。ボスを含む）/ gain_item（item_id を手に入れる。個数）/ exchange（特別交換をする。回数）
--   area_scope: any（どのエリアでも）/ event（このイベントのエリア）/ area（area_id のエリア）。clear・win だけ
create table public."Event_Missions" (
  id bigint generated always as identity primary key,
  event_id bigint not null references public."Events"(id) on delete cascade,
  kind text not null check (kind in ('period', 'daily')),
  title text not null check (trim(title) <> ''),
  metric text not null check (metric in ('clear', 'win', 'gain_item', 'exchange')),
  area_scope text not null default 'event' check (area_scope in ('any', 'event', 'area')),
  area_id bigint references public."Areas"(id) on delete cascade,
  item_id bigint references public."Items"(id) on delete cascade,
  target int not null check (target between 1 and 99999999),
  reward_kind text not null check (reward_kind in ('item', 'equipment', 'monster', 'perica')),
  reward_id bigint,
  reward_quantity int not null default 1 check (reward_quantity between 1 and 999999),
  reward_level int check (reward_level is null or reward_level between 1 and 99),
  sort_order int not null default 0,
  check ((reward_kind = 'perica') = (reward_id is null)),
  check ((metric = 'gain_item') = (item_id is not null)),
  check ((area_scope = 'area') = (area_id is not null))
);
create index on public."Event_Missions" (event_id);
alter table public."Event_Missions" enable row level security;
create policy "開催中のイベントのミッションを読める" on public."Event_Missions"
  for select to authenticated using (public.event_active(event_id) or public.is_admin());
grant select on public."Event_Missions" to authenticated;
grant all on public."Event_Missions" to service_role;

-- 進み具合。day は daily なら game_day()、period なら 2000-01-01
create table public."Player_Event_Missions" (
  owner_id uuid not null references auth.users(id) on delete cascade,
  mission_id bigint not null references public."Event_Missions"(id) on delete cascade,
  day date not null,
  progress bigint not null default 0,
  claimed_at timestamptz,
  primary key (owner_id, mission_id, day)
);
alter table public."Player_Event_Missions" enable row level security;
create policy "自分のミッションの進み具合を読める" on public."Player_Event_Missions" for select to authenticated using (owner_id = auth.uid());
grant select on public."Player_Event_Missions" to authenticated;
grant all on public."Player_Event_Missions" to service_role;

-- ミッションのその日の区切り
create function public.event_mission_day(p_kind text)
returns date
language sql
stable
set search_path = ''
as $$ select case when p_kind = 'daily' then public.game_day() else date '2000-01-01' end $$;
grant execute on function public.event_mission_day(text) to authenticated, service_role;

-- 進める（開催中のイベントのミッションだけ）。p_area_id: クリア・勝利のエリア、p_item_id: 手に入れたアイテム
create function public.bump_event_missions(p_owner_id uuid, p_metric text, p_amount bigint, p_area_id bigint, p_item_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  m record;
begin
  if p_owner_id is null or p_amount is null or p_amount <= 0 then
    return;
  end if;
  for m in
    select em.id, em.kind
      from public."Event_Missions" em
      join public."Events" e on e.id = em.event_id and e.starts_at <= now() and now() < e.ends_at
     where em.metric = p_metric
       and (p_metric <> 'gain_item' or em.item_id = p_item_id)
       and (p_metric not in ('clear', 'win') or case em.area_scope
              when 'any' then true
              when 'area' then em.area_id = p_area_id
              else exists (select 1 from public."Areas" a where a.id = p_area_id and a.event_id = em.event_id)
            end)
  loop
    insert into public."Player_Event_Missions" as pm (owner_id, mission_id, day, progress)
    values (p_owner_id, m.id, public.event_mission_day(m.kind), p_amount)
    on conflict (owner_id, mission_id, day) do update set progress = pm.progress + excluded.progress;
  end loop;
end;
$$;
revoke execute on function public.bump_event_missions(uuid, text, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.bump_event_missions(uuid, text, bigint, bigint, bigint) to service_role;

-- 探索をクリアしたとき（スキップも同じ。スキップの戦闘も Battles に残るので、勝利は下のトリガーで数える）
create function public.event_missions_on_expedition()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.status = 'cleared' and (tg_op = 'INSERT' or old.status is distinct from 'cleared') then
    perform public.bump_event_missions(new.owner_id, 'clear', 1, new.area_id, null);
  end if;
  return null;
end;
$$;
create trigger event_missions_on_expedition after insert or update of status on public."Expeditions"
  for each row execute function public.event_missions_on_expedition();

-- 戦闘に勝ったとき（探索の戦闘だけ）
create function public.event_missions_on_battle()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  area bigint;
begin
  if new.status = 'won' and old.status is distinct from 'won' and new.expedition_id is not null then
    select area_id into area from public."Expeditions" where id = new.expedition_id;
    perform public.bump_event_missions(new.owner_id, 'win', 1, area, null);
  end if;
  return null;
end;
$$;
create trigger event_missions_on_battle after update of status on public."Battles"
  for each row execute function public.event_missions_on_battle();

-- アイテムが増えたとき
create function public.event_missions_on_item()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  gained bigint := new.quantity - case when tg_op = 'UPDATE' then old.quantity else 0 end;
begin
  if gained > 0 then
    perform public.bump_event_missions(new.owner_id, 'gain_item', gained, null, new.item_id);
  end if;
  return null;
end;
$$;
create trigger event_missions_on_item after insert or update of quantity on public."Player_Items"
  for each row execute function public.event_missions_on_item();

-- 特別交換する（p_times 回まとめて）
create function public.event_exchange(p_exchange_id bigint, p_times int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  x record;
  used int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_times is null or p_times < 1 or p_times > 99 then
    raise exception '交換する回数は 1〜99 にしてください';
  end if;
  select * into x from public."Event_Exchanges" where id = p_exchange_id;
  if x.id is null or not public.event_active(x.event_id) then
    raise exception 'この交換は今はできません（イベントの期間外です）';
  end if;
  if x.reward_kind = 'monster' and p_times * x.reward_quantity > 10 then
    raise exception 'モンスターは 1 回に 10 体まで交換できます';
  end if;
  insert into public."Player_Event_Exchanges" (owner_id, exchange_id) values (uid, x.id) on conflict do nothing;
  select count into used from public."Player_Event_Exchanges" where owner_id = uid and exchange_id = x.id for update;
  if x.limit_per_player is not null and used + p_times > x.limit_per_player then
    raise exception 'あと % 回までしか交換できません', greatest(0, x.limit_per_player - used);
  end if;
  perform public.consume_item(uid, x.cost_item_id, x.cost_quantity * p_times);
  update public."Player_Event_Exchanges" set count = count + p_times where owner_id = uid and exchange_id = x.id;
  perform public.grant_event_reward(uid, x.reward_kind, x.reward_id, x.reward_quantity * p_times, x.reward_level);
  perform public.bump_event_missions(uid, 'exchange', p_times, null, null);
end;
$$;
revoke execute on function public.event_exchange(bigint, int) from public, anon;
grant execute on function public.event_exchange(bigint, int) to authenticated;

-- ミッションの報酬を受け取る（開催中だけ。デイリーはその日のうち）
create function public.claim_event_mission(p_mission_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  m record;
  pm record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into m from public."Event_Missions" where id = p_mission_id;
  if m.id is null or not public.event_active(m.event_id) then
    raise exception 'このミッションは今は受け取れません（イベントの期間外です）';
  end if;
  select * into pm from public."Player_Event_Missions"
   where owner_id = uid and mission_id = m.id and day = public.event_mission_day(m.kind) for update;
  if pm.owner_id is null or pm.progress < m.target then
    raise exception 'まだ達成していません';
  end if;
  if pm.claimed_at is not null then
    raise exception 'もう受け取っています';
  end if;
  update public."Player_Event_Missions" set claimed_at = now()
   where owner_id = uid and mission_id = m.id and day = pm.day;
  perform public.grant_event_reward(uid, m.reward_kind, m.reward_id, m.reward_quantity, m.reward_level);
end;
$$;
revoke execute on function public.claim_event_mission(bigint) from public, anon;
grant execute on function public.claim_event_mission(bigint) to authenticated;

-- ---------------------------------------------------------------- 管理者: イベントの保存
--   p_event: { id?, name, summary, description, banner_path, wiki_page_id, starts_at, ends_at, sort_order, area_ids, item_ids }
--   p_exchanges / p_missions: 行の配列（id があれば書き換え、なければ追加、載っていない行は消す）
create function public.save_event(p_event jsonb, p_exchanges jsonb, p_missions jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := nullif(p_event->>'id', '')::bigint;
  r jsonb;
  keep bigint[];
  rid bigint;
  ord int;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  if eid is null then
    insert into public."Events" (name, summary, description, banner_path, wiki_page_id, starts_at, ends_at, sort_order)
    values (trim(p_event->>'name'), coalesce(p_event->>'summary', ''), coalesce(p_event->>'description', ''),
            nullif(p_event->>'banner_path', ''), nullif(p_event->>'wiki_page_id', '')::bigint,
            (p_event->>'starts_at')::timestamptz, (p_event->>'ends_at')::timestamptz, coalesce((p_event->>'sort_order')::int, 0))
    returning id into eid;
  else
    update public."Events" set
      name = trim(p_event->>'name'), summary = coalesce(p_event->>'summary', ''), description = coalesce(p_event->>'description', ''),
      banner_path = nullif(p_event->>'banner_path', ''), wiki_page_id = nullif(p_event->>'wiki_page_id', '')::bigint,
      starts_at = (p_event->>'starts_at')::timestamptz, ends_at = (p_event->>'ends_at')::timestamptz,
      sort_order = coalesce((p_event->>'sort_order')::int, 0)
     where id = eid;
    if not found then
      raise exception 'イベントが見つかりません';
    end if;
  end if;

  keep := '{}';
  ord := 0;
  for r in select * from jsonb_array_elements(coalesce(p_exchanges, '[]'::jsonb)) loop
    ord := ord + 1;
    rid := nullif(r->>'id', '')::bigint;
    if rid is not null and exists (select 1 from public."Event_Exchanges" where id = rid and event_id = eid) then
      update public."Event_Exchanges" set
        cost_item_id = (r->>'cost_item_id')::bigint, cost_quantity = (r->>'cost_quantity')::int,
        reward_kind = r->>'reward_kind', reward_id = case when r->>'reward_kind' = 'perica' then null else (r->>'reward_id')::bigint end,
        reward_quantity = (r->>'reward_quantity')::int, reward_level = case when r->>'reward_kind' = 'monster' then (r->>'reward_level')::int end,
        limit_per_player = nullif(r->>'limit_per_player', '')::int, sort_order = ord
       where id = rid;
    else
      insert into public."Event_Exchanges" (event_id, cost_item_id, cost_quantity, reward_kind, reward_id, reward_quantity, reward_level, limit_per_player, sort_order)
      values (eid, (r->>'cost_item_id')::bigint, (r->>'cost_quantity')::int, r->>'reward_kind',
              case when r->>'reward_kind' = 'perica' then null else (r->>'reward_id')::bigint end,
              (r->>'reward_quantity')::int, case when r->>'reward_kind' = 'monster' then (r->>'reward_level')::int end,
              nullif(r->>'limit_per_player', '')::int, ord)
      returning id into rid;
    end if;
    keep := keep || rid;
  end loop;
  delete from public."Event_Exchanges" where event_id = eid and not (id = any (keep));

  keep := '{}';
  ord := 0;
  for r in select * from jsonb_array_elements(coalesce(p_missions, '[]'::jsonb)) loop
    ord := ord + 1;
    rid := nullif(r->>'id', '')::bigint;
    if rid is not null and exists (select 1 from public."Event_Missions" where id = rid and event_id = eid) then
      update public."Event_Missions" set
        kind = r->>'kind', title = trim(r->>'title'), metric = r->>'metric',
        area_scope = case when r->>'metric' in ('clear', 'win') then r->>'area_scope' else 'any' end,
        area_id = case when r->>'metric' in ('clear', 'win') and r->>'area_scope' = 'area' then (r->>'area_id')::bigint end,
        item_id = case when r->>'metric' = 'gain_item' then (r->>'item_id')::bigint end,
        target = (r->>'target')::int,
        reward_kind = r->>'reward_kind', reward_id = case when r->>'reward_kind' = 'perica' then null else (r->>'reward_id')::bigint end,
        reward_quantity = (r->>'reward_quantity')::int, reward_level = case when r->>'reward_kind' = 'monster' then (r->>'reward_level')::int end,
        sort_order = ord
       where id = rid;
    else
      insert into public."Event_Missions" (event_id, kind, title, metric, area_scope, area_id, item_id, target, reward_kind, reward_id, reward_quantity, reward_level, sort_order)
      values (eid, r->>'kind', trim(r->>'title'), r->>'metric',
              case when r->>'metric' in ('clear', 'win') then r->>'area_scope' else 'any' end,
              case when r->>'metric' in ('clear', 'win') and r->>'area_scope' = 'area' then (r->>'area_id')::bigint end,
              case when r->>'metric' = 'gain_item' then (r->>'item_id')::bigint end,
              (r->>'target')::int, r->>'reward_kind',
              case when r->>'reward_kind' = 'perica' then null else (r->>'reward_id')::bigint end,
              (r->>'reward_quantity')::int, case when r->>'reward_kind' = 'monster' then (r->>'reward_level')::int end, ord)
      returning id into rid;
    end if;
    keep := keep || rid;
  end loop;
  delete from public."Event_Missions" where event_id = eid and not (id = any (keep));

  -- 限定エリア・限定アイテム（area_ids / item_ids に載っているものをこのイベントのものに。外したものはイベントなしに）
  if p_event ? 'area_ids' then
    update public."Areas" set event_id = null where event_id = eid
       and not (id = any (array(select jsonb_array_elements_text(p_event->'area_ids')::bigint)));
    update public."Areas" set event_id = eid where id = any (array(select jsonb_array_elements_text(p_event->'area_ids')::bigint));
  end if;
  if p_event ? 'item_ids' then
    update public."Items" set event_id = null where event_id = eid
       and not (id = any (array(select jsonb_array_elements_text(p_event->'item_ids')::bigint)));
    update public."Items" set event_id = eid where id = any (array(select jsonb_array_elements_text(p_event->'item_ids')::bigint));
  end if;
  return eid;
end;
$$;
revoke execute on function public.save_event(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_event(jsonb, jsonb, jsonb) to authenticated;

create function public.delete_event(p_event_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  delete from public."Events" where id = p_event_id;
end;
$$;
revoke execute on function public.delete_event(bigint) from public, anon;
grant execute on function public.delete_event(bigint) to authenticated;

-- 限定エリアは、イベントの期間外は出発・スキップできない
create or replace function public.create_expedition(p_owner_id uuid, p_area_id bigint)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  dish bigint;
  eid uuid;
  days int[];
  ev bigint;
begin
  select weekdays, event_id into days, ev from public."Areas" where id = p_area_id;
  if ev is not null and not public.event_active(ev) then
    raise exception 'このエリアはイベントの期間外のため挑戦できません';
  end if;
  if days is not null and cardinality(days) > 0 and not (public.jst_weekday() = any (days)) then
    raise exception 'このエリアは今日は挑戦できません（%曜日）',
      (select string_agg((array['日','月','火','水','木','金','土'])[d + 1], '・' order by d) from unnest(days) d);
  end if;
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

-- 画像の軽量化: イベントのバナー・スロットの絵柄の画像も対象にする
create or replace function public.admin_image_usage()
returns table (path text, bytes bigint, uses int)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  return query
  with used as (
    select image_path p from public."Monster_Species" where image_path is not null
    union all select image_path from public."Character_Portraits" where image_path is not null
    union all select image_path from public."Items" where image_path is not null
    union all select image_path from public."Equipments" where image_path is not null
    union all select image_path from public."Status_Icons" where image_path is not null
    union all select image_path from public."Areas" where image_path is not null
    union all select background_image_path from public."UI_Screens" where background_image_path is not null
    union all select props->>'imagePath' from public."UI_Elements" where props->>'imagePath' is not null
    union all select species_egg_image_path from public."House_Settings" where species_egg_image_path is not null
    union all select image_path from public."Slot_Symbols" where image_path is not null
    union all select banner_path from public."Events" where banner_path is not null
  )
  select u.p, (o.metadata->>'size')::bigint, count(*)::int
    from used u
    left join storage.objects o on o.bucket_id = 'Images' and o.name = u.p
   group by u.p, o.metadata->>'size'
   order by 2 desc nulls last;
end;
$$;
revoke execute on function public.admin_image_usage() from public, anon;
grant execute on function public.admin_image_usage() to authenticated;

create or replace function public.admin_replace_image_path(p_old text, p_new text)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  n int := 0;
  c int;
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  if coalesce(p_old, '') = '' or coalesce(p_new, '') = '' or p_old = p_new then
    raise exception 'パスが不正です';
  end if;
  if split_part(p_old, '/', 1) <> split_part(p_new, '/', 1) then
    raise exception '同じフォルダの画像にだけ差し替えられます';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'Images' and name = p_new) then
    raise exception '差し替え先の画像がありません: %', p_new;
  end if;
  update public."Monster_Species" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Character_Portraits" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Items" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Equipments" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Status_Icons" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Areas" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."UI_Screens" set background_image_path = p_new where background_image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."UI_Elements" set props = jsonb_set(props, '{imagePath}', to_jsonb(p_new)) where props->>'imagePath' = p_old; get diagnostics c = row_count; n := n + c;
  update public."House_Settings" set species_egg_image_path = p_new where species_egg_image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Slot_Symbols" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Events" set banner_path = p_new where banner_path = p_old; get diagnostics c = row_count; n := n + c;
  return n;
end;
$$;
revoke execute on function public.admin_replace_image_path(text, text) from public, anon;
grant execute on function public.admin_replace_image_path(text, text) to authenticated;
