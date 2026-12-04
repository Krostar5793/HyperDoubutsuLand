-- パッシブ特技の対象に「戦う」（通常攻撃）を選べるようにする（威力の変化・複数回ヒット）
alter table public."Skill_Passives" drop constraint "Skill_Passives_target_category_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_target_category_check"
  check (target_category in ('attack', 'heal', 'support', 'fight'));
