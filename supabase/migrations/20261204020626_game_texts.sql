-- =========================================================
-- UI エディタの「テキスト」で変えた文章（探索の記録・宝箱など）
--   key: 文章の種類（画面のコードの TEXTS と同じ名前。例: log.chest）
--   value: 変えた文章。{名前} は画面で値に置き換わる。行がなければ初期の文章を使う
-- =========================================================
create table public."Game_Texts" (
  key text primary key check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$' and length(key) <= 100),
  value text not null check (length(value) <= 1000),
  updated_at timestamptz not null default now()
);

alter table public."Game_Texts" enable row level security;
create policy "ログインユーザーは文章を読める"
  on public."Game_Texts" for select to authenticated using (true);
grant select on public."Game_Texts" to authenticated;
grant all on public."Game_Texts" to service_role;

-- 文章をまとめて保存する（管理者のみ）。p_texts: { key: 文章 }。文章が null か空なら初期の文章に戻す
create function public.save_game_texts(p_texts jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  r record;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  for r in select * from jsonb_each_text(coalesce(p_texts, '{}'::jsonb)) loop
    if r.value is null or r.value = '' then
      delete from public."Game_Texts" where key = r.key;
    else
      insert into public."Game_Texts" (key, value) values (r.key, r.value)
      on conflict (key) do update set value = excluded.value, updated_at = now();
    end if;
  end loop;
end;
$$;

revoke execute on function public.save_game_texts(jsonb) from public, anon;
grant execute on function public.save_game_texts(jsonb) to authenticated;
