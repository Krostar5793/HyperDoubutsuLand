-- =========================================================
-- ○○ブレイク（パッシブ特技・装備・料理の効果 'element_break' / 'status_break' / 'type_break'）
--   持っているモンスターが、自分の特技・攻撃で相手に判定するとき、相手の耐性を value 段階（1〜6）低くして判定する
--   対象: element_id / status_effect_id / skill_type_id（空ならその種類すべて）
--   計算は src/lib/game/battle.ts（breakOf）
-- =========================================================
alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" CHECK ((effect_type = ANY (ARRAY['stat'::text, 'element_resist'::text, 'element_resist_step'::text, 'status_resist'::text, 'status_resist_step'::text, 'type_resist'::text, 'type_resist_step'::text, 'skill_mp'::text, 'skill_power'::text, 'skill_chance'::text, 'exp_rate'::text, 'perica_rate'::text, 'multi_action'::text, 'multi_hit'::text, 'evasion'::text, 'crit_rate'::text, 'accuracy'::text, 'damage_taken'::text, 'endure'::text, 'status_damage'::text, 'attack_status'::text, 'counter_status'::text, 'action_speed'::text, 'counter'::text, 'element_break'::text, 'status_break'::text, 'type_break'::text])));
alter table public."Skill_Passives" drop constraint "Skill_Passives_params";
alter table public."Skill_Passives" add constraint "Skill_Passives_params" CHECK (
CASE effect_type
    WHEN 'stat'::text THEN ((stat IS NOT NULL) AND (value IS NOT NULL))
    WHEN 'element_resist'::text THEN ((element_id IS NOT NULL) AND (level IS NOT NULL))
    WHEN 'status_resist'::text THEN ((status_effect_id IS NOT NULL) AND (level IS NOT NULL) AND (level <> 'absorb'::text))
    WHEN 'status_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'element_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'type_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'type_resist'::text THEN ((skill_type_id IS NOT NULL) AND (level = ANY (ARRAY['weak'::text, 'normal'::text, 'resist'::text, 'adapt'::text, 'immune'::text, 'absorb'::text, 'reflect'::text])))
    WHEN 'element_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'status_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'type_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'multi_action'::text THEN (((min_count >= 1) AND (min_count <= 10)) AND ((max_count >= min_count) AND (max_count <= 10)) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'multi_hit'::text THEN (((min_count >= 1) AND (min_count <= 10)) AND ((max_count >= min_count) AND (max_count <= 10)) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'endure'::text THEN (status_effect_id IS NOT NULL)
    WHEN 'status_damage'::text THEN ((status_effect_id IS NOT NULL) AND (value IS NOT NULL))
    WHEN 'attack_status'::text THEN ((status_effect_id IS NOT NULL) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'counter_status'::text THEN ((status_effect_id IS NOT NULL) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'counter'::text THEN
    CASE mode
        WHEN 'fixed'::text THEN ((value >= (1)::numeric) AND (value <= (1000)::numeric))
        WHEN 'mirror'::text THEN true
        WHEN 'range'::text THEN (((min_count >= 1) AND (min_count <= 1000)) AND ((max_count >= min_count) AND (max_count <= 1000)))
        ELSE false
    END
    ELSE (value IS NOT NULL)
END);
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" CHECK ((effect_type = ANY (ARRAY['stat'::text, 'element_resist'::text, 'element_resist_step'::text, 'status_resist'::text, 'status_resist_step'::text, 'type_resist'::text, 'type_resist_step'::text, 'skill_mp'::text, 'skill_power'::text, 'skill_chance'::text, 'exp_rate'::text, 'perica_rate'::text, 'multi_action'::text, 'multi_hit'::text, 'evasion'::text, 'crit_rate'::text, 'accuracy'::text, 'damage_taken'::text, 'endure'::text, 'status_damage'::text, 'attack_status'::text, 'counter_status'::text, 'action_speed'::text, 'counter'::text, 'element_break'::text, 'status_break'::text, 'type_break'::text])));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_params";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_params" CHECK (
CASE effect_type
    WHEN 'stat'::text THEN ((stat IS NOT NULL) AND (value IS NOT NULL))
    WHEN 'element_resist'::text THEN ((element_id IS NOT NULL) AND (level IS NOT NULL))
    WHEN 'status_resist'::text THEN ((status_effect_id IS NOT NULL) AND (level IS NOT NULL) AND (level <> 'absorb'::text))
    WHEN 'status_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'element_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'type_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'type_resist'::text THEN ((skill_type_id IS NOT NULL) AND (level = ANY (ARRAY['weak'::text, 'normal'::text, 'resist'::text, 'adapt'::text, 'immune'::text, 'absorb'::text, 'reflect'::text])))
    WHEN 'element_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'status_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'type_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'multi_action'::text THEN (((min_count >= 1) AND (min_count <= 10)) AND ((max_count >= min_count) AND (max_count <= 10)) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'multi_hit'::text THEN (((min_count >= 1) AND (min_count <= 10)) AND ((max_count >= min_count) AND (max_count <= 10)) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'endure'::text THEN (status_effect_id IS NOT NULL)
    WHEN 'status_damage'::text THEN ((status_effect_id IS NOT NULL) AND (value IS NOT NULL))
    WHEN 'attack_status'::text THEN ((status_effect_id IS NOT NULL) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'counter_status'::text THEN ((status_effect_id IS NOT NULL) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'counter'::text THEN
    CASE mode
        WHEN 'fixed'::text THEN ((value >= (1)::numeric) AND (value <= (1000)::numeric))
        WHEN 'mirror'::text THEN true
        WHEN 'range'::text THEN (((min_count >= 1) AND (min_count <= 1000)) AND ((max_count >= min_count) AND (max_count <= 1000)))
        ELSE false
    END
    ELSE (value IS NOT NULL)
END);
alter table public."Dish_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Dish_Effects" add constraint "Equipment_Effects_effect_type_check" CHECK ((effect_type = ANY (ARRAY['stat'::text, 'element_resist'::text, 'element_resist_step'::text, 'status_resist'::text, 'status_resist_step'::text, 'type_resist'::text, 'type_resist_step'::text, 'skill_mp'::text, 'skill_power'::text, 'skill_chance'::text, 'exp_rate'::text, 'perica_rate'::text, 'multi_action'::text, 'multi_hit'::text, 'evasion'::text, 'crit_rate'::text, 'accuracy'::text, 'damage_taken'::text, 'endure'::text, 'status_damage'::text, 'attack_status'::text, 'counter_status'::text, 'action_speed'::text, 'counter'::text, 'element_break'::text, 'status_break'::text, 'type_break'::text])));
alter table public."Dish_Effects" drop constraint "Equipment_Effects_params";
alter table public."Dish_Effects" add constraint "Equipment_Effects_params" CHECK (
CASE effect_type
    WHEN 'stat'::text THEN ((stat IS NOT NULL) AND (value IS NOT NULL))
    WHEN 'element_resist'::text THEN ((element_id IS NOT NULL) AND (level IS NOT NULL))
    WHEN 'status_resist'::text THEN ((status_effect_id IS NOT NULL) AND (level IS NOT NULL) AND (level <> 'absorb'::text))
    WHEN 'status_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'element_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'type_resist_step'::text THEN ((value IS NOT NULL) AND (value <> (0)::numeric) AND (value = trunc(value)))
    WHEN 'type_resist'::text THEN ((skill_type_id IS NOT NULL) AND (level = ANY (ARRAY['weak'::text, 'normal'::text, 'resist'::text, 'adapt'::text, 'immune'::text, 'absorb'::text, 'reflect'::text])))
    WHEN 'element_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'status_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'type_break'::text THEN ((value >= (1)::numeric) AND (value <= (6)::numeric) AND (value = trunc(value)))
    WHEN 'multi_action'::text THEN (((min_count >= 1) AND (min_count <= 10)) AND ((max_count >= min_count) AND (max_count <= 10)) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'multi_hit'::text THEN (((min_count >= 1) AND (min_count <= 10)) AND ((max_count >= min_count) AND (max_count <= 10)) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'endure'::text THEN (status_effect_id IS NOT NULL)
    WHEN 'status_damage'::text THEN ((status_effect_id IS NOT NULL) AND (value IS NOT NULL))
    WHEN 'attack_status'::text THEN ((status_effect_id IS NOT NULL) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'counter_status'::text THEN ((status_effect_id IS NOT NULL) AND ((value >= (0)::numeric) AND (value <= (100)::numeric)))
    WHEN 'counter'::text THEN
    CASE mode
        WHEN 'fixed'::text THEN ((value >= (1)::numeric) AND (value <= (1000)::numeric))
        WHEN 'mirror'::text THEN true
        WHEN 'range'::text THEN (((min_count >= 1) AND (min_count <= 1000)) AND ((max_count >= min_count) AND (max_count <= 1000)))
        ELSE false
    END
    ELSE (value IS NOT NULL)
END);
