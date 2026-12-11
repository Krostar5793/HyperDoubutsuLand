-- レベル帯ごとの倍率をやめて、全体のダメージの倍率（damage_rate）1 つにする。
-- 式で出すダメージと回復の特技の回復量にかける（区間（stat_curve）の特技・アイテムは除く）。初期値 0.5（半分）
alter table public."Battle_Settings"
  drop constraint if exists "Battle_Settings_check",
  drop column level_damage_start,
  drop column level_damage_end,
  drop column level_damage_rate,
  add column damage_rate numeric not null default 0.5 check (damage_rate > 0 and damage_rate <= 10);

-- 耐性の倍率とダメージの倍率を保存する（管理者のみ）
--   p_levels: { code: 倍率 }、p_settings: { damage_rate }
create or replace function public.save_battle_settings(p_levels jsonb, p_settings jsonb)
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
    update public."Battle_Settings" set damage_rate = (p_settings->>'damage_rate')::numeric where id = 1;
  end if;
end;
$$;
