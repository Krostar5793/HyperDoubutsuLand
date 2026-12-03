-- 合成のランクアップに必要なレベル合計を緩める
--   E→D 30、D→C 35、C→B 40、B→A 50、A→S 60、S→SS 70（以前は 50〜100）
update public."Ranks" set fusion_rankup_level_sum = case code
  when 'E' then 30
  when 'D' then 35
  when 'C' then 40
  when 'B' then 50
  when 'A' then 60
  when 'S' then 70
  else fusion_rankup_level_sum
end;
