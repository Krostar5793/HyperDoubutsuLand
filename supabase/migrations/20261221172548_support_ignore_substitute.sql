-- 「身代わりを無視する」（Skills.ignore_substitute）を、補助の特技にも付けられるようにする
-- （相手に使う補助の特技も身代わりが受けるため。計算は src/lib/game/battle.ts の coverOf）
-- save_skill の、その 1 行だけを置き換える
do $$
declare
  d text;
  old text := $x$coalesce(p_skill->>'category', 'attack') = 'attack' and coalesce((p_skill->>'ignore_substitute')::boolean, false)$x$;
begin
  select pg_get_functiondef('public.save_skill(bigint,jsonb,jsonb,jsonb,jsonb)'::regprocedure) into d;
  if position(old in d) = 0 then
    raise exception 'save_skill の ignore_substitute の行が見つかりません';
  end if;
  d := replace(d, old, $x$coalesce(p_skill->>'category', 'attack') in ('attack', 'support') and coalesce((p_skill->>'ignore_substitute')::boolean, false)$x$);
  d := replace(d, '-- 攻撃の特技だけ', '-- 攻撃・補助の特技だけ');
  execute d;
end;
$$;
