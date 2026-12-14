-- オートスイッチを 3 段階に: 使わない（auto_off_skills）・使う（どちらにもない）・よく使う（auto_favor_skills）
--   よく使う特技は、自動で行動するときの見込みを 2 倍にして選びやすくする（src/lib/game/battle.ts の AUTO_FAVOR_RATE）
alter table public."Player_Monsters"
  add column auto_favor_skills bigint[] not null default '{}';

drop function public.set_monster_auto(uuid, text, bigint[]);
create function public.set_monster_auto(p_monster_id uuid, p_tactic text, p_auto_off_skills bigint[], p_auto_favor_skills bigint[] default '{}')
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  update public."Player_Monsters"
     set tactic = p_tactic,
         auto_off_skills = coalesce(p_auto_off_skills, '{}'),
         -- 使わない特技は、よく使うに入れない
         auto_favor_skills = coalesce((select array_agg(x) from unnest(p_auto_favor_skills) x where not x = any(coalesce(p_auto_off_skills, '{}'))), '{}')
   where id = p_monster_id and owner_id = auth.uid();
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.set_monster_auto(uuid, text, bigint[], bigint[]) from public, anon;
grant execute on function public.set_monster_auto(uuid, text, bigint[], bigint[]) to authenticated;
