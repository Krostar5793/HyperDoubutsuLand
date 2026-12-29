-- イベントの予告: announce_at から開始までは、イベント（バナー・名前・期間・説明）だけ見える。
-- 交換・ミッション・限定エリア・レイドは今までどおり開始から（event_active は starts_at のまま）
alter table public."Events" add column announce_at timestamptz;
alter table public."Events" add constraint "Events_announce_check" check (announce_at is null or announce_at < starts_at);
drop policy "開催中のイベントは誰でも読める" on public."Events";
-- anon は is_admin() を呼べないので、ログインしていない人とログインしている人で分ける（攻略トップはログインなしでも見られる）
create policy "予告中・開催中のイベントは誰でも読める" on public."Events"
  for select to anon using (coalesce(announce_at, starts_at) <= now() and now() < ends_at);
create policy "イベントを読める（管理者はすべて）" on public."Events"
  for select to authenticated using ((coalesce(announce_at, starts_at) <= now() and now() < ends_at) or public.is_admin());
drop policy "開催中のイベントのレイドを読める" on public."Event_Raids";
create policy "開催中のイベントのレイドを読める" on public."Event_Raids"
  for select to authenticated using (public.event_active(event_id) or public.is_admin());
revoke select on public."Event_Raids" from anon;

-- 保存: 予告の開始も保存する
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
