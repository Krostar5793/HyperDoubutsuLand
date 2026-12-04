-- =========================================================
-- オートの作戦とオートスイッチ（所持モンスターごと）
--   tactic         : 作戦（balanced / aggressive / careful / support / weaken / no_skills / no_mp。src/lib/game/battle.ts の TACTICS）
--   auto_off_skills: オートスイッチを切った特技（自動で行動するときに使わない）
--   自動の行動（戦闘のオート「作戦どおり」・複数回行動の 2 回目から・登録パーティとの対戦の相手）で使う
-- =========================================================
alter table public."Player_Monsters"
  add column tactic text not null default 'balanced'
    check (tactic in ('balanced', 'aggressive', 'careful', 'support', 'weaken', 'no_skills', 'no_mp')),
  add column auto_off_skills bigint[] not null default '{}';

-- 自分のモンスターの作戦・オートスイッチを変える
create function public.set_monster_auto(p_monster_id uuid, p_tactic text, p_auto_off_skills bigint[])
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  update public."Player_Monsters"
     set tactic = p_tactic, auto_off_skills = coalesce(p_auto_off_skills, '{}')
   where id = p_monster_id and owner_id = auth.uid();
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.set_monster_auto(uuid, text, bigint[]) from public, anon;
grant execute on function public.set_monster_auto(uuid, text, bigint[]) to authenticated;
