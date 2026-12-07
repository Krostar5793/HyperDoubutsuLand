-- =========================================================
-- 状態異常: 魅了（charm）
--   turns_min〜turns_max ターンの間、コマンドを選べず、自分か味方（場にいるもの）を「戦う」で攻撃する。
--   自分の番で数える。計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in (
  'stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep', 'charm'
));
alter table public."Status_Effects" drop constraint "Status_Effects_params";
alter table public."Status_Effects" add constraint "Status_Effects_params" check (
  case effect_type
    when 'stat_down' then stat is not null
    when 'confusion' then chance between 0 and 100
    when 'poison' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value > 0 and value <= 100
    when 'seal' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'paralysis' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'resist_down' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 4 and value = trunc(value)
    when 'sleep' then turns_min between 1 and 99 and turns_max between turns_min and 99 and chance between 0 and 100
    when 'charm' then turns_min between 1 and 99 and turns_max between turns_min and 99
  end
);

-- サンプル「魅了」（同じ名前がなければ。id は 100 以上の続き）
insert into public."Status_Effects" (id, name, description, effect_type, stages, turns_min, turns_max)
overriding system value
select (select greatest(coalesce(max(id), 0), 100) from public."Status_Effects") + 1,
       '魅了', '1〜2 ターンの間、自分か味方を攻撃してしまう', 'charm', 1, 1, 2
 where not exists (select 1 from public."Status_Effects" where name = '魅了');
select setval(pg_get_serial_sequence('public."Status_Effects"', 'id'), (select max(id) from public."Status_Effects"));
