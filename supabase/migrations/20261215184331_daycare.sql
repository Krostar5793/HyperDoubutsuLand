-- マイハウスの「預り所」
--   ・モンスターを預かる: 同じ種族の 2 体を預けると、決めた時間のあとに、その種族が生まれるタマゴがもらえる。
--     預けている間は「持っているが編成できない」（控えに出るが選べない。合成・お別れ・闘技場の登録もできない）
--   ・タマゴのふ化: タマゴを 1 個置くと、そのタマゴの時間のあとに生まれたモンスターを引き取れる
-- あわせて、控えがいっぱいのときの置き場所（Player_Monsters.in_storage）の名前を「預り所」から「保管庫」に変える

-- 設定（1 行だけ）
create table public."House_Settings" (
  id int primary key default 1 check (id = 1),
  daycare_slots int not null default 2 check (daycare_slots between 1 and 20),
  daycare_minutes int not null default 180 check (daycare_minutes between 1 and 525600),
  hatchery_slots int not null default 3 check (hatchery_slots between 1 and 20),
  species_egg_minutes int not null default 60 check (species_egg_minutes between 1 and 525600)
);
insert into public."House_Settings" (id) values (1);
alter table public."House_Settings" enable row level security;
create policy "ログインユーザーは預り所の設定を読める" on public."House_Settings" for select to authenticated using (true);

create function public.save_house_settings(p_daycare_slots int, p_daycare_minutes int, p_hatchery_slots int, p_species_egg_minutes int)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  update public."House_Settings"
     set daycare_slots = p_daycare_slots, daycare_minutes = p_daycare_minutes,
         hatchery_slots = p_hatchery_slots, species_egg_minutes = p_species_egg_minutes
   where id = 1;
end;
$$;
revoke execute on function public.save_house_settings(int, int, int, int) from public, anon;
grant execute on function public.save_house_settings(int, int, int, int) to authenticated;

-- タマゴ: ランクから抽選（egg_rank）か、決まった種族（egg_species_id）。ふ化にかかる時間（egg_hatch_minutes）
alter table public."Items"
  add column egg_species_id bigint references public."Monster_Species" (id) on delete set null,
  add column egg_hatch_minutes int not null default 60 check (egg_hatch_minutes between 1 and 525600);

-- 預けているモンスター
alter table public."Player_Monsters" add column in_daycare boolean not null default false;
comment on column public."Player_Monsters".in_storage is '保管庫にいるか（控えがいっぱいのときの置き場所。true ならパーティ・控えに含まれない）';
comment on column public."Player_Monsters".in_daycare is 'マイハウスの預り所に預けているか（控えに出るが、編成・合成・お別れ・闘技場の登録はできない）';

-- 預けている間は編成できない・消せない（合成・お別れ）
create function public.guard_daycare_monster()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- アカウントの削除（ユーザーの行が先に消える）は通す
    if old.in_daycare and exists (select 1 from auth.users u where u.id = old.owner_id) then
      raise exception '預り所に預けているモンスターは、合成・お別れできません';
    end if;
    return old;
  end if;
  if new.in_daycare and (new.party_slot is not null or new.in_storage) then
    raise exception '預り所に預けているモンスターは編成できません';
  end if;
  return new;
end;
$$;
create trigger "Player_Monsters_daycare_guard"
  before update or delete on public."Player_Monsters"
  for each row execute function public.guard_daycare_monster();

create function public.guard_daycare_arena()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if exists (select 1 from public."Player_Monsters" m where m.id = new.monster_id and m.in_daycare) then
    raise exception '預り所に預けているモンスターは、対戦用パーティに登録できません';
  end if;
  return new;
end;
$$;
create trigger "Arena_Party_daycare_guard"
  before insert or update on public."Arena_Party"
  for each row execute function public.guard_daycare_arena();

-- 預り所（モンスターを預かる）
create table public."Player_Daycare" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  slot int not null check (slot between 1 and 20),
  species_id bigint references public."Monster_Species" (id) on delete set null,
  monster_a uuid not null references public."Player_Monsters" (id) on delete cascade,
  monster_b uuid not null references public."Player_Monsters" (id) on delete cascade,
  started_at timestamptz not null default now(),
  ready_at timestamptz not null,
  primary key (owner_id, slot)
);
alter table public."Player_Daycare" enable row level security;
create policy "自分の預り所を読める" on public."Player_Daycare" for select to authenticated using (owner_id = auth.uid());

-- 預り所（タマゴのふ化）。生まれるもの（種族 or ランク）とレベルは置いた時点のタマゴの設定
create table public."Player_Hatchery" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  slot int not null check (slot between 1 and 20),
  egg_item_id bigint references public."Items" (id) on delete set null,
  egg_name text not null,
  species_id bigint references public."Monster_Species" (id) on delete set null,
  egg_rank text,
  level int not null default 1,
  started_at timestamptz not null default now(),
  ready_at timestamptz not null,
  primary key (owner_id, slot)
);
alter table public."Player_Hatchery" enable row level security;
create policy "自分のふ化を読める" on public."Player_Hatchery" for select to authenticated using (owner_id = auth.uid());

-- 種族のタマゴのアイテム（なければ作る）
create function public.species_egg_item(p_species_id bigint)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  iid bigint;
  sp record;
begin
  select i.id into iid from public."Items" i
   where i.effect_type = 'egg' and i.egg_species_id = p_species_id
   order by i.id limit 1;
  if iid is not null then
    return iid;
  end if;
  select * into sp from public."Monster_Species" where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
  insert into public."Items" (name, description, effect_type, egg_species_id, egg_hatch_minutes)
  values (sp.name || 'のタマゴ', '預り所で生まれた、' || sp.name || 'のタマゴ。', 'egg', p_species_id,
          (select species_egg_minutes from public."House_Settings" where id = 1))
  returning id into iid;
  return iid;
end;
$$;
revoke execute on function public.species_egg_item(bigint) from public, anon, authenticated;
grant execute on function public.species_egg_item(bigint) to service_role;

-- モンスターを預ける（同じ種族の、控えにいる 2 体）
create function public.daycare_deposit(p_slot int, p_monster_a uuid, p_monster_b uuid)
returns timestamptz
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cfg record;
  a record;
  b record;
  ready timestamptz;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into cfg from public."House_Settings" where id = 1;
  perform 1 from public.profiles where id = uid for update;
  if p_slot is null or p_slot < 1 or p_slot > cfg.daycare_slots then
    raise exception 'その枠は使えません';
  end if;
  if exists (select 1 from public."Player_Daycare" where owner_id = uid and slot = p_slot) then
    raise exception 'その枠にはもう預けています';
  end if;
  if p_monster_a is null or p_monster_b is null or p_monster_a = p_monster_b then
    raise exception 'ちがうモンスターを 2 体選んでください';
  end if;
  select * into a from public."Player_Monsters" where id = p_monster_a and owner_id = uid for update;
  select * into b from public."Player_Monsters" where id = p_monster_b and owner_id = uid for update;
  if a.id is null or b.id is null then
    raise exception 'モンスターが見つかりません';
  end if;
  if a.species_id <> b.species_id then
    raise exception '同じ種族のモンスターを 2 体選んでください';
  end if;
  if a.in_daycare or b.in_daycare then
    raise exception 'すでに預けているモンスターです';
  end if;
  if a.party_slot is not null or b.party_slot is not null or a.in_storage or b.in_storage then
    raise exception '預けられるのは控えにいるモンスターだけです（パーティから外し、保管庫からは引き取ってください）';
  end if;
  -- 対戦用パーティからは外す
  delete from public."Arena_Party" where monster_id in (p_monster_a, p_monster_b);
  update public."Player_Monsters" set in_daycare = true where id in (p_monster_a, p_monster_b);
  ready := now() + make_interval(mins => cfg.daycare_minutes);
  insert into public."Player_Daycare" (owner_id, slot, species_id, monster_a, monster_b, ready_at)
  values (uid, p_slot, a.species_id, p_monster_a, p_monster_b, ready);
  return ready;
end;
$$;
revoke execute on function public.daycare_deposit(int, uuid, uuid) from public, anon;
grant execute on function public.daycare_deposit(int, uuid, uuid) to authenticated;

-- 引き取る。時間がたっていればタマゴももらえる（p_cancel = true なら、時間前でもタマゴなしで引き取る）
create function public.daycare_collect(p_slot int, p_cancel boolean default false)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  d record;
  egg bigint;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into d from public."Player_Daycare" where owner_id = uid and slot = p_slot for update;
  if not found then
    raise exception 'その枠には預けていません';
  end if;
  if d.ready_at > now() and not coalesce(p_cancel, false) then
    raise exception 'まだタマゴが生まれていません';
  end if;
  delete from public."Player_Daycare" where owner_id = uid and slot = p_slot;
  update public."Player_Monsters" set in_daycare = false where id in (d.monster_a, d.monster_b);
  if d.ready_at <= now() and d.species_id is not null then
    egg := public.species_egg_item(d.species_id);
    perform public.grant_item(uid, egg, 1);
  end if;
  return jsonb_build_object('egg_item_id', egg);
end;
$$;
revoke execute on function public.daycare_collect(int, boolean) from public, anon;
grant execute on function public.daycare_collect(int, boolean) to authenticated;

-- タマゴを置く（1 個使う）
create function public.incubate_egg(p_slot int, p_item_id bigint)
returns timestamptz
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cfg record;
  egg record;
  ready timestamptz;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into cfg from public."House_Settings" where id = 1;
  perform 1 from public.profiles where id = uid for update;
  if p_slot is null or p_slot < 1 or p_slot > cfg.hatchery_slots then
    raise exception 'その枠は使えません';
  end if;
  if exists (select 1 from public."Player_Hatchery" where owner_id = uid and slot = p_slot) then
    raise exception 'その枠にはもうタマゴを置いています';
  end if;
  select * into egg from public."Items" where id = p_item_id;
  if not found or egg.effect_type <> 'egg' then
    raise exception 'タマゴではありません';
  end if;
  if egg.egg_species_id is null and egg.egg_rank is null then
    raise exception 'このタマゴはふ化できません（生まれるモンスターが決まっていません）';
  end if;
  if egg.egg_species_id is null and not exists (
    select 1 from public."Monster_Species" s where s.rank = egg.egg_rank and s.fusion_selectable
  ) then
    raise exception 'このタマゴから生まれるモンスターがいません';
  end if;
  perform public.consume_item(uid, p_item_id, 1);
  ready := now() + make_interval(mins => egg.egg_hatch_minutes);
  insert into public."Player_Hatchery" (owner_id, slot, egg_item_id, egg_name, species_id, egg_rank, level, ready_at)
  values (uid, p_slot, p_item_id, egg.name, egg.egg_species_id, case when egg.egg_species_id is null then egg.egg_rank end, egg.egg_level, ready);
  return ready;
end;
$$;
revoke execute on function public.incubate_egg(int, bigint) from public, anon;
grant execute on function public.incubate_egg(int, bigint) to authenticated;

-- ふ化したモンスターを引き取る（ランクのタマゴは、ここで抽選する。控えがいっぱいなら保管庫へ）
create function public.hatch_collect(p_slot int)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  h record;
  picked bigint;
  born record;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select * into h from public."Player_Hatchery" where owner_id = uid and slot = p_slot for update;
  if not found then
    raise exception 'その枠にはタマゴを置いていません';
  end if;
  if h.ready_at > now() then
    raise exception 'まだふ化していません';
  end if;
  picked := h.species_id;
  if picked is null and h.egg_rank is not null then
    select s.id into picked
      from public."Monster_Species" s
     where s.rank = h.egg_rank and s.fusion_selectable
     order by random()
     limit 1;
  end if;
  if picked is null then
    raise exception 'このタマゴから生まれるモンスターがいません（管理者に連絡してください）';
  end if;
  delete from public."Player_Hatchery" where owner_id = uid and slot = p_slot;
  select * into born from public.grant_monster(uid, picked, h.level, 'egg');
  return jsonb_build_object('species_id', picked, 'level', h.level, 'monster_id', born.monster_id, 'in_storage', born.in_storage);
end;
$$;
revoke execute on function public.hatch_collect(int) from public, anon;
grant execute on function public.hatch_collect(int) to authenticated;

-- アイテム画面ですぐ孵化する関数は、預り所に移したのでなくす
drop function public.hatch_egg(bigint);

-- 控えがいっぱいのときの置き場所の名前を「保管庫」に（メッセージだけ変える）
create or replace function public.move_monster(p_monster_id uuid, p_target_slot bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  from_slot bigint;
  stored boolean;
  occupant_id uuid;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_target_slot is not null and p_target_slot not between 1 and 8 then
    raise exception '枠番号が不正です: %', p_target_slot;
  end if;

  select m.party_slot, m.in_storage into from_slot, stored
    from public."Player_Monsters" m
   where m.id = p_monster_id and m.owner_id = uid
   for update;
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
  if stored then
    raise exception '保管庫のモンスターは編成できません。先に控えへ引き取ってください';
  end if;

  if from_slot is not distinct from p_target_slot then
    return;
  end if;

  if p_target_slot is not null then
    select m.id into occupant_id
      from public."Player_Monsters" m
     where m.owner_id = uid and m.party_slot = p_target_slot
     for update;
  end if;

  update public."Player_Monsters" set party_slot = p_target_slot where id = p_monster_id;
  if occupant_id is not null then
    update public."Player_Monsters" set party_slot = from_slot where id = occupant_id;
  end if;
end;
$$;
create or replace function public.withdraw_from_storage(p_monster_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  update public."Player_Monsters"
     set in_storage = false
   where id = p_monster_id and owner_id = auth.uid() and in_storage;
  if not found then
    raise exception '保管庫にそのモンスターはいません';
  end if;
end;
$$;
create or replace function public.set_party_layout(p_slots jsonb)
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
    raise exception 'モンスターが見つかりません（保管庫のモンスターは編成できません）';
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
create or replace function public.set_arena_layout(p_slots jsonb)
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
    raise exception 'モンスターが見つかりません（保管庫のモンスターは登録できません）';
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
create or replace function public.set_arena_slot(p_monster_id uuid, p_slot int)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  from_slot int;
  occupant uuid;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  if p_slot is not null and p_slot not between 1 and 8 then
    raise exception '枠番号が不正です: %', p_slot;
  end if;
  if not exists (select 1 from public."Player_Monsters" m where m.id = p_monster_id and m.owner_id = uid and not m.in_storage) then
    raise exception 'モンスターが見つかりません（保管庫のモンスターは登録できません）';
  end if;

  select a.slot into from_slot from public."Arena_Party" a where a.monster_id = p_monster_id;
  if from_slot is not distinct from p_slot then
    return;
  end if;
  if p_slot is not null then
    select a.monster_id into occupant from public."Arena_Party" a where a.owner_id = uid and a.slot = p_slot;
  end if;

  delete from public."Arena_Party" where owner_id = uid and monster_id in (p_monster_id, occupant);
  if p_slot is not null then
    insert into public."Arena_Party" (owner_id, slot, monster_id) values (uid, p_slot, p_monster_id);
  end if;
  if occupant is not null and from_slot is not null then
    insert into public."Arena_Party" (owner_id, slot, monster_id) values (uid, from_slot, occupant);
  end if;

  if not public.arena_party_size_ok(uid) then
    raise exception 'サイズの合計が % を超えます', public.party_size_limit();
  end if;
end;
$$;

-- アイテムの保存: タマゴの種族・ふ化の時間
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

  if etype = 'egg' and coalesce(p_item->>'egg_rank', '') = '' and coalesce(p_item->>'egg_species_id', '') = '' then
    raise exception 'タマゴは、生まれるモンスター（ランクか種族）を決めてください';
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
    effect_value = case when etype in ('none', 'cure', 'stat_up', 'dish', 'seed', 'explore_skip', 'egg') then null else (p_item->>'effect_value')::numeric end,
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
    seed_max_quantity = case when is_seed then coalesce((p_item->>'seed_max_quantity')::int, 1) end,
    seed_return_min = case when is_seed then coalesce((p_item->>'seed_return_min')::int, 0) else 0 end,
    seed_return_max = case when is_seed then coalesce((p_item->>'seed_return_max')::int, 2) else 2 end,
    egg_species_id = case when etype = 'egg' then nullif(p_item->>'egg_species_id', '')::bigint end,
    egg_rank = case when etype = 'egg' and coalesce(p_item->>'egg_species_id', '') = '' then nullif(p_item->>'egg_rank', '') end,
    egg_hatch_minutes = case when etype = 'egg' then coalesce((p_item->>'egg_hatch_minutes')::int, 60) else 60 end,
    egg_level = case when etype = 'egg' then coalesce((p_item->>'egg_level')::int, 1) else 1 end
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

-- 保存したパーティの呼び出し: 保管庫・預り所のモンスターは外す
create or replace function public.load_arena_party(p_id bigint)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  saved jsonb;
  total int;
  placed int;
begin
  if uid is null then
    raise exception 'ログインが必要です';
  end if;
  select slots into saved from public."Arena_Saved_Parties" where id = p_id and owner_id = uid;
  if saved is null then
    raise exception '保存したパーティが見つかりません';
  end if;
  delete from public."Arena_Party" where owner_id = uid;
  insert into public."Arena_Party" (owner_id, slot, monster_id)
  select uid, x.slot, x.monster_id
    from jsonb_to_recordset(saved) as x(slot int, monster_id uuid)
    join public."Player_Monsters" m on m.id = x.monster_id and m.owner_id = uid and not m.in_storage and not m.in_daycare
   where x.slot between 1 and 8;
  get diagnostics placed = row_count;
  total := jsonb_array_length(saved);
  if not public.arena_party_size_ok(uid) then
    raise exception 'サイズの合計が % を超えるため呼び出せません（モンスターのサイズが変わった可能性があります）', public.party_size_limit();
  end if;
  return total - placed;
end;
$$;
