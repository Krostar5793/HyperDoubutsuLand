-- =========================================================
-- 特技を覚えるアイテム（effect_type = 'skill_learn'）
--   アイテム画面の「覚えさせる」から、モンスターを選んで Items.learn_skill_id の特技を覚えさせる。
--   特技の枠に空きがなければ、覚えている特技を 1 つ選んで忘れさせる（その枠に入れ替わる）
-- =========================================================

alter table public."Items"
  add column learn_skill_id bigint references public."Skills" (id) on delete set null;

alter table public."Items" drop constraint "Items_effect_type_check";
alter table public."Items" add constraint "Items_effect_type_check"
  check (effect_type in ('none', 'recruit_boost', 'box_expand', 'heal_hp', 'heal_mp', 'stat_up', 'cure', 'exp_boost', 'dish', 'seed', 'farm_expand', 'explore_skip', 'egg', 'skill_learn'));
alter table public."Items" drop constraint "Items_effect_value_required";
alter table public."Items" add constraint "Items_effect_value_required"
  check (effect_type in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip', 'egg', 'skill_learn') or coalesce(effect_value, 0) > 0);

-- 特技を覚えさせる: アイテムを 1 個使う。
--   特技の枠は「覚えている特技の枠の消費（Skills.slot_cost）の合計 ≤ 枠の数」。
--   p_forget_slots: 枠が足りないときに忘れさせる特技（Monster_Skills.slot）。足りるようになるぶんだけ選ぶ
--   個体の特技（Monster_Skills）がまだなければ、図鑑の初期の特技を写してから変える。
--   新しい特技は、忘れさせた最初の特技の場所（なければ最後）に入り、枠の番号は 1 から詰め直す
create function public.learn_skill_from_item(p_item_id bigint, p_monster_id uuid, p_forget_slots int[] default '{}')
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  it record;
  mon record;
  slots int;
  cost int;
  used int;
  forgets int[] := coalesce(p_forget_slots, '{}');
  forgot_names text[];
  ordered bigint[];
  pos int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into it from public."Items" where id = p_item_id;
  if not found or it.effect_type <> 'skill_learn' then
    raise exception '特技を覚えるアイテムではありません';
  end if;
  if it.learn_skill_id is null then
    raise exception 'このアイテムで覚える特技が決まっていません';
  end if;
  select * into mon from public."Player_Monsters" where id = p_monster_id and owner_id = uid for update;
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
  if mon.in_daycare then
    raise exception '預り所にいるモンスターには使えません';
  end if;

  -- 個体の特技がなければ、図鑑の特技を写す
  if not exists (select 1 from public."Monster_Skills" where monster_id = mon.id) then
    insert into public."Monster_Skills" (monster_id, slot, skill_id)
    select mon.id, s.slot, s.skill_id from public."Species_Skills" s where s.species_id = mon.species_id order by s.slot;
  end if;

  if exists (select 1 from public."Monster_Skills" where monster_id = mon.id and skill_id = it.learn_skill_id) then
    raise exception 'その特技はもう覚えています';
  end if;
  if exists (select 1 from unnest(forgets) f where not exists (select 1 from public."Monster_Skills" k where k.monster_id = mon.id and k.slot = f)) then
    raise exception '忘れさせる特技が見つかりません';
  end if;

  slots := public.skill_slots_for_species(mon.species_id);
  select slot_cost into cost from public."Skills" where id = it.learn_skill_id;
  if cost > slots then
    raise exception 'この特技は枠を % 使うので、このモンスター（枠 %）は覚えられません', cost, slots;
  end if;
  select coalesce(sum(s.slot_cost), 0) into used
    from public."Monster_Skills" k join public."Skills" s on s.id = k.skill_id
   where k.monster_id = mon.id and k.slot <> all (forgets);
  if used + cost > slots then
    raise exception '特技の枠が足りません（あと % 枠）。忘れさせる特技を選んでください', used + cost - slots;
  end if;

  select array_agg(s.name order by k.slot) into forgot_names
    from public."Monster_Skills" k join public."Skills" s on s.id = k.skill_id
   where k.monster_id = mon.id and k.slot = any (forgets);

  -- 残す特技を順に並べ、新しい特技を差し込んで、1 から番号を振り直す
  select array_agg(k.skill_id order by k.slot) into ordered
    from public."Monster_Skills" k where k.monster_id = mon.id and k.slot <> all (forgets);
  ordered := coalesce(ordered, '{}');
  select count(*)::int + 1 into pos
    from public."Monster_Skills" k
   where k.monster_id = mon.id and k.slot <> all (forgets)
     and k.slot < coalesce((select min(f) from unnest(forgets) f), 2147483647);
  ordered := ordered[1:pos - 1] || it.learn_skill_id || ordered[pos:];

  delete from public."Monster_Skills" where monster_id = mon.id;
  insert into public."Monster_Skills" (monster_id, slot, skill_id)
  select mon.id, o.n::int, o.skill_id from unnest(ordered) with ordinality as o(skill_id, n);

  perform public.consume_item(uid, p_item_id, 1);
  return jsonb_build_object(
    'slot', pos,
    'skill_name', (select name from public."Skills" where id = it.learn_skill_id),
    'forgot_names', to_jsonb(coalesce(forgot_names, '{}'))
  );
end;
$$;
revoke execute on function public.learn_skill_from_item(bigint, uuid, int[]) from public, anon;
grant execute on function public.learn_skill_from_item(bigint, uuid, int[]) to authenticated;

-- アイテムの保存: 覚えさせる特技
create or replace function public.save_item(p_id bigint, p_item jsonb, p_fusion_ranks jsonb, p_dish_effects jsonb default null, p_ingredients jsonb default null)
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

  if etype = 'egg' and coalesce(p_item->>'egg_rank', '') = '' and coalesce(p_item->>'egg_species_id', '') = '' then
    raise exception 'タマゴは、生まれるモンスター（ランクか種族）を決めてください';
  end if;

  if etype = 'skill_learn' and coalesce(p_item->>'learn_skill_id', '') = '' then
    raise exception '覚えさせる特技を決めてください';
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
    effect_value = case when etype in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip', 'egg', 'skill_learn') then null else (p_item->>'effect_value')::numeric end,
    effect_mode = case when etype in ('heal_hp', 'heal_mp') then coalesce(p_item->>'effect_mode', 'fixed') else 'fixed' end,
    effect_target = case when etype in ('heal_hp', 'heal_mp', 'stat_up', 'cure') then coalesce(p_item->>'effect_target', 'one') else 'one' end,
    effect_stat = case when is_up then p_item->>'effect_stat' end,
    effect_stages = case when is_up then (p_item->>'effect_stages')::int end,
    effect_turns = case when is_up then (p_item->>'effect_turns')::int end,
    -- 特技を覚えるアイテムは、アイテム画面の「覚えさせる」から使う（戦闘・探索・フィールドの「使う」では使わない）
    usable_in_battle = etype <> 'skill_learn' and coalesce((p_item->>'usable_in_battle')::boolean, false),
    usable_in_field = etype <> 'skill_learn' and coalesce((p_item->>'usable_in_field')::boolean, false),
    usable_in_explore = etype <> 'skill_learn' and coalesce((p_item->>'usable_in_explore')::boolean, false),
    dish_recruit_percent = case when etype = 'dish' then coalesce((p_item->>'dish_recruit_percent')::numeric, 0) else 0 end,
    seed_crop_item_id = case when is_seed then (p_item->>'seed_crop_item_id')::bigint end,
    seed_grow_minutes = case when is_seed then (p_item->>'seed_grow_minutes')::int end,
    seed_min_quantity = case when is_seed then coalesce((p_item->>'seed_min_quantity')::int, 1) end,
    seed_max_quantity = case when is_seed then coalesce((p_item->>'seed_max_quantity')::int, 1) end,
    seed_return_min = case when is_seed then coalesce((p_item->>'seed_return_min')::int, 0) else 0 end,
    seed_return_max = case when is_seed then coalesce((p_item->>'seed_return_max')::int, 2) else 2 end,
    egg_species_id = case when etype = 'egg' then nullif(p_item->>'egg_species_id', '')::bigint end,
    egg_rank = case when etype = 'egg' and coalesce(p_item->>'egg_species_id', '') = '' then nullif(p_item->>'egg_rank', '') end,
    egg_hatch_minutes = case when etype = 'egg' then coalesce((p_item->>'egg_hatch_minutes')::int, 60) else 60 end,
    egg_level = case when etype = 'egg' then coalesce((p_item->>'egg_level')::int, 1) else 1 end,
    learn_skill_id = case when etype = 'skill_learn' then nullif(p_item->>'learn_skill_id', '')::bigint end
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
