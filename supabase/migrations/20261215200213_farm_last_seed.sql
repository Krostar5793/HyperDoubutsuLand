-- 農園の区画ごとに、最後に植えたタネを覚えておく（区画番号 → タネのアイテム id）
alter table public.profiles add column farm_last_seeds jsonb not null default '{}'::jsonb;

create function public.remember_farm_seed()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.seed_item_id is not null then
    update public.profiles
       set farm_last_seeds = farm_last_seeds || jsonb_build_object(new.slot::text, new.seed_item_id)
     where id = new.owner_id;
  end if;
  return new;
end;
$$;
create trigger "Player_Farm_Plots_remember_seed"
  after insert on public."Player_Farm_Plots"
  for each row execute function public.remember_farm_seed();

-- これまでに植えてあるものは覚えておく
update public.profiles p
   set farm_last_seeds = x.seeds
  from (select owner_id, jsonb_object_agg(slot::text, seed_item_id) seeds
          from public."Player_Farm_Plots" where seed_item_id is not null group by owner_id) x
 where x.owner_id = p.id;
