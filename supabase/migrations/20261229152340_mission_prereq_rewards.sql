-- ミッション: 前提ミッション（その報酬を受け取るまで暗くなり、受け取れない）と、報酬の複数化
create table public."Event_Mission_Rewards" (
  id bigint generated always as identity primary key,
  mission_id bigint not null references public."Event_Missions"(id) on delete cascade,
  reward_kind text not null check (reward_kind in ('item', 'equipment', 'monster', 'perica')),
  reward_id bigint,
  reward_quantity int not null default 1 check (reward_quantity between 1 and 999999),
  reward_level int check (reward_level is null or reward_level between 1 and 99),
  sort_order int not null default 0,
  check ((reward_kind = 'perica') = (reward_id is null))
);
create index on public."Event_Mission_Rewards" (mission_id);
alter table public."Event_Mission_Rewards" enable row level security;
create policy "開催中のイベントのミッションの報酬を読める" on public."Event_Mission_Rewards"
  for select to authenticated using (exists (select 1 from public."Event_Missions" m where m.id = mission_id and (public.event_active(m.event_id) or public.is_admin())));
grant select on public."Event_Mission_Rewards" to authenticated;
grant all on public."Event_Mission_Rewards" to service_role;

-- 今の報酬を移して、ミッションの報酬の列を消す
insert into public."Event_Mission_Rewards" (mission_id, reward_kind, reward_id, reward_quantity, reward_level, sort_order)
select id, reward_kind, reward_id, reward_quantity, reward_level, 1 from public."Event_Missions";
alter table public."Event_Missions" drop column reward_kind, drop column reward_id, drop column reward_quantity, drop column reward_level;

alter table public."Event_Missions" add column prereq_mission_id bigint references public."Event_Missions"(id) on delete set null;
alter table public."Event_Missions" add constraint "Event_Missions_prereq_check" check (prereq_mission_id is null or prereq_mission_id <> id);

-- 受け取る: 前提ミッションの報酬を受け取ったあとだけ。報酬はすべて渡す
-- （進み具合は前提に関係なく期間中ずっと数えているので、前提を受け取った時点で達成していればすぐ受け取れる）
create or replace function public.claim_event_mission(p_mission_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  m record;
  pre record;
  pm record;
  w record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into m from public."Event_Missions" where id = p_mission_id;
  if m.id is null or not public.event_active(m.event_id) then
    raise exception 'このミッションは今は受け取れません（イベントの期間外です）';
  end if;
  if m.prereq_mission_id is not null then
    select * into pre from public."Event_Missions" where id = m.prereq_mission_id;
    if not exists (select 1 from public."Player_Event_Missions"
                    where owner_id = uid and mission_id = pre.id and day = public.event_mission_day(pre.kind) and claimed_at is not null) then
      raise exception '先に「%」の報酬を受け取ってください', pre.title;
    end if;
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
  for w in select * from public."Event_Mission_Rewards" where mission_id = m.id order by sort_order loop
    perform public.grant_event_reward(uid, w.reward_kind, w.reward_id, w.reward_quantity, w.reward_level);
  end loop;
end;
$$;
revoke execute on function public.claim_event_mission(bigint) from public, anon;
grant execute on function public.claim_event_mission(bigint) to authenticated;

-- 保存: ミッションの報酬（複数）と前提ミッションも保存する
create or replace function public.save_event(p_event jsonb, p_exchanges jsonb, p_missions jsonb)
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
    insert into public."Events" (name, summary, description, banner_path, wiki_page_id, announce_at, starts_at, ends_at, sort_order)
    values (trim(p_event->>'name'), coalesce(p_event->>'summary', ''), coalesce(p_event->>'description', ''),
            nullif(p_event->>'banner_path', ''), nullif(p_event->>'wiki_page_id', '')::bigint, nullif(p_event->>'announce_at', '')::timestamptz,
            (p_event->>'starts_at')::timestamptz, (p_event->>'ends_at')::timestamptz, coalesce((p_event->>'sort_order')::int, 0))
    returning id into eid;
  else
    update public."Events" set
      name = trim(p_event->>'name'), summary = coalesce(p_event->>'summary', ''), description = coalesce(p_event->>'description', ''),
      banner_path = nullif(p_event->>'banner_path', ''), wiki_page_id = nullif(p_event->>'wiki_page_id', '')::bigint,
      announce_at = nullif(p_event->>'announce_at', '')::timestamptz,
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
        sort_order = ord
       where id = rid;
    else
      insert into public."Event_Missions" (event_id, kind, title, metric, area_scope, area_id, item_id, target, sort_order)
      values (eid, r->>'kind', trim(r->>'title'), r->>'metric',
              case when r->>'metric' in ('clear', 'win') then r->>'area_scope' else 'any' end,
              case when r->>'metric' in ('clear', 'win') and r->>'area_scope' = 'area' then (r->>'area_id')::bigint end,
              case when r->>'metric' = 'gain_item' then (r->>'item_id')::bigint end,
              (r->>'target')::int, ord)
      returning id into rid;
    end if;
    keep := keep || rid;
    -- 報酬（複数）: 消して入れ直す
    if jsonb_array_length(coalesce(r->'rewards', '[]'::jsonb)) = 0 then
      raise exception 'ミッション「%」の報酬を 1 つ以上決めてください', r->>'title';
    end if;
    delete from public."Event_Mission_Rewards" where mission_id = rid;
    insert into public."Event_Mission_Rewards" (mission_id, reward_kind, reward_id, reward_quantity, reward_level, sort_order)
    select rid, w->>'reward_kind',
           case when w->>'reward_kind' = 'perica' then null else (w->>'reward_id')::bigint end,
           (w->>'reward_quantity')::int, case when w->>'reward_kind' = 'monster' then (w->>'reward_level')::int end, n
      from jsonb_array_elements(r->'rewards') with ordinality as t(w, n);
  end loop;
  delete from public."Event_Missions" where event_id = eid and not (id = any (keep));
  -- 前提ミッション（prereq_index: 一覧で自分より上のミッションの番号。0 から）
  ord := 0;
  for r in select * from jsonb_array_elements(coalesce(p_missions, '[]'::jsonb)) loop
    ord := ord + 1;
    if nullif(r->>'prereq_index', '') is not null and ((r->>'prereq_index')::int < 0 or (r->>'prereq_index')::int >= ord - 1) then
      raise exception 'ミッション「%」の前提ミッションは、一覧でそれより上のミッションにしてください', r->>'title';
    end if;
    update public."Event_Missions" set prereq_mission_id = case when nullif(r->>'prereq_index', '') is null then null else keep[(r->>'prereq_index')::int + 1] end
     where id = keep[ord];
  end loop;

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
