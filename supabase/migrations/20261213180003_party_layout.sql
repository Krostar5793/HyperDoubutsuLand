-- 編成を「マスに置く」形でまとめて保存する
--   p_slots: [{ "monster_id": uuid, "slot": 1〜8 }]（パーティ全員の左端のマス）。ここにいないパーティのモンスターは控えへ
--   サイズ k のモンスターは slot〜slot+k-1 のマスを使う。バトルメンバー（1〜4）・スタンバイ（5〜8）からはみ出さず、重ならないこと

-- マスの並びが正しいか（はみ出し・重なり）。p_slots は {monster_id, slot}、サイズは図鑑から
create function public.layout_cells_ok(p_owner_id uuid, p_slots jsonb)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  with s as (
    select (e->>'monster_id')::uuid as monster_id, (e->>'slot')::int as slot
      from jsonb_array_elements(p_slots) e
  ), c as (
    select s.slot, s.slot + coalesce(sp.size, 1) - 1 as last_cell
      from s
      join public."Player_Monsters" m on m.id = s.monster_id and m.owner_id = p_owner_id
      join public."Monster_Species" sp on sp.id = m.species_id
  ), cells as (
    select generate_series(c.slot, c.last_cell) as cell, c.slot from c
  )
  select not exists (select 1 from c where c.slot not between 1 and 8 or (c.slot <= 4) <> (c.last_cell <= 4) or c.last_cell > 8)
     and not exists (select cell from cells group by cell having count(*) > 1);
$$;

create function public.set_party_layout(p_slots jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if jsonb_typeof(p_slots) <> 'array' then
    raise exception '並びが不正です';
  end if;
  n := jsonb_array_length(p_slots);
  if n <> (select count(distinct e->>'monster_id') from jsonb_array_elements(p_slots) e)
     or n <> (select count(distinct (e->>'slot')::int) from jsonb_array_elements(p_slots) e) then
    raise exception '同じモンスター・同じ枠が重なっています';
  end if;
  if n <> (select count(*)
             from jsonb_array_elements(p_slots) e
             join public."Player_Monsters" m on m.id = (e->>'monster_id')::uuid
            where m.owner_id = uid and not m.in_storage) then
    raise exception 'モンスターが見つかりません（預り所のモンスターは編成できません）';
  end if;
  if not public.layout_cells_ok(uid, p_slots) then
    raise exception 'マスからはみ出すか、ほかのモンスターと重なっています';
  end if;

  -- 並びにいるモンスターを先に置き、残りのパーティのモンスターを控えへ（控えの上限はトリガーが確かめる）
  update public."Player_Monsters" m
     set party_slot = (e->>'slot')::int
    from jsonb_array_elements(p_slots) e
   where m.id = (e->>'monster_id')::uuid and m.owner_id = uid
     and m.party_slot is distinct from (e->>'slot')::int;
  update public."Player_Monsters" m
     set party_slot = null
   where m.owner_id = uid and m.party_slot is not null
     and m.id not in (select (e->>'monster_id')::uuid from jsonb_array_elements(p_slots) e);
end;
$$;

-- 対戦用パーティ版
create function public.set_arena_layout(p_slots jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  n int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if jsonb_typeof(p_slots) <> 'array' then
    raise exception '並びが不正です';
  end if;
  n := jsonb_array_length(p_slots);
  if n <> (select count(distinct e->>'monster_id') from jsonb_array_elements(p_slots) e)
     or n <> (select count(distinct (e->>'slot')::int) from jsonb_array_elements(p_slots) e) then
    raise exception '同じモンスター・同じ枠が重なっています';
  end if;
  if n <> (select count(*)
             from jsonb_array_elements(p_slots) e
             join public."Player_Monsters" m on m.id = (e->>'monster_id')::uuid
            where m.owner_id = uid and not m.in_storage) then
    raise exception 'モンスターが見つかりません（預り所のモンスターは登録できません）';
  end if;
  if not public.layout_cells_ok(uid, p_slots) then
    raise exception 'マスからはみ出すか、ほかのモンスターと重なっています';
  end if;

  delete from public."Arena_Party" where owner_id = uid;
  insert into public."Arena_Party" (owner_id, slot, monster_id)
  select uid, (e->>'slot')::int, (e->>'monster_id')::uuid from jsonb_array_elements(p_slots) e;
  if not public.arena_party_size_ok(uid) then
    raise exception 'サイズの合計が % を超えます', public.party_size_limit();
  end if;
end;
$$;

revoke execute on function public.layout_cells_ok(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.layout_cells_ok(uuid, jsonb) to service_role;
revoke execute on function public.set_party_layout(jsonb) from public, anon;
grant execute on function public.set_party_layout(jsonb) to authenticated;
revoke execute on function public.set_arena_layout(jsonb) from public, anon;
grant execute on function public.set_arena_layout(jsonb) to authenticated;
