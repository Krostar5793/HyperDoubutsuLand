-- =========================================================
-- ステータスの上下（状態異常・ステータスアップ）のアイコン
--   key: <ステータス>_<down|up>（atk_down, atk_up, def_down, ... の 8 種類）
--   image_path: Storage の Images バケットのパス（icons/...）。null なら画面で仮のアイコンを出す
-- =========================================================
create table public."Status_Icons" (
  key text primary key check (key in (
    'atk_down', 'def_down', 'int_down', 'spd_down',
    'atk_up', 'def_up', 'int_up', 'spd_up'
  )),
  image_path text check (image_path is null or image_path like 'icons/%'),
  updated_at timestamptz not null default now()
);

insert into public."Status_Icons" (key)
values ('atk_down'), ('def_down'), ('int_down'), ('spd_down'), ('atk_up'), ('def_up'), ('int_up'), ('spd_up');

alter table public."Status_Icons" enable row level security;
create policy "ログインユーザーはステータスのアイコンを読める"
  on public."Status_Icons" for select to authenticated using (true);
grant select on public."Status_Icons" to authenticated;
grant all on public."Status_Icons" to service_role;

-- アイコンを設定する（管理者のみ）。p_path が null なら仮のアイコンに戻す
create function public.set_status_icon(p_key text, p_path text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if p_path is not null and p_path not like 'icons/%' then
    raise exception '画像のパスが不正です';
  end if;
  update public."Status_Icons" set image_path = p_path, updated_at = now() where key = p_key;
  if not found then
    raise exception 'アイコンの種類が不正です: %', p_key;
  end if;
end;
$$;

revoke execute on function public.set_status_icon(text, text) from public, anon;
grant execute on function public.set_status_icon(text, text) to authenticated;
