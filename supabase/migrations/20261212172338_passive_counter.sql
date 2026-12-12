-- =========================================================
-- カウンター（パッシブ特技・装備 'counter'）
--   skill_type_id のタイプの攻撃（null ならすべての攻撃。「戦う」も含む）を受けたあと、攻撃してきた相手に「戦う」で反撃する
--   威力は mode で選ぶ: fixed（value）/ mirror（相手の攻撃の威力）/ range（min_count〜max_count からランダム）
--   計算は src/lib/game/battle.ts（runCounters / counterPower）
-- =========================================================

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken', 'endure', 'status_damage', 'attack_status', 'counter_status', 'action_speed', 'counter'
));
alter table public."Skill_Passives" drop constraint "Skill_Passives_mode_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_mode_check" check (mode in ('percent', 'fixed', 'mirror', 'range'));
alter table public."Skill_Passives" drop constraint "Skill_Passives_params";
alter table public."Skill_Passives" add constraint "Skill_Passives_params" check (
  case effect_type
    when 'stat' then stat is not null and value is not null
    when 'element_resist' then element_id is not null and level is not null
    when 'status_resist' then status_effect_id is not null and level is not null and level <> 'absorb'
    when 'status_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'element_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'type_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'type_resist' then skill_type_id is not null and level in ('weak', 'normal', 'resist', 'adapt', 'immune', 'absorb', 'reflect')
    when 'multi_action' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'multi_hit' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'endure' then status_effect_id is not null
    when 'status_damage' then status_effect_id is not null and value is not null
    when 'attack_status' then status_effect_id is not null and value between 0 and 100
    when 'counter_status' then status_effect_id is not null and value between 0 and 100
    when 'counter' then case mode
      when 'fixed' then value between 1 and 1000
      when 'mirror' then true
      when 'range' then min_count between 1 and 1000 and max_count between min_count and 1000
      else false
    end
    else value is not null
  end
);

alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken', 'endure', 'status_damage', 'attack_status', 'counter_status', 'action_speed', 'counter'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_mode_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_mode_check" check (mode in ('percent', 'fixed', 'mirror', 'range'));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_params";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_params" check (
  case effect_type
    when 'stat' then stat is not null and value is not null
    when 'element_resist' then element_id is not null and level is not null
    when 'status_resist' then status_effect_id is not null and level is not null and level <> 'absorb'
    when 'status_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'element_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'type_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'type_resist' then skill_type_id is not null and level in ('weak', 'normal', 'resist', 'adapt', 'immune', 'absorb', 'reflect')
    when 'multi_action' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'multi_hit' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'endure' then status_effect_id is not null
    when 'status_damage' then status_effect_id is not null and value is not null
    when 'attack_status' then status_effect_id is not null and value between 0 and 100
    when 'counter_status' then status_effect_id is not null and value between 0 and 100
    when 'counter' then case mode
      when 'fixed' then value between 1 and 1000
      when 'mirror' then true
      when 'range' then min_count between 1 and 1000 and max_count between min_count and 1000
      else false
    end
    else value is not null
  end
);

