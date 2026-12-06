-- =========================================================
-- プレイヤー用の図鑑
--   Player_Dex: プレイヤーごとに、出会った（seen）・入手した（owned）種族
--     ・入手: モンスターが手に入ったとき（Player_Monsters に入ったとき。つかまえた・もらった・合成など）
--     ・出会った: 探索の戦闘の敵・闘技場の相手として出てきたとき
--   入手した種族は、図鑑で元々の特技・ステータス（Lv50。LP・合成のボーナスなし）・耐性が見られる。出会っただけなら名前だけ
-- =========================================================

create table public."Player_Dex" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  species_id bigint not null references public."Monster_Species" (id) on delete cascade,
  owned boolean not null default false,
  seen_at timestamptz not null default now(),
  owned_at timestamptz,
  primary key (owner_id, species_id)
);
alter table public."Player_Dex" enable row level security;
create policy "自分の図鑑を読める" on public."Player_Dex" for select to authenticated using (owner_id = auth.uid());
grant select on public."Player_Dex" to authenticated;
grant all on public."Player_Dex" to service_role;

-- 出会った種族を記録する（もう記録があれば何もしない）
create function public.dex_mark_seen(p_owner_id uuid, p_species_ids bigint[])
returns void
language sql
security definer set search_path = ''
as $$
  insert into public."Player_Dex" (owner_id, species_id)
  select p_owner_id, s.id from public."Monster_Species" s where s.id = any (p_species_ids)
  on conflict do nothing;
$$;

-- 戦闘の状態から、ある側（ally / enemy）のモンスターの種族を取り出す
create function public.dex_species_of(p_state jsonb, p_side text)
returns bigint[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct (f->>'speciesId')::bigint), '{}')
    from jsonb_array_elements(coalesce(p_state->'fighters', '[]'::jsonb)) f
   where f->>'side' = p_side and f ? 'speciesId';
$$;

-- モンスターが手に入ったら「入手」
create function public.dex_on_monster()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public."Player_Dex" (owner_id, species_id, owned, owned_at)
  values (new.owner_id, new.species_id, true, now())
  on conflict (owner_id, species_id) do update set owned = true, owned_at = coalesce(public."Player_Dex".owned_at, now());
  return new;
end;
$$;
create trigger dex_on_monster after insert on public."Player_Monsters" for each row execute function public.dex_on_monster();

-- 探索の戦闘が始まったら、敵を「出会った」
create function public.dex_on_battle()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  perform public.dex_mark_seen(new.owner_id, public.dex_species_of(new.state, 'enemy'));
  return new;
end;
$$;
create trigger dex_on_battle after insert on public."Battles" for each row execute function public.dex_on_battle();

-- 闘技場の対戦が始まったら、相手のモンスターを「出会った」（ホストから見て敵側、ゲストから見て味方側）
create function public.dex_on_arena()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.status = 'active' and new.state is not null and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    perform public.dex_mark_seen(new.host_id, public.dex_species_of(new.state, 'enemy'));
    if new.guest_id is not null then
      perform public.dex_mark_seen(new.guest_id, public.dex_species_of(new.state, 'ally'));
    end if;
  end if;
  return new;
end;
$$;
create trigger dex_on_arena after insert or update on public."Arena_Matches" for each row execute function public.dex_on_arena();

revoke execute on function public.dex_mark_seen(uuid, bigint[]) from public, anon, authenticated;
grant execute on function public.dex_mark_seen(uuid, bigint[]) to service_role;

-- これまでの分: 持っているモンスターと、その両親（合成で使ったモンスター）は入手。戦闘・闘技場の相手は出会った
insert into public."Player_Dex" (owner_id, species_id, owned, owned_at)
select distinct m.owner_id, x.species_id, true, now()
  from public."Player_Monsters" m
  cross join lateral (values (m.species_id), (m.parent_a_species_id), (m.parent_b_species_id)) as x(species_id)
  join public."Monster_Species" s on s.id = x.species_id
on conflict (owner_id, species_id) do update set owned = true, owned_at = coalesce(public."Player_Dex".owned_at, now());
select public.dex_mark_seen(b.owner_id, public.dex_species_of(b.state, 'enemy')) from public."Battles" b;
select public.dex_mark_seen(a.host_id, public.dex_species_of(a.state, 'enemy')) from public."Arena_Matches" a where a.state is not null;
select public.dex_mark_seen(a.guest_id, public.dex_species_of(a.state, 'ally')) from public."Arena_Matches" a where a.state is not null and a.guest_id is not null;
