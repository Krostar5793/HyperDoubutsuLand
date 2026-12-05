-- =========================================================
-- 状態異常の種類を増やす
--   stat_down  : ステータスダウン（stat を stages 段階。戦闘が終わるまで）
--   confusion  : 混乱。特技を使えず、味方も含めたランダムな相手を「戦う」で攻撃する。毎ターンの終わりに chance % で治る
--   poison     : 毒。turns_min〜turns_max ターンの間、自分の行動のあとに最大 HP の value % のダメージ
--   seal       : 封印。turns_min〜turns_max ターンの間、特技が使えない
--   paralysis  : 麻痺。turns_min〜turns_max ターンの間、行動できない
--   resist_down: 耐性低下。turns_min〜turns_max ターンの間、状態異常・属性・タイプへの耐性が value 段階下がる（重ねると足し算。4 段階まで）
--   sleep      : 眠り。turns_min〜turns_max ターンの間、行動できない。ダメージを受けると chance % で目が覚める
--   もう一度かけられたら、残りターンを長い方にする。計算は src/lib/game/battle.ts
--   Skill_Buffs.status_ids: デバフ解除で治す状態異常（ステータスダウン以外）
-- =========================================================

alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in (
  'stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep'
));
alter table public."Status_Effects"
  add column turns_min int,
  add column turns_max int,
  add column value numeric,
  add column chance numeric,
  add constraint "Status_Effects_params" check (
    case effect_type
      when 'stat_down' then stat is not null
      when 'confusion' then chance between 0 and 100
      when 'poison' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value > 0 and value <= 100
      when 'seal' then turns_min between 1 and 99 and turns_max between turns_min and 99
      when 'paralysis' then turns_min between 1 and 99 and turns_max between turns_min and 99
      when 'resist_down' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 4 and value = trunc(value)
      when 'sleep' then turns_min between 1 and 99 and turns_max between turns_min and 99 and chance between 0 and 100
    end
  );

-- 状態異常を保存する（新しい種類の設定も）
create or replace function public.save_status_effect(p_id bigint, p_effect jsonb, p_resistances jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := p_id;
  kind text := coalesce(p_effect->>'effect_type', 'stat_down');
begin
  if not public.is_admin() then
    raise exception '管理者だけが状態異常を編集できます';
  end if;
  if coalesce(trim(p_effect->>'name'), '') = '' then
    raise exception '名前を入れてください';
  end if;

  if eid is null then
    insert into public."Status_Effects" (name, effect_type, stat, stages, turns_min, turns_max, value, chance)
    values (trim(p_effect->>'name'), kind, p_effect->>'stat', coalesce((p_effect->>'stages')::int, 1),
            (p_effect->>'turns_min')::int, (p_effect->>'turns_max')::int, (p_effect->>'value')::numeric, (p_effect->>'chance')::numeric)
    returning id into eid;
  end if;

  update public."Status_Effects" set
    name = trim(p_effect->>'name'),
    description = nullif(p_effect->>'description', ''),
    effect_type = kind,
    stat = case when kind = 'stat_down' then p_effect->>'stat' else null end,
    stages = coalesce((p_effect->>'stages')::int, 1),
    turns_min = (p_effect->>'turns_min')::int,
    turns_max = (p_effect->>'turns_max')::int,
    value = (p_effect->>'value')::numeric,
    chance = (p_effect->>'chance')::numeric
  where id = eid;
  if not found then
    raise exception '状態異常が見つかりません';
  end if;

  delete from public."Species_Status_Resistances" where status_effect_id = eid;
  insert into public."Species_Status_Resistances" (species_id, status_effect_id, level)
  select r.species_id, eid, r.level
    from jsonb_to_recordset(coalesce(p_resistances, '[]'::jsonb)) as r(species_id bigint, level text)
   where r.level is not null and r.level <> 'normal';

  return eid;
end;
$$;

-- デバフ解除で治す状態異常
alter table public."Skill_Buffs" add column status_ids bigint[];
alter table public."Skill_Buffs" drop constraint "Skill_Buffs_params";
alter table public."Skill_Buffs" add constraint "Skill_Buffs_params" check (
  case kind
    when 'stat_up' then stat is not null and percent > 0
      and turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'cure' then (coalesce(cardinality(stats), 0) > 0 or coalesce(cardinality(status_ids), 0) > 0)
      and (stats is null or stats <@ array['atk', 'def', 'int', 'spd']::text[])
  end
);

create or replace function public.save_skill(
  p_skill_id bigint, p_skill jsonb, p_effects jsonb, p_passives jsonb default null, p_buffs jsonb default null
)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  sid bigint := p_skill_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけが特技を編集できます';
  end if;

  if sid is null then
    insert into public."Skills" (name) values (coalesce(nullif(p_skill->>'name', ''), '新しい特技'))
    returning id into sid;
  end if;

  update public."Skills" set
    name = coalesce(nullif(p_skill->>'name', ''), name),
    description = nullif(p_skill->>'description', ''),
    category = coalesce(p_skill->>'category', 'attack'),
    attack_stat = coalesce(p_skill->>'attack_stat', 'atk'),
    defense_stat = coalesce(p_skill->>'defense_stat', 'def'),
    power = coalesce((p_skill->>'power')::numeric, 100),
    mp_cost = coalesce((p_skill->>'mp_cost')::int, 0),
    target = coalesce(p_skill->>'target', 'enemy'),
    accuracy = coalesce((p_skill->>'accuracy')::numeric, 100),
    element_id = (p_skill->>'element_id')::bigint,
    slot_cost = coalesce((p_skill->>'slot_cost')::int, 1),
    hits_min = coalesce((p_skill->>'hits_min')::int, 1),
    hits_max = coalesce((p_skill->>'hits_max')::int, coalesce((p_skill->>'hits_min')::int, 1)),
    hits_chance = coalesce((p_skill->>'hits_chance')::numeric, 0),
    hits_only = coalesce((p_skill->>'hits_only')::boolean, false),
    crit_rate = (p_skill->>'crit_rate')::numeric,
    skill_type_id = (p_skill->>'skill_type_id')::bigint
  where id = sid;
  if not found then
    raise exception '特技が見つかりません';
  end if;

  delete from public."Skill_Effects" where skill_id = sid;
  insert into public."Skill_Effects" (skill_id, status_effect_id, chance)
  select sid, e.status_effect_id, coalesce(e.chance, 100)
    from jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as e(status_effect_id bigint, chance numeric);

  -- パッシブ特技の効果（p_passives が null なら変えない）
  if p_passives is not null then
    delete from public."Skill_Passives" where skill_id = sid;
    insert into public."Skill_Passives" (
      skill_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
      target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, ord);
  end if;
  -- ステータスアップ・デバフ解除（p_buffs が null なら変えない）
  if p_buffs is not null then
    delete from public."Skill_Buffs" where skill_id = sid;
    insert into public."Skill_Buffs" (skill_id, sort_order, kind, stat, stats, status_ids, percent, turns_min, turns_max, chance)
    select sid, (b.ord - 1)::int, b.kind, b.stat, b.stats, b.status_ids, b.percent, b.turns_min, b.turns_max, coalesce(b.chance, 100)
      from rows from (jsonb_to_recordset(p_buffs) as (
        kind text, stat text, stats text[], status_ids bigint[], percent numeric, turns_min int, turns_max int, chance numeric
      )) with ordinality as b(kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, ord);
  end if;
  -- パッシブ特技は追加効果（状態異常の付与・ステータスアップなど）を持たない
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
    delete from public."Skill_Buffs" where skill_id = sid;
  end if;

  return sid;
end;
$$;


revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;


-- 新しい状態異常のサンプル（同じ名前があれば足さない。管理画面「状態異常」で変えられる）
-- id は今ある一番大きい id（100 未満なら 100）の続きにする（手元の初期データの id 1〜4 と重ならないように）
insert into public."Status_Effects" (id, name, description, effect_type, stages, turns_min, turns_max, value, chance)
overriding system value
select (select greatest(coalesce(max(id), 0), 100) from public."Status_Effects") + row_number() over (order by v.ord),
  v.name, v.description, v.effect_type, 1, v.turns_min, v.turns_max, v.value, v.chance
from (values
  (1, '混乱', '特技を使えず、味方も含めたランダムな相手を攻撃する。ターンの終わりに 30% で治る', 'confusion', null::int, null::int, null::numeric, 30::numeric),
  (2, '毒', '2〜4 ターンの間、自分の行動のあとに最大 HP の 10% のダメージ', 'poison', 2, 4, 10, null),
  (3, '封印', '2〜3 ターンの間、特技が使えない', 'seal', 2, 3, null, null),
  (4, '麻痺', '1〜2 ターンの間、行動できない', 'paralysis', 1, 2, null, null),
  (5, '耐性低下', '3 ターンの間、状態異常・属性・タイプへの耐性が 1 段階下がる', 'resist_down', 3, 3, 1, null),
  (6, '眠り', '2〜4 ターンの間、行動できない。ダメージを受けると 50% で目が覚める', 'sleep', 2, 4, null, 50)
) as v(ord, name, description, effect_type, turns_min, turns_max, value, chance)
where not exists (select 1 from public."Status_Effects" e where e.name = v.name);
select setval(pg_get_serial_sequence('public."Status_Effects"', 'id'), (select max(id) from public."Status_Effects"));
