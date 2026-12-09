-- =========================================================
-- 図鑑のステータス（Monster_Species の hp〜spd）を「Lv50 の値（目標値）」に変える。
--   これまでは Lv1 の値（初期値）で、Lv50 の値は成長の式から決まっていた。
--   今の値を、これまでの式で出した Lv50 の値に置き換える（育ちきったモンスターの強さはほぼ変わらない）。
--   新しい伸び方（Lv1 の値・途中の伸び）は src/lib/game/growth.ts の statsAt
-- =========================================================

create function pg_temp.old_lv50(p_stat text, p_base bigint)
returns bigint
language sql
immutable
as $$
  select case
    when p_base is null then null
    else p_base + greatest(49, floor((
      case p_stat when 'hp' then 8 when 'mp' then 0 else 5.6 end
      + case when p_base > 0 then
          (case p_stat when 'hp' then 20 when 'mp' then 15 else 13 end)
          * power(p_base::numeric / (case p_stat when 'hp' then 20 when 'mp' then 15 else 13 end), 1.3)
        else 0 end
        * (case p_stat when 'hp' then 0.23 when 'mp' then 0.184 else 0.1 end)
    ) * 49))::bigint
  end
$$;

update public."Monster_Species" set
  hp = pg_temp.old_lv50('hp', hp),
  mp = pg_temp.old_lv50('mp', mp),
  atk = pg_temp.old_lv50('atk', atk),
  def = pg_temp.old_lv50('def', def),
  int = pg_temp.old_lv50('int', int),
  spd = pg_temp.old_lv50('spd', spd);
