-- =========================================================
-- 死に至るダメージを受けても生き残る効果（食いしばり）と、死亡カウント
--   状態異常の種類
--     doom  : 死亡カウント。value がカウント。自分の番が終わるたびに 1 減り、0 になると倒れる。
--             カウント中は、死に至るダメージを受けても HP 1 で耐える
--     endure: 生き残る状態（turns_min〜turns_max ターン。ターンの終わりに数える）。
--             死に至るダメージを受けると HP 1 で耐え、この状態は消えて、
--             trigger_status_ids の状態異常（死亡カウントなど）と trigger_buffs（ステータスアップ・デバフ解除）が自分にかかる
--   パッシブ特技・装備の endure: status_effect_id の「生き残る状態」の設定で、持っているだけで発動する
--   生き残るのは 1 回の戦闘で 1 回まで。計算は src/lib/game/battle.ts
-- =========================================================

alter table public."Status_Effects"
  add column trigger_status_ids bigint[],
  add column trigger_buffs jsonb;

alter table public."Status_Effects" drop constraint "Status_Effects_effect_type_check";
alter table public."Status_Effects" add constraint "Status_Effects_effect_type_check" check (effect_type in (
  'stat_down', 'confusion', 'poison', 'seal', 'paralysis', 'resist_down', 'sleep', 'charm', 'doom', 'endure'
));
alter table public."Status_Effects" drop constraint "Status_Effects_params";
alter table public."Status_Effects" add constraint "Status_Effects_params" check (
  case effect_type
    when 'stat_down' then stat is not null
    when 'confusion' then chance between 0 and 100
    when 'poison' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value > 0 and value <= 100
    when 'seal' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'paralysis' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'resist_down' then turns_min between 1 and 99 and turns_max between turns_min and 99 and value between 1 and 4 and value = trunc(value)
    when 'sleep' then turns_min between 1 and 99 and turns_max between turns_min and 99 and chance between 0 and 100
    when 'charm' then turns_min between 1 and 99 and turns_max between turns_min and 99
    when 'doom' then value between 1 and 99 and value = trunc(value)
    when 'endure' then turns_min between 1 and 99 and turns_max between turns_min and 99
  end
);

-- 状態異常を保存する（生き残る状態の、発動したときの効果も）
create or replace function public.save_status_effect(p_id bigint, p_effect jsonb, p_resistances jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := p_id;
  kind text := coalesce(p_effect->>'effect_type', 'stat_down');
  trig bigint[];
begin
  if not public.is_admin() then
    raise exception '管理者だけが状態異常を編集できます';
  end if;
  if coalesce(trim(p_effect->>'name'), '') = '' then
    raise exception '名前を入れてください';
  end if;
  if kind = 'endure' then
    select array_agg(x::bigint) into trig from jsonb_array_elements_text(coalesce(p_effect->'trigger_status_ids', '[]'::jsonb)) x;
    if exists (select 1 from public."Status_Effects" s where s.id = any (coalesce(trig, '{}')) and s.effect_type = 'endure') then
      raise exception '発動したときにかかる状態異常に、生き残る状態は選べません';
    end if;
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
    chance = (p_effect->>'chance')::numeric,
    trigger_status_ids = case when kind = 'endure' then coalesce(trig, '{}') else null end,
    trigger_buffs = case when kind = 'endure' then coalesce(p_effect->'trigger_buffs', '[]'::jsonb) else null end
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

-- パッシブ特技・装備: 生き残る（endure。status_effect_id に生き残る状態）
alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken', 'endure'
));
alter table public."Equipment_Effects" drop constraint "Equipment_Effects_effect_type_check";
alter table public."Equipment_Effects" add constraint "Equipment_Effects_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate', 'accuracy',
  'damage_taken', 'endure'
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
    else value is not null
  end
);
