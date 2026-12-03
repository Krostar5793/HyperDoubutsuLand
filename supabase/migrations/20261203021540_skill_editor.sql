-- =========================================================
-- 特技エディタ: 特技（Skills / Skill_Effects）と、図鑑の初期の特技（Species_Skills）を保存する（管理者のみ）
-- =========================================================

-- 特技を保存する。p_skill_id が null なら新しく作る。戻り値: 特技の id
--   p_skill  : { name, description, category, attack_stat, defense_stat, power, mp_cost, target, accuracy, element_id, slot_cost }
--   p_effects: [{ status_effect_id, chance }]
create function public.save_skill(p_skill_id bigint, p_skill jsonb, p_effects jsonb)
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

  return sid;
end;
$$;

-- 特技を削除する（覚えている種族・個体からも外れる）
create function public.delete_skill(p_skill_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが特技を削除できます';
  end if;
  delete from public."Skills" where id = p_skill_id;
end;
$$;

-- 図鑑の初期の特技を、並び順どおりに置き換える（使用枠のチェックはトリガーで行う）
create function public.save_species_skills(p_species_id bigint, p_skill_ids bigint[])
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  i int;
begin
  if not public.is_admin() then
    raise exception '管理者だけが図鑑の特技を編集できます';
  end if;
  delete from public."Species_Skills" where species_id = p_species_id;
  for i in 1 .. coalesce(array_length(p_skill_ids, 1), 0) loop
    insert into public."Species_Skills" (species_id, slot, skill_id) values (p_species_id, i, p_skill_ids[i]);
  end loop;
end;
$$;

revoke execute on function public.save_skill(bigint, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_skill(bigint) from public, anon;
revoke execute on function public.save_species_skills(bigint, bigint[]) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb) to authenticated;
grant execute on function public.delete_skill(bigint) to authenticated;
grant execute on function public.save_species_skills(bigint, bigint[]) to authenticated;
