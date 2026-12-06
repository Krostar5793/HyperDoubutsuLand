-- =========================================================
-- 闘技場ショップでモンスターも交換できるようにする
--   Arena_Shop_Items.species_id / monster_level: もらえるモンスターとレベル（アイテム・装備・モンスターのどれか 1 つ）
--   控えがいっぱいなら預り所に入る（grant_monster と同じ）
-- =========================================================

alter table public."Arena_Shop_Items"
  add column species_id bigint references public."Monster_Species" (id) on delete cascade,
  add column monster_level int not null default 1 check (monster_level between 1 and 99);
alter table public."Arena_Shop_Items" drop constraint "Arena_Shop_Items_one";
alter table public."Arena_Shop_Items" add constraint "Arena_Shop_Items_one"
  check ((item_id is not null)::int + (equipment_id is not null)::int + (species_id is not null)::int = 1);

create or replace function public.arena_shop_buy(p_shop_item_id bigint, p_quantity int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 99 then
    raise exception '交換する数は 1〜99 にしてください';
  end if;
  select * into s from public."Arena_Shop_Items" where id = p_shop_item_id;
  if not found then
    raise exception 'その品はありません';
  end if;
  if s.species_id is not null and p_quantity > 10 then
    raise exception 'モンスターは 1 回に 10 体まで交換できます';
  end if;
  perform public.consume_item(uid, s.cost_item_id, s.cost_quantity * p_quantity);
  if s.item_id is not null then
    perform public.grant_item(uid, s.item_id, p_quantity);
  elsif s.equipment_id is not null then
    for i in 1..p_quantity loop
      perform public.grant_equipment(uid, s.equipment_id, 0);
    end loop;
  else
    for i in 1..p_quantity loop
      perform public.grant_monster(uid, s.species_id, s.monster_level, 'arena_shop');
    end loop;
  end if;
end;
$$;

create or replace function public.save_arena_settings(p_settings jsonb, p_listing jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  update public."Arena_Settings" set
    reward_item_id = (p_settings->>'reward_item_id')::bigint,
    reward_live = coalesce((p_settings->>'reward_live')::int, 0),
    reward_ghost = coalesce((p_settings->>'reward_ghost')::int, 0),
    daily_reward_limit = (p_settings->>'daily_reward_limit')::int
  where id = 1;
  delete from public."Arena_Shop_Items" where true;
  insert into public."Arena_Shop_Items" (item_id, equipment_id, species_id, monster_level, cost_item_id, cost_quantity, sort_order)
  select x.item_id, x.equipment_id, x.species_id, coalesce(x.monster_level, 1), x.cost_item_id, x.cost_quantity, (x.ord - 1)::int
    from rows from (jsonb_to_recordset(coalesce(p_listing, '[]'::jsonb)) as (
      item_id bigint, equipment_id bigint, species_id bigint, monster_level int, cost_item_id bigint, cost_quantity int
    )) with ordinality as x(item_id, equipment_id, species_id, monster_level, cost_item_id, cost_quantity, ord);
end;
$$;
