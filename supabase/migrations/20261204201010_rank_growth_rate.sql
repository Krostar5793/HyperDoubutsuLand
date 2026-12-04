-- =========================================================
-- ランクの成長倍率（大器晩成）: Lv50 までに伸びる量にかける。低いランクほど大きい
--   初期値の差はそのままで、Lv50 ではランクの差が縮まる（計算は src/lib/game/growth.ts の statsAt）
--   B を 1 倍とし、そこから 1 ランクごとに E 側は +0.1、上は −0.05
-- =========================================================
alter table public."Ranks" add column growth_rate numeric not null default 1 check (growth_rate > 0);

update public."Ranks" set growth_rate = case code
  when 'SS' then 0.85
  when 'S' then 0.9
  when 'A' then 0.95
  when 'B' then 1.0
  when 'C' then 1.1
  when 'D' then 1.2
  when 'E' then 1.3
  else 1
end;
