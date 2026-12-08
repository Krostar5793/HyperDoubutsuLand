-- =========================================================
-- パッシブ特技・装備: 被ダメージ減少（damage_taken）
--   value: 受ける攻撃のダメージを減らす %（マイナスで増える）。いくつも重なると掛け算。
--   威力の変化と同じく、防御を引いたあとのダメージの最後にかける。計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken'
));
