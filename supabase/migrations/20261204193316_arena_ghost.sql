-- =========================================================
-- 闘技場: 登録パーティと対戦するモード
--   Arena_Entries: 自分の対戦用パーティを一覧に公開するか（公開した人のパーティだけ、ほかの人が挑戦できる）
--   Arena_Matches.mode = 'ghost': 登録パーティとの対戦。相手のモンスターはサーバーの AI（autoCommand）が動かす。
--     相手（opponent_id）は対戦に参加しない（guest_id は空。相手からは見えない）。制限時間なし
--   一覧と挑戦は Edge Function（src/lib/game/arena-server.ts）
-- =========================================================

create table public."Arena_Entries" (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  listed boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public."Arena_Entries" enable row level security;
create policy "自分の公開設定を読める"
  on public."Arena_Entries" for select to authenticated using (owner_id = auth.uid());
grant select on public."Arena_Entries" to authenticated;
grant all on public."Arena_Entries" to service_role;

-- 自分の対戦用パーティを一覧に公開する / やめる
create function public.set_arena_listed(p_listed boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  insert into public."Arena_Entries" (owner_id, listed, updated_at) values (auth.uid(), p_listed, now())
  on conflict (owner_id) do update set listed = excluded.listed, updated_at = now();
end;
$$;
revoke execute on function public.set_arena_listed(boolean) from public, anon;
grant execute on function public.set_arena_listed(boolean) to authenticated;

alter table public."Arena_Matches"
  add column mode text not null default 'live' check (mode in ('live', 'ghost')),
  add column opponent_id uuid references auth.users (id) on delete set null,
  alter column code drop not null;
