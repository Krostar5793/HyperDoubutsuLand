-- =========================================================
-- アイテムの効果を増やす
--   heal_hp   : HP 回復（戦闘中・探索のポーズ中）  effect_value = 量、effect_mode = fixed（固定値）/ percent（最大値の %）
--   heal_mp   : MP 回復（同上）
--   stat_up   : ステータスアップ（戦闘中だけ）      effect_stat / effect_stages（1〜4 段階）/ effect_turns（続くターン数）
--   cure      : 状態異常（ステータスダウン）を治す（戦闘中だけ）
--   exp_boost : その探索の間、戦闘で得る経験値が effect_value 倍（探索のポーズ中）
--   effect_target: one（1 体）/ all（味方全体）。回復・ステータスアップ・状態異常の解除で使う
--   usable_in_explore: 探索のポーズ中に使える
-- =========================================================

alter table public."Items" drop constraint "Items_effect_type_check";
alter table public."Items" add constraint "Items_effect_type_check"
  check (effect_type in ('none', 'recruit_boost', 'box_expand', 'heal_hp', 'heal_mp', 'stat_up', 'cure', 'exp_boost'));

alter table public."Items"
  add column effect_mode text not null default 'fixed' check (effect_mode in ('fixed', 'percent')),
  add column effect_target text not null default 'one' check (effect_target in ('one', 'all')),
  add column effect_stat text check (effect_stat in ('atk', 'def', 'int', 'spd')),
  add column effect_stages int check (effect_stages between 1 and 4),
  add column effect_turns int check (effect_turns between 1 and 99),
  add column usable_in_explore boolean not null default false;

-- 値が要る効果（効果なし・状態異常の解除・ステータスアップ以外）は、値が 0 より大きいこと
alter table public."Items" drop constraint "Items_effect_value_required";
alter table public."Items" add constraint "Items_effect_value_required"
  check (effect_type in ('none', 'cure', 'stat_up') or coalesce(effect_value, 0) > 0);
-- 割合で回復するときは 100% まで
alter table public."Items" add constraint "Items_percent_max"
  check (effect_mode <> 'percent' or effect_type not in ('heal_hp', 'heal_mp') or effect_value <= 100);
-- ステータスアップは、ステータス・段階・ターン数が要る
alter table public."Items" add constraint "Items_stat_up_required"
  check (effect_type <> 'stat_up' or (effect_stat is not null and effect_stages is not null and effect_turns is not null));

-- 探索中の経験値の倍率（経験値アップのアイテムで変わる。探索が終われば関係なくなる）
alter table public."Expeditions"
  add column exp_multiplier numeric not null default 1 check (exp_multiplier > 0);

-- ---------------------------------------------------------
-- 探索のポーズ中にアイテムを使う（サーバー側専用）。
-- アイテムを 1 つ消費して、パーティの HP・MP（p_party_state）か経験値の倍率（p_exp_multiplier）を書き換える。
-- 計算はサーバー（Edge Function）で行い、ここでは消費と書き換えを 1 つのトランザクションで行う
-- ---------------------------------------------------------
create function public.apply_expedition_item(
  p_owner_id uuid,
  p_expedition_id uuid,
  p_item_id bigint,
  p_party_state jsonb default null,
  p_exp_multiplier numeric default null
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  exp record;
begin
  select * into exp from public."Expeditions" where id = p_expedition_id for update;
  if not found or exp.owner_id <> p_owner_id then
    raise exception '探索が見つかりません';
  end if;
  if exp.status <> 'exploring' then
    raise exception 'この探索はすでに終わっています';
  end if;
  if exp.battle_id is not null then
    raise exception '戦闘中は、戦闘のコマンドからアイテムを使ってください';
  end if;
  if not exists (select 1 from public."Items" i where i.id = p_item_id and i.usable_in_explore) then
    raise exception 'このアイテムは探索中には使えません';
  end if;

  perform public.consume_item(p_owner_id, p_item_id, 1);

  update public."Expeditions"
     set party_state = coalesce(p_party_state, party_state),
         exp_multiplier = coalesce(p_exp_multiplier, exp_multiplier)
   where id = p_expedition_id;
end;
$$;

revoke execute on function public.apply_expedition_item(uuid, uuid, bigint, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.apply_expedition_item(uuid, uuid, bigint, jsonb, numeric) to service_role;

-- ---------------------------------------------------------
-- アイテムの保存（管理者のみ）: 新しい効果の設定も保存する
--   p_item: { name, description, image_path, effect_type, effect_value, effect_mode, effect_target,
--             effect_stat, effect_stages, effect_turns, usable_in_battle, usable_in_field, usable_in_explore }
-- ---------------------------------------------------------
create or replace function public.save_item(p_id bigint, p_item jsonb, p_fusion_ranks jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  iid bigint := p_id;
  etype text := coalesce(p_item->>'effect_type', 'none');
  is_up boolean := etype = 'stat_up';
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
    -- 値を使わない効果は値を持たない
    effect_value = case when etype in ('none', 'cure', 'stat_up') then null else (p_item->>'effect_value')::numeric end,
    effect_mode = case when etype in ('heal_hp', 'heal_mp') then coalesce(p_item->>'effect_mode', 'fixed') else 'fixed' end,
    effect_target = case when etype in ('heal_hp', 'heal_mp', 'stat_up', 'cure') then coalesce(p_item->>'effect_target', 'one') else 'one' end,
    effect_stat = case when is_up then p_item->>'effect_stat' end,
    effect_stages = case when is_up then (p_item->>'effect_stages')::int end,
    effect_turns = case when is_up then (p_item->>'effect_turns')::int end,
    usable_in_battle = coalesce((p_item->>'usable_in_battle')::boolean, false),
    usable_in_field = coalesce((p_item->>'usable_in_field')::boolean, false),
    usable_in_explore = coalesce((p_item->>'usable_in_explore')::boolean, false)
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
