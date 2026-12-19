-- =========================================================
-- 攻略サイト（/wiki）
--   Wiki_Pages: 攻略記事。公開中の記事は誰でも（ログインしていなくても）読める
--   profiles.is_wiki_editor: 攻略記事を書ける・直せるプレイヤー（管理者が「攻略の編集者」で設定。本人は変えられない）
--   編集者は Images バケットの wiki/ フォルダに画像を上げられる
-- =========================================================

alter table public.profiles add column is_wiki_editor boolean not null default false;

-- 攻略の編集者か（管理者も編集できる。ゲストは不可）
create function public.is_wiki_editor()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select coalesce((select p.is_wiki_editor or p.is_admin from public.profiles p where p.id = auth.uid()), false)
     and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;
revoke execute on function public.is_wiki_editor() from public;
grant execute on function public.is_wiki_editor() to anon, authenticated;

create table public."Wiki_Pages" (
  id bigint generated always as identity primary key,
  title text not null check (char_length(trim(title)) between 1 and 100),
  category text not null default '' check (char_length(category) <= 50),
  body text not null default '' check (char_length(body) <= 100000),
  sort_order int not null default 0,
  published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public."Wiki_Pages" (category, sort_order);

-- 書いた人・直した人と日時は、DB の側で入れる（画面から送られた値は使わない）
create function public.wiki_pages_stamp()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_by_name := (select display_name from public.profiles where id = auth.uid());
  new.updated_at := now();
  return new;
end;
$$;
create trigger wiki_pages_stamp before insert or update on public."Wiki_Pages"
  for each row execute function public.wiki_pages_stamp();

alter table public."Wiki_Pages" enable row level security;
create policy "攻略記事は誰でも読める" on public."Wiki_Pages"
  for select to anon, authenticated using (published or public.is_wiki_editor());
create policy "編集者は攻略記事を書ける" on public."Wiki_Pages"
  for insert to authenticated with check (public.is_wiki_editor());
create policy "編集者は攻略記事を直せる" on public."Wiki_Pages"
  for update to authenticated using (public.is_wiki_editor()) with check (public.is_wiki_editor());
create policy "編集者は攻略記事を消せる" on public."Wiki_Pages"
  for delete to authenticated using (public.is_wiki_editor());
grant select on public."Wiki_Pages" to anon;
grant select, insert, update, delete on public."Wiki_Pages" to authenticated;

create policy "攻略の編集者は wiki に画像を追加できる" on storage.objects
  for insert to authenticated with check (bucket_id = 'Images' and name like 'wiki/%' and public.is_wiki_editor());

-- 管理者: プレイヤーを探す（名前・メールアドレス。空なら編集者と新しいプレイヤーから）
create function public.admin_list_players(p_query text default '')
returns table (id uuid, display_name text, email text, created_at timestamptz, is_wiki_editor boolean)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  return query
  select p.id, p.display_name, u.email::text, p.created_at, p.is_wiki_editor
    from public.profiles p
    join auth.users u on u.id = p.id
   where not coalesce(u.is_anonymous, false)
     and (coalesce(trim(p_query), '') = ''
          or p.display_name ilike '%' || trim(p_query) || '%'
          or u.email ilike '%' || trim(p_query) || '%')
   order by p.is_wiki_editor desc, p.created_at desc
   limit 50;
end;
$$;
revoke execute on function public.admin_list_players(text) from public, anon;
grant execute on function public.admin_list_players(text) to authenticated;

create function public.admin_set_wiki_editor(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  update public.profiles set is_wiki_editor = coalesce(p_on, false) where id = p_user;
  if not found then
    raise exception 'プレイヤーが見つかりません';
  end if;
end;
$$;
revoke execute on function public.admin_set_wiki_editor(uuid, boolean) from public, anon;
grant execute on function public.admin_set_wiki_editor(uuid, boolean) to authenticated;
