-- =========================================================
-- パッシブ特技: 状態異常への耐性の段階変化（status_resist_step）
--   value = 段階（整数。マイナスで下がる）。status_effect_id が空ならすべての状態異常
--   上限は無効。無効を超えたぶんは数えておき、下がる段階を打ち消す（計算は src/lib/game/passives.ts）
-- =========================================================

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'status_resist', 'status_resist_step', 'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate'
));

alter table public."Skill_Passives" drop constraint "Skill_Passives_params";
alter table public."Skill_Passives" add constraint "Skill_Passives_params" check (
  case effect_type
    when 'stat' then stat is not null and value is not null
    when 'element_resist' then element_id is not null and level is not null
    when 'status_resist' then status_effect_id is not null and level is not null and level <> 'absorb'
    when 'status_resist_step' then value is not null and value <> 0 and value = trunc(value)
    else value is not null
  end
);
