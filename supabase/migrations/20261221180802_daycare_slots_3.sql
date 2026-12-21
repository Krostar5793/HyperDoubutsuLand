-- 預り所の枠を 3 つにする（はじめの値と、いまの設定）。管理画面の「マイハウスの設定」でも変えられる
alter table public."House_Settings" alter column daycare_slots set default 3;
update public."House_Settings" set daycare_slots = 3 where id = 1 and daycare_slots < 3;
