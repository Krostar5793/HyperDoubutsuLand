-- =========================================================
-- 宝箱: 探索中に見つけた宝箱は、中身を隠したまま持ち歩き、クリアしたら開けられる
--   status: carried（探索中に持ち歩いている）/ unopened（クリアして受け取った。未開封）/ opened（開けた）
--   クリアしたときだけ受け取れる（引き返す・全滅・逃げたときは失う）
--   中身（item_id / currency_code / quantity）は、開けるまでプレイヤーから読めない（列単位の権限）
--   開けると、中身をプレイヤーに渡す（open_chest）
-- =========================================================

create table public."Treasure_Chests" (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  expedition_id uuid references public."Expeditions" (id) on delete set null,
  area_id bigint references public."Areas" (id) on delete set null,
  item_id bigint references public."Items" (id) on delete cascade,
  currency_code text references public."Currencies" (code) on update cascade,
  quantity bigint not null check (quantity > 0),
  status text not null default 'carried' check (status in ('carried', 'unopened', 'opened')),
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  constraint "Treasure_Chests_item_or_currency" check ((item_id is null) <> (currency_code is null))
);
create index "Treasure_Chests_owner_idx" on public."Treasure_Chests" (owner_id, status);
create index "Treasure_Chests_expedition_idx" on public."Treasure_Chests" (expedition_id);

alter table public."Treasure_Chests" enable row level security;
create policy "自分の宝箱を読める"
  on public."Treasure_Chests" for select to authenticated using (auth.uid() = owner_id);

-- 中身の列は読ませない（開けたときに open_chest が返す）
revoke all on public."Treasure_Chests" from anon, authenticated;
grant select (id, owner_id, expedition_id, area_id, status, created_at, opened_at) on public."Treasure_Chests" to authenticated;
grant all on public."Treasure_Chests" to service_role;

-- 宝箱を開ける（プレイヤーが呼ぶ）。中身を渡して、何が入っていたかを返す
create function public.open_chest(p_chest_id bigint)
returns table (item_id bigint, item_name text, item_image_path text, currency_code text, currency_name text, quantity bigint)
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  c record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into c from public."Treasure_Chests" t where t.id = p_chest_id and t.owner_id = uid for update;
  if not found then
    raise exception '宝箱が見つかりません';
  end if;
  if c.status = 'carried' then
    raise exception 'この宝箱は、探索をクリアすると開けられます';
  end if;
  if c.status = 'opened' then
    raise exception 'この宝箱はもう開けています';
  end if;

  if c.item_id is not null then
    perform public.grant_item(uid, c.item_id, c.quantity::int);
  else
    perform public.grant_currency(uid, c.currency_code, c.quantity);
  end if;
  update public."Treasure_Chests" t set status = 'opened', opened_at = now() where t.id = p_chest_id;

  return query
    select c.item_id, i.name, i.image_path, c.currency_code, cur.short_name, c.quantity
      from (select 1) as one
      left join public."Items" i on i.id = c.item_id
      left join public."Currencies" cur on cur.code = c.currency_code;
end;
$$;

revoke execute on function public.open_chest(bigint) from public, anon;
grant execute on function public.open_chest(bigint) to authenticated;

-- 宝箱のアイコン（閉じた箱・開いた箱）も、ステータスのアイコンと同じ表に置く
alter table public."Status_Icons" drop constraint "Status_Icons_key_check";
alter table public."Status_Icons" add constraint "Status_Icons_key_check" check (key in (
  'atk_down', 'def_down', 'int_down', 'spd_down',
  'atk_up', 'def_up', 'int_up', 'spd_up',
  'chest_closed', 'chest_open'
));
insert into public."Status_Icons" (key) values ('chest_closed'), ('chest_open');

-- 探索を 1 マス進める（宝箱は Treasure_Chests へ。クリアで未開封に、それ以外の終わり方では失う）
create or replace function public.commit_expedition_step(
  p_expedition_id uuid,
  p_expected_position int,
  p_advance boolean,
  p_event jsonb,
  p_loot jsonb default '[]'::jsonb,
  p_recruit jsonb default null,
  p_finish text default null
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  exp record;
  area record;
  joined record;
  result jsonb := '{}'::jsonb;
  row jsonb;
  loot record;
begin
  if p_finish is not null and p_finish not in ('cleared', 'failed', 'retreated', 'abandoned') then
    raise exception '終了状態が不正です: %', p_finish;
  end if;

  select * into exp from public."Expeditions"
   where id = p_expedition_id
   for update;
  if not found then
    raise exception '探索が見つかりません';
  end if;
  if exp.status <> 'exploring' then
    raise exception 'この探索はすでに終わっています';
  end if;
  if exp.position <> p_expected_position then
    raise exception '探索の状態が変わっています。もう一度読み込んでください'
      using errcode = 'P0002';
  end if;

  -- 拾ったもの（宝箱の中身は Treasure_Chests に入れて、クリアするまで持ち歩く）
  for row in select * from jsonb_array_elements(coalesce(p_loot, '[]'::jsonb)) loop
    if row->>'source' = 'chest' then
      insert into public."Treasure_Chests" (owner_id, expedition_id, area_id, item_id, currency_code, quantity)
      values (
        exp.owner_id,
        p_expedition_id,
        exp.area_id,
        (row->>'item_id')::bigint,
        row->>'currency_code',
        (row->>'quantity')::bigint
      );
    else
      insert into public."Expedition_Loot" (expedition_id, item_id, currency_code, quantity)
      values (
        p_expedition_id,
        (row->>'item_id')::bigint,
        row->>'currency_code',
        (row->>'quantity')::bigint
      );
    end if;
  end loop;

  -- 仲間になったモンスター（全滅しても失われない）
  if p_recruit is not null then
    select * into joined from public.grant_monster(
      exp.owner_id,
      (p_recruit->>'species_id')::bigint,
      (p_recruit->>'level')::int,
      'explore'
    );
    result := result || jsonb_build_object(
      'recruited_monster_id', joined.monster_id,
      'recruited_in_storage', joined.in_storage
    );
  end if;

  update public."Expeditions"
     set position = position + (case when p_advance then 1 else 0 end),
         log = log || jsonb_build_array(p_event),
         status = coalesce(p_finish, status),
         ended_at = case when p_finish is not null then now() else ended_at end
   where id = p_expedition_id;

  -- 終了処理
  if p_finish in ('cleared', 'retreated') then
    for loot in
      select item_id, currency_code, sum(quantity) as quantity
        from public."Expedition_Loot"
       where expedition_id = p_expedition_id
       group by item_id, currency_code
    loop
      if loot.item_id is not null then
        perform public.grant_item(exp.owner_id, loot.item_id, loot.quantity::int);
      else
        perform public.grant_currency(exp.owner_id, loot.currency_code, loot.quantity::bigint);
      end if;
    end loop;
  end if;

  if p_finish = 'cleared' then
    select a.clear_currency_code, a.clear_amount into area
      from public."Areas" a where a.id = exp.area_id;
    if area.clear_amount > 0 then
      perform public.grant_currency(exp.owner_id, area.clear_currency_code, area.clear_amount);
    end if;
    result := result || jsonb_build_object(
      'clear_currency_code', area.clear_currency_code,
      'clear_amount', area.clear_amount
    );
  end if;

  if p_finish in ('failed', 'abandoned') then
    delete from public."Expedition_Loot" where expedition_id = p_expedition_id;
  end if;

  -- 宝箱: クリアしたら「未開封」として受け取る。引き返す・全滅・逃げたときは失う
  if p_finish = 'cleared' then
    update public."Treasure_Chests" set status = 'unopened'
     where expedition_id = p_expedition_id and status = 'carried';
  elsif p_finish is not null then
    delete from public."Treasure_Chests" where expedition_id = p_expedition_id and status = 'carried';
  end if;

  return result;
end;
$$;


