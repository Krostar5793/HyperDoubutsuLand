-- 探索の敵の数（通常の戦闘・ボス）を最大 4 体にする（サイズの合計 4 までは explore.ts で確かめる）
alter table public."Areas" drop constraint "Areas_min_enemies_check";
alter table public."Areas" drop constraint "Areas_max_enemies_check";
alter table public."Areas" add constraint "Areas_min_enemies_check" check (min_enemies between 1 and 4);
alter table public."Areas" add constraint "Areas_max_enemies_check" check (max_enemies between 1 and 4);
alter table public."Area_Bosses" drop constraint "Area_Bosses_slot_check";
alter table public."Area_Bosses" add constraint "Area_Bosses_slot_check" check (slot between 1 and 4);
