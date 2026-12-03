-- =========================================================
-- アイテムエディタ: アイテム（Items）を保存・削除する（管理者のみ）
-- =========================================================

-- アイテムを保存する。p_id が null なら新しく作る。戻り値: アイテムの id
--   p_item        : { name, description, image_path, effect_type, effect_value, usable_in_battle, usable_in_field }
--   p_fusion_ranks: [{ code, quantity }] このアイテムを合成に使うランク（1 ランクに 1 種類なので、他のアイテムから置き換わる）
create function public.save_item(p_id bigint, p_item jsonb, p_fusion_ranks jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  iid bigint := p_id;
  etype text := coalesce(p_item->>'effect_type', 'none');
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

  if iid is null then
    insert into public."Items" (name) values (trim(p_item->>'name')) returning id into iid;
  end if;

  update public."Items" set
    name = trim(p_item->>'name'),
    description = nullif(p_item->>'description', ''),
    image_path = p_item->>'image_path',
    effect_type = etype,
    -- 効果なしのアイテムは値を持たない
    effect_value = case when etype = 'none' then null else (p_item->>'effect_value')::numeric end,
    usable_in_battle = coalesce((p_item->>'usable_in_battle')::boolean, false),
    usable_in_field = coalesce((p_item->>'usable_in_field')::boolean, false)
  where id = iid;
  if not found then
    raise exception 'アイテムが見つかりません';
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

-- アイテムを削除する。プレイヤーの所持品・エリアの落とし物 / 宝箱の候補・探索中の拾い物からも消え、
-- 合成に使うアイテムとして設定しているランクは「アイテム不要」になる
create function public.delete_item(p_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけがアイテムを削除できます';
  end if;
  delete from public."Expedition_Loot" where item_id = p_id;
  delete from public."Items" where id = p_id;
end;
$$;

revoke execute on function public.save_item(bigint, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_item(bigint) from public, anon;
grant execute on function public.save_item(bigint, jsonb, jsonb) to authenticated;
grant execute on function public.delete_item(bigint) to authenticated;
