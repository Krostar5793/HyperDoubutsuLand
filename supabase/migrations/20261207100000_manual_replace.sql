-- =========================================================
-- 自動入れ替えなし（編成画面で切り替える）
--   profiles.manual_replace = true: 戦闘でバトルメンバーが倒れても、場に誰かいるうちはスタンバイを出さない
--   （全員倒れたら出す。手動の交代はできる）。探索の戦闘と闘技場の対戦（自分の側）に効く
-- =========================================================

alter table public.profiles add column manual_replace boolean not null default false;

create function public.set_manual_replace(p_manual boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  update public.profiles set manual_replace = coalesce(p_manual, false) where id = auth.uid();
end;
$$;
revoke execute on function public.set_manual_replace(boolean) from public, anon;
grant execute on function public.set_manual_replace(boolean) to authenticated;
