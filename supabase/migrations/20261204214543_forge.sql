-- =========================================================
-- 鍛冶工房: 素材のアイテムとペリーカで装備を作る・強化する
--   Equipments.craft_cost    : 作るのに使うペリーカ（null なら作れない）
--   Equipments.upgrade_cost  : 強化 1 回のペリーカの基準（null なら強化できない）。+n にするには upgrade_cost × n
--   Equipment_Materials      : 素材（purpose: craft 作る / upgrade 強化）。強化の素材は +n にするとき quantity × n 個
--   強化は必ず成功し、+10 まで
-- =========================================================

alter table public."Equipments"
  add column craft_cost int check (craft_cost is null or craft_cost >= 0),
  add column upgrade_cost int check (upgrade_cost is null or upgrade_cost >= 0);

create table public."Equipment_Materials" (
  equipment_id bigint not null references public."Equipments" (id) on delete cascade,
  purpose text not null check (purpose in ('craft', 'upgrade')),
  item_id bigint not null references public."Items" (id) on delete cascade,
  quantity int not null check (quantity > 0),
  primary key (equipment_id, purpose, item_id)
);
alter table public."Equipment_Materials" enable row level security;
create policy "ログインユーザーは装備の素材を読める" on public."Equipment_Materials" for select to authenticated using (true);
grant select on public."Equipment_Materials" to authenticated;
grant all on public."Equipment_Materials" to service_role;

-- 作る
create function public.forge_craft(p_equipment_id bigint)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cost int;
  m record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select e.craft_cost into cost from public."Equipments" e where e.id = p_equipment_id;
  if cost is null then
    raise exception 'その装備は作れません';
  end if;
  for m in select item_id, quantity from public."Equipment_Materials" where equipment_id = p_equipment_id and purpose = 'craft' loop
    perform public.consume_item(uid, m.item_id, m.quantity);
  end loop;
  if cost > 0 then
    perform public.spend_currency(uid, 'perica', cost);
  end if;
  return public.grant_equipment(uid, p_equipment_id, 0);
end;
$$;

-- 強化する（+1。必ず成功。+10 まで）
create function public.forge_upgrade(p_player_equipment_id uuid)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  r record;
  next_plus int;
  m record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select pe.plus, pe.equipment_id, e.upgrade_cost into r
    from public."Player_Equipments" pe join public."Equipments" e on e.id = pe.equipment_id
   where pe.id = p_player_equipment_id and pe.owner_id = uid
   for update of pe;
  if not found then
    raise exception '装備が見つかりません';
  end if;
  if r.upgrade_cost is null then
    raise exception 'その装備は強化できません';
  end if;
  if r.plus >= 10 then
    raise exception 'これ以上は強化できません（+10 まで）';
  end if;
  next_plus := r.plus + 1;
  for m in select item_id, quantity from public."Equipment_Materials" where equipment_id = r.equipment_id and purpose = 'upgrade' loop
    perform public.consume_item(uid, m.item_id, m.quantity * next_plus);
  end loop;
  if r.upgrade_cost > 0 then
    perform public.spend_currency(uid, 'perica', r.upgrade_cost::bigint * next_plus);
  end if;
  update public."Player_Equipments" set plus = next_plus where id = p_player_equipment_id;
  return next_plus;
end;
$$;

revoke execute on function public.forge_craft(bigint) from public, anon;
revoke execute on function public.forge_upgrade(uuid) from public, anon;
grant execute on function public.forge_craft(bigint) to authenticated;
grant execute on function public.forge_upgrade(uuid) to authenticated;

-- 鍛冶工房の設定を保存する（管理者のみ）。p_settings: { craft_cost, upgrade_cost, craft: [{ item_id, quantity }], upgrade: [...] }
create function public.save_equipment_forge(p_equipment_id bigint, p_settings jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  update public."Equipments" set
    craft_cost = (p_settings->>'craft_cost')::int,
    upgrade_cost = (p_settings->>'upgrade_cost')::int
  where id = p_equipment_id;
  delete from public."Equipment_Materials" where equipment_id = p_equipment_id;
  insert into public."Equipment_Materials" (equipment_id, purpose, item_id, quantity)
  select p_equipment_id, 'craft', x.item_id, sum(x.quantity)
    from jsonb_to_recordset(coalesce(p_settings->'craft', '[]'::jsonb)) as x(item_id bigint, quantity int)
   group by x.item_id;
  insert into public."Equipment_Materials" (equipment_id, purpose, item_id, quantity)
  select p_equipment_id, 'upgrade', x.item_id, sum(x.quantity)
    from jsonb_to_recordset(coalesce(p_settings->'upgrade', '[]'::jsonb)) as x(item_id bigint, quantity int)
   group by x.item_id;
end;
$$;
revoke execute on function public.save_equipment_forge(bigint, jsonb) from public, anon;
grant execute on function public.save_equipment_forge(bigint, jsonb) to authenticated;
