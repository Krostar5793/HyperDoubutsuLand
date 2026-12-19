-- =========================================================
-- 預り所: 枠ごとに、最後に預けた 2 体を覚える（農園の farm_last_seeds と同じ考え方）
--   profiles.daycare_last: { "枠番号": ["モンスターid", "モンスターid"] }
--   空いた枠ではその 2 体が最初から選ばれ、「前と同じモンスターをまとめて預ける」で預け直せる
-- =========================================================

alter table public.profiles add column daycare_last jsonb not null default '{}'::jsonb;

create function public.remember_daycare_monsters()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.profiles
     set daycare_last = daycare_last || jsonb_build_object(new.slot::text, jsonb_build_array(new.monster_a, new.monster_b))
   where id = new.owner_id;
  return new;
end;
$$;
create trigger "Player_Daycare_remember_monsters"
  after insert on public."Player_Daycare"
  for each row execute function public.remember_daycare_monsters();

-- いま預けているものは覚えておく
update public.profiles p
   set daycare_last = x.last
  from (select owner_id, jsonb_object_agg(slot::text, jsonb_build_array(monster_a, monster_b)) last
          from public."Player_Daycare" group by owner_id) x
 where x.owner_id = p.id;
