-- =========================================================
-- パッシブ特技・装備: 属性・特技のタイプへの耐性も「段階」で変えられるようにする
--   element_resist_step: 属性への耐性を value 段階動かす（element_id が空ならすべての属性）
--   type_resist_step   : 特技のタイプへの耐性を value 段階動かす（skill_type_id が空ならすべてのタイプ）
--   計算は status_resist_step と同じ（指定を反映してから段階を足す。上限は無効、超えたぶんは下がる段階を打ち消す）
--   計算は src/lib/game/passives.ts
-- =========================================================

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate'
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
    when 'type_resist' then skill_type_id is not null and level in ('weak', 'normal', 'resist', 'adapt', 'immune')
    when 'multi_action' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'multi_hit' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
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
    when 'type_resist' then skill_type_id is not null and level in ('weak', 'normal', 'resist', 'adapt', 'immune')
    when 'multi_action' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'multi_hit' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    else value is not null
  end
);
