-- 預り所でもらえる「○○のタマゴ」のデフォルト画像
alter table public."House_Settings"
  add column species_egg_image_path text check (species_egg_image_path like 'items/%');

-- 設定の保存。デフォルト画像を変えると、画像がないか前のデフォルト画像のままの「○○のタマゴ」もその画像にする
drop function public.save_house_settings(int, int, int, int);
create function public.save_house_settings(p_daycare_slots int, p_daycare_minutes int, p_hatchery_slots int, p_species_egg_minutes int, p_species_egg_image_path text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  old_path text;
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if p_species_egg_image_path is not null and p_species_egg_image_path not like 'items/%' then
    raise exception '画像のパスが不正です';
  end if;
  select species_egg_image_path into old_path from public."House_Settings" where id = 1 for update;
  update public."House_Settings"
     set daycare_slots = p_daycare_slots, daycare_minutes = p_daycare_minutes,
         hatchery_slots = p_hatchery_slots, species_egg_minutes = p_species_egg_minutes,
         species_egg_image_path = p_species_egg_image_path
   where id = 1;
  update public."Items"
     set image_path = p_species_egg_image_path
   where effect_type = 'egg' and egg_species_id is not null
     and (image_path is null or image_path is not distinct from old_path)
     and image_path is distinct from p_species_egg_image_path;
end;
$$;
revoke execute on function public.save_house_settings(int, int, int, int, text) from public, anon;
grant execute on function public.save_house_settings(int, int, int, int, text) to authenticated;

-- 種族のタマゴを作るときに、デフォルト画像を付ける
create or replace function public.species_egg_item(p_species_id bigint)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  iid bigint;
  sp record;
  cfg record;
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
  select * into cfg from public."House_Settings" where id = 1;
  insert into public."Items" (name, description, image_path, effect_type, egg_species_id, egg_hatch_minutes)
  values (sp.name || 'のタマゴ', '預り所で生まれた、' || sp.name || 'のタマゴ。', cfg.species_egg_image_path, 'egg', p_species_id, cfg.species_egg_minutes)
  returning id into iid;
  return iid;
end;
$$;
