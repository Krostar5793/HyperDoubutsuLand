-- 釣りの画像（ウキ・沈んだウキ・水面の背景・アタリの「！」）。Status_Icons に置き、画像がなければ仮の絵を出す
alter table public."Status_Icons" drop constraint "Status_Icons_key_check";
alter table public."Status_Icons" add constraint "Status_Icons_key_check" check (key in (
  'atk_down', 'def_down', 'int_down', 'spd_down',
  'atk_up', 'def_up', 'int_up', 'spd_up',
  'chest_closed', 'chest_open', 'special_chest_closed', 'special_chest_open',
  'fishing_bobber', 'fishing_bobber_bite', 'fishing_water', 'fishing_mark'
));
insert into public."Status_Icons" (key) values ('fishing_bobber'), ('fishing_bobber_bite'), ('fishing_water'), ('fishing_mark') on conflict do nothing;
