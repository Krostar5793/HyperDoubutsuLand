-- モンスターのロック: ロックしているモンスターは合成の親に使えず、リリースもできない
alter table public."Player_Monsters" add column locked boolean not null default false;

create function public.set_monster_lock(p_monster_id uuid, p_locked boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  update public."Player_Monsters" set locked = coalesce(p_locked, false)
   where id = p_monster_id and owner_id = auth.uid();
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.set_monster_lock(uuid, boolean) from public, anon;
grant execute on function public.set_monster_lock(uuid, boolean) to authenticated;

create or replace function public.release_monster(p_monster_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  if exists (select 1 from public."Player_Monsters" where id = p_monster_id and owner_id = auth.uid() and locked) then
    raise exception 'ロックしているモンスターはリリースできません（ロックを外してください）';
  end if;
  delete from public."Player_Monsters"
   where id = p_monster_id and owner_id = auth.uid();
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
end;
$$;

-- 合成: ロックしている親を止める（ほかは今までと同じ）
CREATE OR REPLACE FUNCTION public.fuse_monsters(p_owner_id uuid, p_parent_a uuid, p_parent_b uuid, p_child_species_id bigint, p_skill_ids bigint[], p_growth_bonus jsonb, p_stat_bonus jsonb, p_item_id bigint DEFAULT NULL::bigint, p_item_quantity integer DEFAULT 1)
 RETURNS TABLE(monster_id uuid, in_storage boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  n int;
  child record;
  i int;
  sa bigint;
  sb bigint;
begin
  if p_parent_a = p_parent_b then
    raise exception '同じモンスターどうしは合成できません';
  end if;
  if exists (select 1 from public."Expeditions" e where e.owner_id = p_owner_id and e.status = 'exploring') then
    raise exception '探索中は合成できません';
  end if;

  select count(*) into n
    from public."Player_Monsters" m
   where m.id in (p_parent_a, p_parent_b) and m.owner_id = p_owner_id and m.level >= 10;
  if n <> 2 then
    raise exception '合成できるのは、自分の Lv10 以上のモンスター 2 体です';
  end if;
  perform 1 from public."Player_Monsters" m where m.id in (p_parent_a, p_parent_b) for update;
  if exists (select 1 from public."Player_Monsters" m where m.id in (p_parent_a, p_parent_b) and m.locked) then
    raise exception 'ロックしているモンスターは合成に使えません（モンスターの詳細でロックを外してください）';
  end if;
  select species_id into sa from public."Player_Monsters" where id = p_parent_a;
  select species_id into sb from public."Player_Monsters" where id = p_parent_b;

  if p_item_id is not null then
    perform public.consume_item(p_owner_id, p_item_id, p_item_quantity);
  end if;

  delete from public."Player_Monsters" where id in (p_parent_a, p_parent_b);

  select * into child from public.grant_monster(p_owner_id, p_child_species_id, 1, 'fusion');

  update public."Player_Monsters"
     set growth_bonus = coalesce(p_growth_bonus, '{}'::jsonb),
         stat_bonus = coalesce(p_stat_bonus, '{}'::jsonb),
         parent_a_species_id = sa,
         parent_b_species_id = sb
   where id = child.monster_id;

  if p_skill_ids is not null then
    for i in 1 .. coalesce(array_length(p_skill_ids, 1), 0) loop
      insert into public."Monster_Skills" (monster_id, slot, skill_id)
      values (child.monster_id, i, p_skill_ids[i]);
    end loop;
  end if;

  return query select child.monster_id, child.in_storage;
end;
$function$;
