-- =========================================================
-- 図鑑エディタで種族のサイズを変えられるようにする
--   サイズを大きくして、編成のサイズの合計（バトル・スタンバイそれぞれ 4）を超えたプレイヤーがいれば、
--   枠の番号が大きい方から控えへ（控えがいっぱいなら預り所へ）移す
-- =========================================================

-- 編成のサイズの合計を超えているところを直す（p_owner_id が null なら全員）。移したモンスターの数を返す
create function public.fix_party_sizes(p_owner_id uuid default null)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  r record;
  cap int;
  boxed int;
  moved int := 0;
begin
  for r in
    select m.id, m.owner_id, m.party_slot
      from public."Player_Monsters" m
     where m.party_slot is not null
       and (p_owner_id is null or m.owner_id = p_owner_id)
     order by m.party_slot desc
  loop
    if (select coalesce(sum(coalesce(s.size, 1)), 0)
          from public."Player_Monsters" m
          join public."Monster_Species" s on s.id = m.species_id
         where m.owner_id = r.owner_id and m.party_slot is not null
           and (m.party_slot <= 4) = (r.party_slot <= 4)) > public.party_size_limit() then
      select p.box_capacity into cap from public.profiles p where p.id = r.owner_id;
      select count(*) into boxed from public."Player_Monsters" m
       where m.owner_id = r.owner_id and m.party_slot is null and not m.in_storage;
      update public."Player_Monsters"
         set party_slot = null, in_storage = boxed >= cap
       where id = r.id;
      moved := moved + 1;
    end if;
  end loop;
  return moved;
end;
$$;

revoke execute on function public.fix_party_sizes(uuid) from public, anon, authenticated;
grant execute on function public.fix_party_sizes(uuid) to service_role;

-- 種族のサイズを変える（管理者のみ）。編成からはみ出して控えへ移したモンスターの数を返す
create function public.set_species_size(p_species_id bigint, p_size int)
returns int
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if p_size is null or p_size < 1 or p_size > public.party_size_limit() then
    raise exception 'サイズは 1〜% にしてください', public.party_size_limit();
  end if;
  update public."Monster_Species" set size = p_size where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
  return public.fix_party_sizes();
end;
$$;

revoke execute on function public.set_species_size(bigint, int) from public, anon;
grant execute on function public.set_species_size(bigint, int) to authenticated;
