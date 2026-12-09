-- 全ランクの成長倍率（Ranks.growth_rate）を一律 1 にする（ランクによる Lv50 までの伸びの差をなくす）
update public."Ranks" set growth_rate = 1;
