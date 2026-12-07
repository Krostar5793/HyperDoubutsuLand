-- =========================================================
-- 特技のタイプへの耐性に「吸収」「反射」を足す
--   タイプが吸収・反射なら、属性・状態異常の耐性より優先する（等倍で吸収・反射する。属性の倍率はかけない）
--   状態異常（追加効果）には、タイプが反射なら反射、吸収なら無効として扱う。計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Species_Type_Resistances" drop constraint "Species_Type_Resistances_level_check";
alter table public."Species_Type_Resistances" add constraint "Species_Type_Resistances_level_check"
  check (level in ('weak', 'normal', 'resist', 'adapt', 'immune', 'absorb', 'reflect'));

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
    else value is not null
  end
);
