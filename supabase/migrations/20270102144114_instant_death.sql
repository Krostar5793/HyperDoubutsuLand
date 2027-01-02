-- 状態異常「即死」（instant_death）: 付与率と耐性で判定して、かかった時点で HP が 0 になって倒れる。
-- 状態としては残らない（蘇生しても引き継がない）。ターン数・値は使わない
alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in ('stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep', 'charm', 'doom', 'endure', 'substitute', 'damage_taken', 'resist_up', 'type_seal', 'auto_revive', 'instant_death', 'barrier'));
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
    when 'resist_up' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 4 and value = trunc(value)
    when 'type_seal' then turns_min between 1 and 99 and turns_max between turns_min and 99 and skill_type_id is not null
    when 'instant_death' then true
    when 'auto_revive' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 100 and chance between 0 and 100
    when 'barrier' then coalesce(turns_min between 1 and 99 and turns_max between turns_min and 99 and case barrier_kind
      when 'type_seal' then skill_type_id is not null
      when 'damage_cap' then value between 1 and 999999 and value = trunc(value)
      when 'crit' then value between -100 and 100 and value <> 0
      when 'accuracy' then value between -100 and 100 and value <> 0
      when 'reverse_heal' then true
      when 'reverse_speed' then true
      else false
    end, false)
  end
);
