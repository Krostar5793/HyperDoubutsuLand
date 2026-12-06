-- =========================================================
-- パッシブ特技・装備: 命中率（accuracy）
--   value: 命中率に足すポイント（マイナスで下がる）。対象は 会心率 と同じ（特技 1 つ・属性・種類・「戦う」・すべて）
--   命中率 = 特技の命中率 + 命中率のポイント − 相手の回避率（0〜100%）。計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy'
));
