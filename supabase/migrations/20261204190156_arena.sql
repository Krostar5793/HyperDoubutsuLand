-- =========================================================
-- 闘技場: ユーザー同士の対戦
--   Arena_Party   : 対戦用のパーティ（探索の編成とは別。枠 1〜4 がバトル、5〜8 がスタンバイ。サイズの合計はそれぞれ 4 まで）
--   Arena_Matches : リアルタイム対戦（対戦コードで部屋を作り、相手が参加すると始まる）。
--                   戦闘の状態はホストを味方（ally）、ゲストを敵（enemy）として持つ。対戦の 2 人だけが読める
--   Arena_Commands: そのターンに選んだコマンド（相手に見えないよう、プレイヤーからは読めない。サーバーだけが使う）
--   ・レベルは 50 固定（LP・合成のボーナス・サイズ・パッシブ特技はそのまま反映）。アイテムは使えない。「逃げる」は「降参」
--   ・作成・参加・コマンド・降参・時間切れは Edge Function（src/lib/game/arena-server.ts）
-- =========================================================

create table public."Arena_Party" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  slot int not null check (slot between 1 and 8),
  monster_id uuid not null unique references public."Player_Monsters" (id) on delete cascade,
  primary key (owner_id, slot)
);

alter table public."Arena_Party" enable row level security;
create policy "自分の対戦用パーティを読める"
  on public."Arena_Party" for select to authenticated using (owner_id = auth.uid());
grant select on public."Arena_Party" to authenticated;
grant all on public."Arena_Party" to service_role;

-- 対戦用パーティのサイズの合計（バトル・スタンバイそれぞれ）が上限を超えていないか
create function public.arena_party_size_ok(p_owner_id uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select coalesce(bool_and(t.total <= public.party_size_limit()), true)
    from (
      select sum(coalesce(s.size, 1)) as total
        from public."Arena_Party" a
        join public."Player_Monsters" m on m.id = a.monster_id
        join public."Monster_Species" s on s.id = m.species_id
       where a.owner_id = p_owner_id
       group by a.slot <= 4
    ) t;
$$;

-- 対戦用パーティの枠に入れる（p_slot が null なら外す）。移動先にいたモンスターとは入れ替わる
create function public.set_arena_slot(p_monster_id uuid, p_slot int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  from_slot int;
  occupant uuid;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_slot is not null and p_slot not between 1 and 8 then
    raise exception '枠番号が不正です: %', p_slot;
  end if;
  if not exists (select 1 from public."Player_Monsters" m where m.id = p_monster_id and m.owner_id = uid and not m.in_storage) then
    raise exception 'モンスターが見つかりません（預り所のモンスターは登録できません）';
  end if;

  select a.slot into from_slot from public."Arena_Party" a where a.monster_id = p_monster_id;
  if from_slot is not distinct from p_slot then
    return;
  end if;
  if p_slot is not null then
    select a.monster_id into occupant from public."Arena_Party" a where a.owner_id = uid and a.slot = p_slot;
  end if;

  delete from public."Arena_Party" where owner_id = uid and monster_id in (p_monster_id, occupant);
  if p_slot is not null then
    insert into public."Arena_Party" (owner_id, slot, monster_id) values (uid, p_slot, p_monster_id);
  end if;
  if occupant is not null and from_slot is not null then
    insert into public."Arena_Party" (owner_id, slot, monster_id) values (uid, from_slot, occupant);
  end if;

  if not public.arena_party_size_ok(uid) then
    raise exception 'サイズの合計が % を超えます', public.party_size_limit();
  end if;
end;
$$;

revoke execute on function public.set_arena_slot(uuid, int) from public, anon;
grant execute on function public.set_arena_slot(uuid, int) to authenticated;
revoke execute on function public.arena_party_size_ok(uuid) from public, anon, authenticated;
grant execute on function public.arena_party_size_ok(uuid) to service_role;

-- 種族のサイズを変えたとき、対戦用パーティのはみ出したモンスターも外す
create or replace function public.set_species_size(p_species_id bigint, p_size int)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  r record;
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if p_size is null or p_size < 1 or p_size > public.party_size_limit() then
    raise exception 'サイズは 1〜% にしてください', public.party_size_limit();
  end if;
  update public."Monster_Species" set size = p_size where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
  -- 対戦用パーティ: 枠の番号が大きい方から外す
  for r in select a.owner_id, a.slot from public."Arena_Party" a order by a.slot desc loop
    if not public.arena_party_size_ok(r.owner_id) then
      delete from public."Arena_Party" where owner_id = r.owner_id and slot = r.slot;
    end if;
  end loop;
  return public.fix_party_sizes();
end;
$$;

create table public."Arena_Matches" (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  host_id uuid not null references auth.users (id) on delete cascade,
  guest_id uuid references auth.users (id) on delete cascade,
  host_name text not null,
  guest_name text,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished', 'cancelled')),
  state jsonb,
  turn int not null default 0,
  host_ready boolean not null default false,
  guest_ready boolean not null default false,
  -- 続けて時間切れになった回数（ARENA.maxTimeouts で負け）
  host_timeouts int not null default 0,
  guest_timeouts int not null default 0,
  turn_deadline timestamptz,
  winner_id uuid,
  end_reason text check (end_reason in ('ko', 'surrender', 'timeout')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 受付中・対戦中の部屋のコードは重ならない
create unique index "Arena_Matches_open_code" on public."Arena_Matches" (code) where status in ('waiting', 'active');
create index "Arena_Matches_host_idx" on public."Arena_Matches" (host_id, status);
create index "Arena_Matches_guest_idx" on public."Arena_Matches" (guest_id, status);

alter table public."Arena_Matches" enable row level security;
create policy "対戦の 2 人は対戦を読める"
  on public."Arena_Matches" for select to authenticated using (auth.uid() in (host_id, guest_id));
grant select on public."Arena_Matches" to authenticated;
grant all on public."Arena_Matches" to service_role;

create table public."Arena_Commands" (
  match_id uuid not null references public."Arena_Matches" (id) on delete cascade,
  side text not null check (side in ('host', 'guest')),
  turn int not null,
  commands jsonb not null default '[]'::jsonb,
  primary key (match_id, side)
);
alter table public."Arena_Commands" enable row level security;
grant all on public."Arena_Commands" to service_role;
