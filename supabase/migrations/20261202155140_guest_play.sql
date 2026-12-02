-- =========================================================
-- ゲストプレイ（Supabase の匿名サインイン）
--   ・ゲストはメールアドレスを持たないので、表示名は「ゲスト」＋ ID の先頭 4 文字にする
--   ・ゲストは管理者になれない（is_admin が true でも管理者として扱わない）
-- =========================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'ゲスト' || upper(substr(new.id::text, 1, 4)))
  );
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
     and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;
