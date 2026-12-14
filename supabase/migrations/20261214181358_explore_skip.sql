-- 探索スキップ（自動周回）: クリアしたことのあるエリアを「探索スキップチケット」で一気に終わらせる
-- 戦闘はパーティに関係なくすべて勝ちになる（処理はサーバーの skipExpedition）

-- アイテムの効果に「探索スキップチケット」を足す（値は使わない）
alter table public."Items" drop constraint "Items_effect_type_check";
alter table public."Items" add constraint "Items_effect_type_check"
  check (effect_type in ('none', 'recruit_boost', 'box_expand', 'heal_hp', 'heal_mp', 'stat_up', 'cure', 'exp_boost', 'dish', 'seed', 'farm_expand', 'explore_skip'));
alter table public."Items" drop constraint "Items_effect_value_required";
alter table public."Items" add constraint "Items_effect_value_required"
  check (effect_type in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip') or coalesce(effect_value, 0) > 0);

-- スキップした探索の印と、リザルト画面に出す内容（獲得経験値・仲間・戦利品・クリア報酬）
alter table public."Expeditions"
  add column skipped boolean not null default false,
  add column skip_result jsonb;

-- 自分がクリアしたことのあるエリア
create function public.cleared_area_ids()
returns setof bigint
language sql
stable
security definer set search_path = ''
as $$
  select distinct area_id from public."Expeditions" where owner_id = auth.uid() and status = 'cleared';
$$;
revoke execute on function public.cleared_area_ids() from public, anon;
grant execute on function public.cleared_area_ids() to authenticated;

-- スキップする探索を作る: クリア済みか確かめ、チケットを 1 枚使い、料理も持っていく（create_expedition）
create function public.create_skip_expedition(p_owner_id uuid, p_area_id bigint)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  ticket bigint;
  eid uuid;
begin
  perform 1 from public.profiles where id = p_owner_id for update;
  if exists (select 1 from public."Expeditions" where owner_id = p_owner_id and status = 'exploring') then
    raise exception '探索中です。いまの探索を終えてからスキップしてください';
  end if;
  if not exists (select 1 from public."Expeditions" where owner_id = p_owner_id and area_id = p_area_id and status = 'cleared') then
    raise exception 'クリアしたことのあるエリアだけスキップできます';
  end if;
  select pi.item_id into ticket
    from public."Player_Items" pi join public."Items" i on i.id = pi.item_id
   where pi.owner_id = p_owner_id and i.effect_type = 'explore_skip' and pi.quantity >= 1
   order by pi.item_id
   limit 1;
  if ticket is null then
    raise exception '探索スキップチケットを持っていません';
  end if;
  perform public.consume_item(p_owner_id, ticket, 1);
  eid := public.create_expedition(p_owner_id, p_area_id);
  update public."Expeditions" set skipped = true where id = eid;
  return eid;
end;
$$;
revoke execute on function public.create_skip_expedition(uuid, bigint) from public, anon, authenticated;
grant execute on function public.create_skip_expedition(uuid, bigint) to service_role;

-- アイテムの保存: 探索スキップチケットは値を持たない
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
    effect_value = case when etype in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip') then null else (p_item->>'effect_value')::numeric end,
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
    seed_max_quantity = case when is_seed then coalesce((p_item->>'seed_max_quantity')::int, 1) end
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
