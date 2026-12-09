-- ローカル開発用のサンプルデータ（npx supabase db reset で自動的に投入される。クラウドには入らない）

insert into public."Elements" (id, name) values (1, '火'), (2, '水'), (3, '草')
  on conflict do nothing;
select setval(pg_get_serial_sequence('public."Elements"', 'id'), 100);
insert into public."Element_Matchups" (attack_element_id, defense_element_id, level) values
  (1, 3, 'weak'), (2, 1, 'weak'), (3, 2, 'weak'),
  (1, 2, 'resist'), (2, 3, 'resist'), (3, 1, 'resist')
  on conflict do nothing;

-- hp〜spd は Lv50 の値（目標値）
insert into public."Monster_Species" (id, name, rank, description, size, hp, mp, atk, def, int, spd, element_id) values
  (1, 'ぷにスライム', 'E', 'どこにでもいる、ぷにぷにのスライム。', 1, 520, 89, 303, 303, 297, 316, 2),
  (2, 'ひのこウサギ', 'D', '耳の先に小さな火をともすウサギ。', 1, 562, 150, 329, 303, 322, 358, 1),
  (3, 'はっぱリス', 'C', 'しっぽの葉っぱで風をおこす。', 1, 606, 216, 322, 329, 343, 373, 3),
  (4, 'いわガメ', 'B', '甲羅が岩でできた、のんびり屋のカメ。', 2, 803, 113, 358, 439, 303, 297, 3),
  (5, 'ほのおグマ', 'S', '草原の主。燃えるたてがみを持つ。', 3, 1083, 362, 475, 422, 366, 343, 1)
  on conflict do nothing;
select setval(pg_get_serial_sequence('public."Monster_Species"', 'id'), 100);

insert into public."Items" (id, name, description, effect_type, effect_value, usable_in_battle, usable_in_field) values
  (1, 'なかまの鈴', '戦闘中、指定したモンスター1体が仲間になる確率を2倍にする。', 'recruit_boost', 2, true, false),
  (2, '控え拡張チケット', '控えの上限を10増やす。', 'box_expand', 10, false, true),
  (3, 'やくそう', 'どこにでも生えている草。', 'none', null, false, false)
  on conflict do nothing;
-- 回復・ステータスアップ・状態異常の解除・経験値アップのサンプル
insert into public."Items" (id, name, description, effect_type, effect_value, effect_mode, effect_target, effect_stat, effect_stages, effect_turns, usable_in_battle, usable_in_field, usable_in_explore) values
  (4, 'きずぐすり', '味方 1 体の HP を 30 回復する。', 'heal_hp', 30, 'fixed', 'one', null, null, null, true, false, true),
  (5, 'まんぷくランチ', '味方全員の HP を最大 HP の 50% 回復する。', 'heal_hp', 50, 'percent', 'all', null, null, null, true, false, true),
  (6, 'まほうのしずく', '味方 1 体の MP を 20 回復する。', 'heal_mp', 20, 'fixed', 'one', null, null, null, true, false, true),
  (7, 'ちからのこな', '戦闘中、味方 1 体の攻撃を 2 段階上げる（3 ターン）。', 'stat_up', null, 'fixed', 'one', 'atk', 2, 3, true, false, false),
  (8, 'すっきりハーブ', '戦闘中、味方 1 体のステータスダウンを治す。', 'cure', null, 'fixed', 'one', null, null, null, true, false, false),
  (9, 'けいけんのおまもり', 'この探索の間、戦闘で得る経験値が 1.5 倍になる。', 'exp_boost', 1.5, 'fixed', 'one', null, null, null, false, false, true)
  on conflict do nothing;
select setval(pg_get_serial_sequence('public."Items"', 'id'), greatest(100, (select max(id) from public."Items")));

insert into public."Areas" (id, name, description, clear_amount, min_enemies, max_enemies, sort_order) values
  (1, 'はじまりの草原', '見晴らしのいい草原。弱いモンスターが多い。', 300, 1, 2, 1)
  on conflict do nothing;
select setval(pg_get_serial_sequence('public."Areas"', 'id'), 100);

insert into public."Area_Squares" (area_id, position, monster_rate, item_rate, chest_rate, choice_rate) values
  (1, 1, 40, 30, 0, 0),
  (1, 2, 50, 20, 10, 0),
  (1, 3, 40, 20, 10, 10),
  (1, 4, 60, 10, 20, 0),
  (1, 5, 30, 0, 50, 0)
  on conflict do nothing;

insert into public."Area_Encounters" (area_id, species_id, weight, min_level, max_level) values
  (1, 1, 5, 1, 1),
  (1, 2, 3, 1, 1),
  (1, 3, 2, 1, 1),
  (1, 4, 1, 1, 1);

insert into public."Area_Loot" (area_id, source, item_id, currency_code, weight, min_quantity, max_quantity) values
  (1, 'field', 3, null, 5, 1, 3),
  (1, 'field', null, 'perica', 3, 10, 50),
  (1, 'chest', 1, null, 2, 1, 1),
  (1, 'chest', 2, null, 1, 1, 1),
  (1, 'chest', null, 'perica', 3, 100, 200);

insert into public."Area_Bosses" (area_id, slot, species_id, level) values (1, 1, 4, 3)
  on conflict do nothing;

-- 状態異常（ステータスダウン）
insert into public."Status_Effects" (id, name, description, effect_type, stat, stages) values
  (1, '攻撃ダウン', '攻撃が1段階下がる', 'stat_down', 'atk', 1),
  (2, '防御ダウン', '防御が1段階下がる', 'stat_down', 'def', 1),
  (3, '賢さダウン', '賢さが1段階下がる', 'stat_down', 'int', 1),
  (4, '素早さダウン', '素早さが1段階下がる', 'stat_down', 'spd', 1)
  on conflict do nothing;
select setval(pg_get_serial_sequence('public."Status_Effects"', 'id'), greatest(100, (select max(id) from public."Status_Effects")));

-- 特技
insert into public."Skills" (id, name, description, category, attack_stat, defense_stat, power, mp_cost, target, accuracy, element_id) values
  (1, 'たいあたり', '体ごとぶつかる。', 'attack', 'atk', 'def', 120, 0, 'enemy', 95, null),
  (2, 'ひのこ', '小さな炎で攻撃する。火属性。', 'attack', 'int', 'int', 150, 4, 'enemy', 100, 1),
  (3, 'みずでっぽう', '水を勢いよく吹きかける。水属性。', 'attack', 'int', 'int', 150, 4, 'enemy', 100, 2),
  (4, 'はっぱカッター', '鋭い葉で敵全体を切りつける。草属性。', 'attack', 'int', 'int', 90, 6, 'all_enemies', 95, 3),
  (5, 'こうらアタック', '固い甲羅でぶつかる。防御の高さで威力が上がる。', 'attack', 'def', 'def', 110, 3, 'enemy', 100, null),
  (6, 'にらみつける', '敵全体の攻撃と防御を下げる。', 'support', 'atk', 'def', 0, 2, 'all_enemies', 100, null),
  (7, 'いやしのしずく', '味方1体のHPを回復する。', 'heal', 'int', 'def', 150, 5, 'ally', 100, null),
  (8, 'ほのおのたてがみ', '燃えるたてがみで敵全体を焼く。火属性。', 'attack', 'atk', 'def', 110, 8, 'all_enemies', 100, 1)
  on conflict do nothing;
-- パッシブ特技のサンプル（持っているだけで効く）
insert into public."Skills" (id, name, description, category) values
  (9, 'かたいこうら', '防御が 20% 上がり、草属性に強くなる。', 'passive'),
  (10, 'ひのこ名人', '火属性の特技の威力が 30% 上がり、消費 MP が 1 減る。', 'passive'),
  (11, 'まねきねこ', 'パーティが探索で得るペリーカが 50% 増える。', 'passive')
  on conflict do nothing;
insert into public."Skill_Passives" (skill_id, sort_order, effect_type, stat, mode, value, element_id, level, target_element_id) values
  (9, 0, 'stat', 'def', 'percent', 20, null, null, null),
  (9, 1, 'element_resist', null, 'percent', null, 3, 'resist', null),
  (10, 0, 'skill_power', null, 'percent', 30, null, null, 1),
  (10, 1, 'skill_mp', null, 'fixed', 1, null, null, 1),
  (11, 0, 'perica_rate', null, 'percent', 50, null, null, null);
select setval(pg_get_serial_sequence('public."Skills"', 'id'), 100);

insert into public."Skill_Effects" (skill_id, status_effect_id, chance) values
  (6, 1, 100), (6, 2, 100),
  (4, 4, 30)
  on conflict do nothing;

insert into public."Species_Skills" (species_id, slot, skill_id) values
  (1, 1, 1), (1, 2, 3),
  (2, 1, 1), (2, 2, 2), (2, 3, 6), (2, 4, 10),
  (3, 1, 1), (3, 2, 4), (3, 3, 7),
  (4, 1, 5), (4, 2, 6), (4, 3, 9),
  (5, 1, 1), (5, 2, 8), (5, 3, 6)
  on conflict do nothing;

-- チュートリアル用のエリア（ボスなし。3 マス目で必ず戦闘）
insert into public."Areas" (id, name, description, clear_amount, min_enemies, max_enemies, is_tutorial, sort_order) values
  (2, 'はじめての草むら', 'チュートリアル用のエリア。', 100, 1, 1, true, 0)
  on conflict do nothing;
insert into public."Area_Squares" (area_id, position, monster_rate, item_rate, chest_rate, choice_rate) values
  (2, 1, 0, 100, 0, 0),
  (2, 2, 0, 0, 100, 0),
  (2, 3, 100, 0, 0, 0)
  on conflict do nothing;
insert into public."Area_Encounters" (area_id, species_id, weight, min_level, max_level) values (2, 1, 1, 1, 1);
insert into public."Area_Loot" (area_id, source, item_id, currency_code, weight, min_quantity, max_quantity) values
  (2, 'field', 3, null, 1, 1, 1),
  (2, 'chest', 1, null, 1, 2, 2);

-- 最初のモンスターの候補
insert into public."Starter_Options" (species_id, level, message, sort_order) values
  (2, 3, '元気いっぱいの火属性。素早く動いて攻撃するのが得意。', 1),
  (3, 3, '風を操る草属性。仲間の回復もできる。', 2),
  (4, 3, 'とても打たれ強い。のんびり屋だが頼れる守りの要。', 3)
  on conflict do nothing;

-- 装備のサンプル（ローカルだけ）
insert into public."Equipments" (id, name, description, growth_per_level, sell_price) values
  (1, '木の剣', '手になじむ木の剣。', 10, 30),
  (2, '革のよろい', 'じょうぶな革のよろい。', 10, 40),
  (3, 'まもりのお守り', '状態異常から身を守るお守り。', 0, 50)
  on conflict do nothing;
select setval(pg_get_serial_sequence('public."Equipments"', 'id'), (select max(id) from public."Equipments"));
insert into public."Equipment_Effects" (equipment_id, sort_order, effect_type, stat, mode, value, status_effect_id) values
  (1, 0, 'stat', 'atk', 'fixed', 10, null),
  (2, 0, 'stat', 'def', 'percent', 20, null),
  (2, 1, 'stat', 'spd', 'percent', -5, null),
  (3, 0, 'status_resist_step', null, 'percent', 1, null);

-- ショップのサンプル（ローカルだけ）
update public."Items" set sell_price = 5 where id in (3, 4);
insert into public."Shop_Items" (item_id, equipment_id, price, sort_order) values
  (3, null, 20, 0),
  (null, 1, 100, 1),
  (null, 2, 150, 2);

-- 鍛冶工房のサンプル（ローカルだけ）: 木の剣はやくそう 2 個 + 50 P で作れて、強化はやくそう 1 個 × 強化値 + 20 P × 強化値
update public."Equipments" set craft_cost = 50, upgrade_cost = 20 where id = 1;
update public."Equipments" set upgrade_cost = 30 where id = 2;
insert into public."Equipment_Materials" (equipment_id, purpose, item_id, quantity) values
  (1, 'craft', 3, 2),
  (1, 'upgrade', 3, 1),
  (2, 'upgrade', 4, 1);

-- 特技のタイプのサンプル（ローカルだけ）
insert into public."Skill_Types" (id, name, sort_order) values (1, '打撃', 1), (2, '魔法', 2), (3, '踊り', 3) on conflict do nothing;
select setval(pg_get_serial_sequence('public."Skill_Types"', 'id'), (select max(id) from public."Skill_Types"));
update public."Skills" set skill_type_id = 1 where name = 'たいあたり';
update public."Skills" set skill_type_id = 2 where name in ('ひのこ', 'みずでっぽう');
insert into public."Species_Type_Resistances" (species_id, skill_type_id, level) values (4, 1, 'resist'), (1, 2, 'weak');
