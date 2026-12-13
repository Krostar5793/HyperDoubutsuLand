-- =========================================================
-- 状態異常「被ダメージ増減」
--   Status_Effects.effect_type = 'damage_taken': かかっている間、受ける攻撃のダメージが value % 変わる
--     （+30 で 1.3 倍、−30 で 0.7 倍。−100〜1000）。turns_min〜turns_max ターン（ターンの終わりに数える）。
--     違う状態異常どうしは掛け算。パッシブ特技・装備の「被ダメージ減少」とも掛け算
--   特技の追加効果・自分への効果、パッシブ特技・装備の「攻撃で状態異常」「攻撃されたら状態異常」でかけられる
--   計算は src/lib/game/battle.ts（damageTakenOf）
-- =========================================================

alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in (
  'stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep', 'charm', 'doom', 'endure', 'substitute', 'damage_taken'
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
    when 'doom' then value between 1 and 99 and value = trunc(value)
    when 'endure' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'substitute' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'damage_taken' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between -100 and 1000 and value <> 0
  end
);
