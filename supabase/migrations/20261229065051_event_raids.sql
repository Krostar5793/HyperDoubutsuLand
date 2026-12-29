-- イベントのレイド（共有 HP）: ダメージチャレンジのエリアを使い、全員で与えたダメージの合計で巨大ボスの HP を削る
create table public."Event_Raids" (
  id bigint generated always as identity primary key,
  event_id bigint not null references public."Events"(id) on delete cascade,
  area_id bigint not null unique references public."Areas"(id) on delete cascade,
  name text not null check (trim(name) <> ''),
  hp bigint not null check (hp between 1 and 999999999999999),
  -- 開始（null ならイベントの開始と同時）
  starts_at timestamptz,
  damage_total bigint not null default 0,
  defeated_at timestamptz,
  sort_order int not null default 0
);
create index on public."Event_Raids" (event_id);
alter table public."Event_Raids" enable row level security;
create policy "開催中のイベントのレイドを読める" on public."Event_Raids"
  for select to anon, authenticated using (public.event_active(event_id) or public.is_admin());
grant select on public."Event_Raids" to anon, authenticated;
grant all on public."Event_Raids" to service_role;

-- ほうび: shared = 全員で HP を threshold % 削ったら、参加した人全員がもらえる / personal = 自分の合計ダメージが threshold 以上
create table public."Raid_Rewards" (
  id bigint generated always as identity primary key,
  raid_id bigint not null references public."Event_Raids"(id) on delete cascade,
  kind text not null check (kind in ('shared', 'personal')),
  threshold bigint not null check (threshold >= 1),
  reward_kind text not null check (reward_kind in ('item', 'equipment', 'monster', 'perica')),
  reward_id bigint,
  reward_quantity int not null default 1 check (reward_quantity between 1 and 999999),
  reward_level int check (reward_level is null or reward_level between 1 and 99),
  sort_order int not null default 0,
  check ((reward_kind = 'perica') = (reward_id is null)),
  check (kind <> 'shared' or threshold <= 100)
);
create index on public."Raid_Rewards" (raid_id);
alter table public."Raid_Rewards" enable row level security;
create policy "開催中のイベントのレイドのほうびを読める" on public."Raid_Rewards"
  for select to authenticated using (exists (select 1 from public."Event_Raids" r where r.id = raid_id and (public.event_active(r.event_id) or public.is_admin())));
grant select on public."Raid_Rewards" to authenticated;
grant all on public."Raid_Rewards" to service_role;

create table public."Raid_Contributions" (
  raid_id bigint not null references public."Event_Raids"(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  damage bigint not null default 0,
  runs int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (raid_id, owner_id)
);
create index on public."Raid_Contributions" (raid_id, damage desc, updated_at);
alter table public."Raid_Contributions" enable row level security;
create policy "自分のレイドの記録を読める" on public."Raid_Contributions" for select to authenticated using (owner_id = (select auth.uid()));
grant select on public."Raid_Contributions" to authenticated;
grant all on public."Raid_Contributions" to service_role;

create table public."Player_Raid_Claims" (
  owner_id uuid not null references auth.users(id) on delete cascade,
  reward_id bigint not null references public."Raid_Rewards"(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (owner_id, reward_id)
);
alter table public."Player_Raid_Claims" enable row level security;
create policy "自分の受け取りを読める" on public."Player_Raid_Claims" for select to authenticated using (owner_id = (select auth.uid()));
grant select on public."Player_Raid_Claims" to authenticated;
grant all on public."Player_Raid_Claims" to service_role;

-- ミッションの条件に「レイドでダメージを与える」を足す
alter table public."Event_Missions" drop constraint "Event_Missions_metric_check";
alter table public."Event_Missions" add constraint "Event_Missions_metric_check" check (metric in ('clear', 'win', 'gain_item', 'exchange', 'raid_damage'));

-- いま挑戦できるレイドか（始まっている・イベント中・まだ倒されていない）
create function public.raid_open(r public."Event_Raids")
returns boolean
language sql
stable
set search_path = ''
as $$ select public.event_active(r.event_id) and coalesce(r.starts_at, '-infinity') <= now() and r.defeated_at is null $$;

-- ダメージチャレンジの記録: レイドのエリアなら、与えたダメージをレイドにも足す（結果に raid を付ける）
create or replace function public.record_challenge_score(p_owner_id uuid, p_area_id bigint, p_damage bigint, p_party jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  prev bigint;
  best bigint;
  r bigint;
  raid public."Event_Raids";
  mine bigint;
  result jsonb;
begin
  select damage into prev from public."Challenge_Scores" where area_id = p_area_id and owner_id = p_owner_id for update;
  if prev is null then
    insert into public."Challenge_Scores" (area_id, owner_id, damage, party) values (p_area_id, p_owner_id, greatest(p_damage, 0), coalesce(p_party, '[]'::jsonb));
  elsif p_damage > prev then
    update public."Challenge_Scores" set damage = p_damage, party = coalesce(p_party, '[]'::jsonb), achieved_at = now()
     where area_id = p_area_id and owner_id = p_owner_id;
  end if;
  best := greatest(coalesce(prev, 0), p_damage);
  select count(*) + 1 into r from public."Challenge_Scores" where area_id = p_area_id and damage > best;
  result := jsonb_build_object('damage', p_damage, 'best', best, 'improved', prev is null or p_damage > prev, 'previous', prev, 'rank', r);

  select * into raid from public."Event_Raids" where area_id = p_area_id for update;
  if raid.id is not null and public.raid_open(raid) and p_damage > 0 then
    insert into public."Raid_Contributions" as c (raid_id, owner_id, damage, runs) values (raid.id, p_owner_id, p_damage, 1)
    on conflict (raid_id, owner_id) do update set damage = c.damage + excluded.damage, runs = c.runs + 1, updated_at = now()
    returning damage into mine;
    update public."Event_Raids" set damage_total = damage_total + p_damage,
           defeated_at = case when damage_total + p_damage >= hp then now() end
     where id = raid.id
    returning * into raid;
    perform public.bump_event_missions(p_owner_id, 'raid_damage', p_damage, p_area_id, null);
    select count(*) + 1 into r from public."Raid_Contributions" where raid_id = raid.id and damage > mine;
    result := result || jsonb_build_object('raid', jsonb_build_object(
      'id', raid.id, 'event_id', raid.event_id, 'name', raid.name, 'hp', raid.hp, 'total', raid.damage_total,
      'mine', mine, 'rank', r, 'defeated', raid.defeated_at is not null));
  end if;
  return result;
end;
$$;
revoke execute on function public.record_challenge_score(uuid, bigint, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.record_challenge_score(uuid, bigint, bigint, jsonb) to service_role;

-- レイドのランキング（合計ダメージ。上位 p_limit 人 + 自分）
create function public.raid_ranking(p_raid_id bigint, p_limit int default 10)
returns table (rank bigint, name text, damage bigint, runs int, is_me boolean)
language sql stable
security definer set search_path = ''
as $$
  with ranked as (
    select rank() over (order by c.damage desc) as rank,
           row_number() over (order by c.damage desc, c.updated_at, c.owner_id) as pos,
           p.display_name as name, c.damage, c.runs, c.owner_id = (select auth.uid()) as is_me
      from public."Raid_Contributions" c
      join public.profiles p on p.id = c.owner_id
      join public."Event_Raids" er on er.id = c.raid_id
     where c.raid_id = p_raid_id and (public.event_active(er.event_id) or public.is_admin())
  )
  select rank, name, damage, runs, is_me from ranked
   where pos <= least(greatest(coalesce(p_limit, 10), 1), 500) or is_me
   order by pos
$$;
revoke execute on function public.raid_ranking(bigint, int) from public, anon;
grant execute on function public.raid_ranking(bigint, int) to authenticated;

-- ほうびを受け取る（イベントの期間中）
create function public.claim_raid_reward(p_reward_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  w record;
  raid public."Event_Raids";
  mine bigint;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into w from public."Raid_Rewards" where id = p_reward_id;
  select * into raid from public."Event_Raids" where id = w.raid_id;
  if w.id is null or not public.event_active(raid.event_id) then
    raise exception 'このほうびは今は受け取れません（イベントの期間外です）';
  end if;
  select damage into mine from public."Raid_Contributions" where raid_id = raid.id and owner_id = uid;
  if coalesce(mine, 0) <= 0 then
    raise exception 'レイドに参加していません（一度挑戦してダメージを与えるともらえます）';
  end if;
  if w.kind = 'shared' and raid.damage_total * 100 < w.threshold * raid.hp then
    raise exception 'まだボスの HP を % %% 削っていません', w.threshold;
  end if;
  if w.kind = 'personal' and mine < w.threshold then
    raise exception 'あなたの合計ダメージがまだ % に届いていません', w.threshold;
  end if;
  insert into public."Player_Raid_Claims" (owner_id, reward_id) values (uid, w.id) on conflict do nothing;
  if not found then
    raise exception 'もう受け取っています';
  end if;
  perform public.grant_event_reward(uid, w.reward_kind, w.reward_id, w.reward_quantity, w.reward_level);
end;
$$;
revoke execute on function public.claim_raid_reward(bigint) from public, anon;
grant execute on function public.claim_raid_reward(bigint) to authenticated;

-- レイドの保存（管理者）。行の id を変えずに書き換えるので、保存し直してもダメージの記録は残る
create function public.save_event_raids(p_event_id bigint, p_raids jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  r jsonb;
  w jsonb;
  keep bigint[] := '{}';
  keep_w bigint[];
  rid bigint;
  wid bigint;
  ord int := 0;
  word int;
  aid bigint;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  for r in select * from jsonb_array_elements(coalesce(p_raids, '[]'::jsonb)) loop
    ord := ord + 1;
    aid := (r->>'area_id')::bigint;
    if not exists (select 1 from public."Areas" where id = aid and challenge_turns is not null) then
      raise exception 'レイド「%」のエリアは、ダメージチャレンジ（ターン数あり）のイベント探索にしてください', r->>'name';
    end if;
    rid := nullif(r->>'id', '')::bigint;
    if rid is not null and exists (select 1 from public."Event_Raids" where id = rid and event_id = p_event_id) then
      update public."Event_Raids" set area_id = aid, name = trim(r->>'name'), hp = (r->>'hp')::bigint,
             starts_at = nullif(r->>'starts_at', '')::timestamptz, sort_order = ord,
             defeated_at = case when damage_total >= (r->>'hp')::bigint then coalesce(defeated_at, now()) end
       where id = rid;
    else
      insert into public."Event_Raids" (event_id, area_id, name, hp, starts_at, sort_order)
      values (p_event_id, aid, trim(r->>'name'), (r->>'hp')::bigint, nullif(r->>'starts_at', '')::timestamptz, ord)
      returning id into rid;
    end if;
    keep := keep || rid;
    -- レイドのエリアはこのイベントの限定エリアにする
    update public."Areas" set event_id = p_event_id where id = aid;

    keep_w := '{}';
    word := 0;
    for w in select * from jsonb_array_elements(coalesce(r->'rewards', '[]'::jsonb)) loop
      word := word + 1;
      wid := nullif(w->>'id', '')::bigint;
      if wid is not null and exists (select 1 from public."Raid_Rewards" where id = wid and raid_id = rid) then
        update public."Raid_Rewards" set kind = w->>'kind', threshold = (w->>'threshold')::bigint,
               reward_kind = w->>'reward_kind', reward_id = case when w->>'reward_kind' = 'perica' then null else (w->>'reward_id')::bigint end,
               reward_quantity = (w->>'reward_quantity')::int, reward_level = case when w->>'reward_kind' = 'monster' then (w->>'reward_level')::int end,
               sort_order = word
         where id = wid;
      else
        insert into public."Raid_Rewards" (raid_id, kind, threshold, reward_kind, reward_id, reward_quantity, reward_level, sort_order)
        values (rid, w->>'kind', (w->>'threshold')::bigint, w->>'reward_kind',
                case when w->>'reward_kind' = 'perica' then null else (w->>'reward_id')::bigint end,
                (w->>'reward_quantity')::int, case when w->>'reward_kind' = 'monster' then (w->>'reward_level')::int end, word)
        returning id into wid;
      end if;
      keep_w := keep_w || wid;
    end loop;
    delete from public."Raid_Rewards" where raid_id = rid and not (id = any (keep_w));
  end loop;
  delete from public."Event_Raids" where event_id = p_event_id and not (id = any (keep));
end;
$$;
revoke execute on function public.save_event_raids(bigint, jsonb) from public, anon;
grant execute on function public.save_event_raids(bigint, jsonb) to authenticated;

-- レイドの記録を消す（管理者。やり直すとき）
create function public.reset_event_raid(p_raid_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  delete from public."Raid_Contributions" where raid_id = p_raid_id;
  delete from public."Player_Raid_Claims" where reward_id in (select id from public."Raid_Rewards" where raid_id = p_raid_id);
  update public."Event_Raids" set damage_total = 0, defeated_at = null where id = p_raid_id;
end;
$$;
revoke execute on function public.reset_event_raid(bigint) from public, anon;
grant execute on function public.reset_event_raid(bigint) to authenticated;

-- 探索の開始: レイドのエリアは、始まる前と倒されたあとは挑戦できない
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
  raid public."Event_Raids";
begin
  select weekdays, event_id into days, ev from public."Areas" where id = p_area_id;
  if ev is not null and not public.event_active(ev) then
    raise exception 'このエリアはイベントの期間外のため挑戦できません';
  end if;
  select * into raid from public."Event_Raids" where area_id = p_area_id;
  if raid.id is not null then
    if raid.defeated_at is not null then
      raise exception 'レイドボスはもう倒されました';
    end if;
    if raid.starts_at is not null and raid.starts_at > now() then
      raise exception 'このレイドは % に始まります', to_char(raid.starts_at at time zone 'Asia/Tokyo', 'FMMM/FMDD HH24:MI');
    end if;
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
