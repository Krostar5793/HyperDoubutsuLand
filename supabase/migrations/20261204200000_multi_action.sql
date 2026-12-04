-- =========================================================
-- パッシブ特技: 複数回行動（multi_action）と複数回ヒット（multi_hit）
--   min_count〜max_count 回。最小回数のあと、value（%）の確率で 1 回ずつ追加（失敗したらそこで終わり）
--   multi_action: 2 回目からの行動は自動（使える特技から効果的なものを選ぶ）
--   multi_hit   : 対象の特技（特技 1 つ / 属性 / 種類 / 空ならすべて。「戦う」は すべて・攻撃 のときに含む）が
--                 同じ相手に何回も当たる（命中・ダメージ・追加効果はヒットごと。相手が倒れたら止まる）
-- =========================================================

alter table public."Skill_Passives"
  add column min_count int,
  add column max_count int;

alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type in (
  'stat', 'element_resist', 'status_resist', 'status_resist_step', 'skill_mp', 'skill_power', 'skill_chance',
  'exp_rate', 'perica_rate', 'multi_action', 'multi_hit'
));

alter table public."Skill_Passives" drop constraint "Skill_Passives_params";
alter table public."Skill_Passives" add constraint "Skill_Passives_params" check (
  case effect_type
    when 'stat' then stat is not null and value is not null
    when 'element_resist' then element_id is not null and level is not null
    when 'status_resist' then status_effect_id is not null and level is not null and level <> 'absorb'
    when 'status_resist_step' then value is not null and value <> 0 and value = trunc(value)
    when 'multi_action' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    when 'multi_hit' then min_count between 1 and 10 and max_count between min_count and 10 and value between 0 and 100
    else value is not null
  end
);

create or replace function public.save_skill(p_skill_id bigint, p_skill jsonb, p_effects jsonb, p_passives jsonb default null)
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
    slot_cost = coalesce((p_skill->>'slot_cost')::int, 1)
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
      target_skill_id, target_element_id, target_category, min_count, max_count
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, ord);
  end if;
  -- パッシブ特技は追加効果（状態異常の付与）を持たない
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
  end if;

  return sid;
end;
$$;


revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb) to authenticated;
