-- 結界の種類に「命中率アップ」（accuracy: 場の全員の命中率 +value %。− で下がる）を足す
alter table public."Status_Effects" drop constraint "Status_Effects_barrier_kind_check";
alter table public."Status_Effects" add constraint "Status_Effects_barrier_kind_check"
  check (barrier_kind is null or barrier_kind in ('type_seal', 'damage_cap', 'crit', 'accuracy', 'reverse_heal', 'reverse_speed'));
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
