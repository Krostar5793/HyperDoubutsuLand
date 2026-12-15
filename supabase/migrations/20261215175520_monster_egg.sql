-- モンスターのタマゴ: 孵化させると、決めたランクの「通常合成で生まれるモンスター」（Monster_Species.fusion_selectable = true）
-- の中から 1 匹を抽選して入手する

alter table public."Items" drop constraint "Items_effect_type_check";
alter table public."Items" add constraint "Items_effect_type_check"
  check (effect_type in ('none', 'recruit_boost', 'box_expand', 'heal_hp', 'heal_mp', 'stat_up', 'cure', 'exp_boost', 'dish', 'seed', 'farm_expand', 'explore_skip', 'egg'));
alter table public."Items" drop constraint "Items_effect_value_required";
alter table public."Items" add constraint "Items_effect_value_required"
  check (effect_type in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip', 'egg') or coalesce(effect_value, 0) > 0);

alter table public."Items"
  add column egg_rank text references public."Ranks" (code) on update cascade on delete set null,
  add column egg_level int not null default 1 check (egg_level between 1 and 99);

-- 孵化する: タマゴを 1 個使い、生まれたモンスターを返す（ボックスがいっぱいなら預かり所へ）
create function public.hatch_egg(p_item_id bigint)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  egg record;
  picked bigint;
  born record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into egg from public."Items" where id = p_item_id;
  if not found or egg.effect_type <> 'egg' then
    raise exception 'タマゴではありません';
  end if;
  if egg.egg_rank is null then
    raise exception 'このタマゴは孵化できません（ランクが決まっていません）';
  end if;
  select s.id into picked
    from public."Monster_Species" s
   where s.rank = egg.egg_rank and s.fusion_selectable
   order by random()
   limit 1;
  if picked is null then
    raise exception 'このタマゴから生まれるモンスターがいません';
  end if;
  perform public.consume_item(uid, p_item_id, 1);
  select * into born from public.grant_monster(uid, picked, egg.egg_level, 'egg');
  return jsonb_build_object('species_id', picked, 'level', egg.egg_level, 'monster_id', born.monster_id, 'in_storage', born.in_storage);
end;
$$;
revoke execute on function public.hatch_egg(bigint) from public, anon;
grant execute on function public.hatch_egg(bigint) to authenticated;

-- アイテムの保存: タマゴのランク・レベル
drop function public.save_item(bigint, jsonb, jsonb, jsonb, jsonb);
create function public.save_item(p_id bigint, p_item jsonb, p_fusion_ranks jsonb, p_dish_effects jsonb default null, p_ingredients jsonb default null)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  iid bigint := p_id;
  etype text := coalesce(p_item->>'effect_type', 'none');
  is_up boolean := etype = 'stat_up';
  is_seed boolean := etype = 'seed';
begin
  if not public.is_admin() then
    raise exception '管理者だけがアイテムを編集できます';
  end if;
  if coalesce(trim(p_item->>'name'), '') = '' then
    raise exception '名前を入れてください';
  end if;
  if p_item->>'image_path' is not null and p_item->>'image_path' not like 'items/%' then
    raise exception '画像のパスが不正です';
  end if;
  if is_seed and (p_item->>'seed_crop_item_id' is null or p_item->>'seed_grow_minutes' is null) then
    raise exception 'タネは、育つアイテムと育つ時間を決めてください';
  end if;

  if etype = 'egg' and coalesce(p_item->>'egg_rank', '') = '' then
    raise exception 'タマゴは、生まれるモンスターのランクを決めてください';
  end if;

  if iid is null then
    insert into public."Items" (name) values (trim(p_item->>'name')) returning id into iid;
  end if;
  if is_seed and (p_item->>'seed_crop_item_id')::bigint = iid then
    raise exception 'タネ自身は育つアイテムにできません';
  end if;

  update public."Items" set
    name = trim(p_item->>'name'),
    description = nullif(p_item->>'description', ''),
    image_path = p_item->>'image_path',
    effect_type = etype,
    -- 値を使わない効果は値を持たない
    effect_value = case when etype in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip', 'egg') then null else (p_item->>'effect_value')::numeric end,
    effect_mode = case when etype in ('heal_hp', 'heal_mp') then coalesce(p_item->>'effect_mode', 'fixed') else 'fixed' end,
    effect_target = case when etype in ('heal_hp', 'heal_mp', 'stat_up', 'cure') then coalesce(p_item->>'effect_target', 'one') else 'one' end,
    effect_stat = case when is_up then p_item->>'effect_stat' end,
    effect_stages = case when is_up then (p_item->>'effect_stages')::int end,
    effect_turns = case when is_up then (p_item->>'effect_turns')::int end,
    usable_in_battle = coalesce((p_item->>'usable_in_battle')::boolean, false),
    usable_in_field = coalesce((p_item->>'usable_in_field')::boolean, false),
    usable_in_explore = coalesce((p_item->>'usable_in_explore')::boolean, false),
    dish_recruit_percent = case when etype = 'dish' then coalesce((p_item->>'dish_recruit_percent')::numeric, 0) else 0 end,
    seed_crop_item_id = case when is_seed then (p_item->>'seed_crop_item_id')::bigint end,
    seed_grow_minutes = case when is_seed then (p_item->>'seed_grow_minutes')::int end,
    seed_min_quantity = case when is_seed then coalesce((p_item->>'seed_min_quantity')::int, 1) end,
    seed_max_quantity = case when is_seed then coalesce((p_item->>'seed_max_quantity')::int, 1) end,
    seed_return_min = case when is_seed then coalesce((p_item->>'seed_return_min')::int, 0) else 0 end,
    seed_return_max = case when is_seed then coalesce((p_item->>'seed_return_max')::int, 2) else 2 end,
    egg_rank = case when etype = 'egg' then nullif(p_item->>'egg_rank', '') end,
    egg_level = case when etype = 'egg' then coalesce((p_item->>'egg_level')::int, 1) else 1 end
  where id = iid;
  if not found then
    raise exception 'アイテムが見つかりません';
  end if;

  -- 料理の効果と材料（料理でなくなったら消す）
  if etype <> 'dish' then
    delete from public."Dish_Effects" where item_id = iid;
    delete from public."Dish_Ingredients" where dish_item_id = iid;
  else
    if p_dish_effects is not null then
      delete from public."Dish_Effects" where item_id = iid;
      insert into public."Dish_Effects" (
        item_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
        target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance
      )
      select iid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
             s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id, s.chance
        from rows from (jsonb_to_recordset(p_dish_effects) as (
          effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
          target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint, chance numeric
        )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, ord);
    end if;
    if p_ingredients is not null then
      delete from public."Dish_Ingredients" where dish_item_id = iid;
      insert into public."Dish_Ingredients" (dish_item_id, item_id, quantity)
      select iid, r.item_id, sum(greatest(coalesce(r.quantity, 1), 1))
        from jsonb_to_recordset(p_ingredients) as r(item_id bigint, quantity int)
       where r.item_id is not null and r.item_id <> iid
       group by r.item_id;
    end if;
  end if;

  -- 合成に使うランク: 外したランクは「アイテム不要」に戻し、選んだランクはこのアイテムにする
  update public."Ranks" set fusion_item_id = null, fusion_item_quantity = 1
   where fusion_item_id = iid
     and code not in (select r.code from jsonb_to_recordset(coalesce(p_fusion_ranks, '[]'::jsonb)) as r(code text, quantity int));
  update public."Ranks" k set fusion_item_id = iid, fusion_item_quantity = greatest(coalesce(r.quantity, 1), 1)
    from jsonb_to_recordset(coalesce(p_fusion_ranks, '[]'::jsonb)) as r(code text, quantity int)
   where k.code = r.code;

  return iid;
end;
$$;
revoke execute on function public.save_item(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_item(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;
