-- =========================================================
-- サイズ: 編成の枠とステータスの倍率
--   ・バトルメンバー（枠 1〜4）とスタンバイ（枠 5〜8）は、それぞれサイズの合計が party_size_limit()（4）まで。
--     戦闘の場に出られるのも合計 4 まで（src/lib/game/battle.ts）
--   ・Size_Rules にサイズごと・ステータスごとの倍率（登録のないサイズは 1 倍）。敵にもかかる
--   ・サイズが空の種族は 1 として数える
-- =========================================================

create function public.party_size_limit()
returns int
language sql
immutable
set search_path = ''
as $$ select 4 $$;

alter table public."Size_Rules"
  add column hp_rate numeric not null default 1 check (hp_rate > 0),
  add column mp_rate numeric not null default 1 check (mp_rate > 0),
  add column atk_rate numeric not null default 1 check (atk_rate > 0),
  add column def_rate numeric not null default 1 check (def_rate > 0),
  add column int_rate numeric not null default 1 check (int_rate > 0),
  add column spd_rate numeric not null default 1 check (spd_rate > 0);

grant select on public."Size_Rules" to authenticated;
grant all on public."Size_Rules" to service_role;

-- 編成のサイズの合計を確かめる（入れ替えで 2 行を順に更新するので、トランザクションの最後に確かめる）
create function public.check_party_size()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  total int;
  battle boolean;
begin
  if new.party_slot is null then
    return null;
  end if;
  battle := new.party_slot <= 4;
  select coalesce(sum(coalesce(s.size, 1)), 0) into total
    from public."Player_Monsters" m
    join public."Monster_Species" s on s.id = m.species_id
   where m.owner_id = new.owner_id
     and m.party_slot is not null
     and (m.party_slot <= 4) = battle;
  if total > public.party_size_limit() then
    raise exception '%のサイズの合計が % を超えます（今 %）',
      case when battle then 'バトルメンバー' else 'スタンバイ' end, public.party_size_limit(), total
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;

create constraint trigger "Player_Monsters_party_size"
  after insert or update of party_slot, species_id, owner_id on public."Player_Monsters"
  deferrable initially deferred
  for each row execute function public.check_party_size();

-- いまサイズの合計を超えている編成は、枠の番号が大きい方から控えへ（控えがいっぱいなら預り所へ）移す
do $$
declare
  r record;
  cap int;
  boxed int;
begin
  for r in
    select m.id, m.owner_id, m.party_slot
      from public."Player_Monsters" m
      join public."Monster_Species" s on s.id = m.species_id
     where m.party_slot is not null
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
    end if;
  end loop;
end;
$$;

-- サイズの決まりを保存する（管理者だけ）。p_rules: [{ size, skill_slots, hp_rate, ... }]。載っていないサイズの決まりは消す
create function public.save_size_rules(p_rules jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけがサイズの決まりを編集できます';
  end if;
  delete from public."Size_Rules"
   where size not in (select (r->>'size')::int from jsonb_array_elements(p_rules) r);
  insert into public."Size_Rules" (size, skill_slots, hp_rate, mp_rate, atk_rate, def_rate, int_rate, spd_rate)
  select x.size, coalesce(x.skill_slots, 5),
         coalesce(x.hp_rate, 1), coalesce(x.mp_rate, 1), coalesce(x.atk_rate, 1),
         coalesce(x.def_rate, 1), coalesce(x.int_rate, 1), coalesce(x.spd_rate, 1)
    from jsonb_to_recordset(p_rules) as x(
      size int, skill_slots int, hp_rate numeric, mp_rate numeric, atk_rate numeric, def_rate numeric, int_rate numeric, spd_rate numeric
    )
  on conflict (size) do update set
    skill_slots = excluded.skill_slots,
    hp_rate = excluded.hp_rate, mp_rate = excluded.mp_rate, atk_rate = excluded.atk_rate,
    def_rate = excluded.def_rate, int_rate = excluded.int_rate, spd_rate = excluded.spd_rate;
end;
$$;

revoke execute on function public.save_size_rules(jsonb) from public, anon;
grant execute on function public.save_size_rules(jsonb) to authenticated;
