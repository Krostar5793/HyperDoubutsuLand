-- 特技の素早さの補正の上限を 1000 → 100000 %（1001 倍）に上げる
alter table public."Skills" drop constraint "Skills_speed_mod_check";
alter table public."Skills" add constraint "Skills_speed_mod_check" check (speed_mod is null or speed_mod between -100 and 100000);
