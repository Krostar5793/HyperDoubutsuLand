-- =========================================================
-- 戦闘の設定（1 行だけ）: レベルが上がったときのダメージの倍率
--   使い手のレベルが level_damage_start 以下なら 1 倍、level_damage_end 以上なら level_damage_rate 倍、
--   そのあいだはまっすぐ変わる。式で出すダメージ（区間（stat_curve）の特技は除く）にかける
-- 耐性ごとの倍率（Resistance_Levels.multiplier）とまとめて、管理画面「戦闘」で編集する
-- =========================================================
create table public."Battle_Settings" (
  id int primary key default 1 check (id = 1),
  level_damage_start int not null default 30 check (level_damage_start between 1 and 999),
  level_damage_end int not null default 50 check (level_damage_end between 1 and 999),
  level_damage_rate numeric not null default 0.5 check (level_damage_rate > 0 and level_damage_rate <= 10),
  check (level_damage_end >= level_damage_start)
);
insert into public."Battle_Settings" (id) values (1);
alter table public."Battle_Settings" enable row level security;
create policy "だれでも読める" on public."Battle_Settings" for select to anon, authenticated using (true);
grant select on public."Battle_Settings" to anon, authenticated;
grant all on public."Battle_Settings" to service_role;

-- 耐性の倍率とダメージの設定を保存する（管理者のみ）
--   p_levels: { code: 倍率 }、p_settings: { level_damage_start, level_damage_end, level_damage_rate }
create function public.save_battle_settings(p_levels jsonb, p_settings jsonb)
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
  for r in select key, value from jsonb_each(coalesce(p_levels, '{}'::jsonb)) loop
    if (r.value #>> '{}')::numeric < 0 then
      raise exception '倍率は 0 以上にしてください';
    end if;
    update public."Resistance_Levels" set multiplier = (r.value #>> '{}')::numeric where code = r.key;
  end loop;
  if p_settings is not null then
    update public."Battle_Settings" set
      level_damage_start = (p_settings->>'level_damage_start')::int,
      level_damage_end = (p_settings->>'level_damage_end')::int,
      level_damage_rate = (p_settings->>'level_damage_rate')::numeric
    where id = 1;
  end if;
end;
$$;
revoke execute on function public.save_battle_settings(jsonb, jsonb) from public, anon;
grant execute on function public.save_battle_settings(jsonb, jsonb) to authenticated;
