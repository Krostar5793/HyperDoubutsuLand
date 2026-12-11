-- =========================================================
-- パッシブ特技・装備: 状態異常の相手へのダメージ（status_damage）
--   status_effect_id の状態異常にかかっている相手への攻撃のダメージ +value %（足し合わせ。特技の status_bonus とは掛け算）。
--   対象（特技 1 つ・属性・タイプ・種類・「戦う」）は会心率と同じ。計算は src/lib/game/passives.ts（statusDamageRate）
-- =========================================================

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken', 'endure', 'status_damage'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken', 'endure', 'status_damage'
));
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
    else value is not null
  end
);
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
    else value is not null
  end
);
