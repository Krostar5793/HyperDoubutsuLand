-- ストーリーの章と、イベントの曜日クエスト
create table public."Story_Chapters" (
  id bigint generated always as identity primary key,
  title text not null,
  description text,
  sort_order int not null default 0
);
alter table public."Story_Chapters" enable row level security;
create policy "章は誰でも読める" on public."Story_Chapters" for select to authenticated using (true);

alter table public."Areas"
  add column chapter_id bigint references public."Story_Chapters" (id) on delete set null,
  add column weekdays int[];
alter table public."Areas" add constraint "Areas_weekdays_check" check (weekdays is null or weekdays <@ array[0,1,2,3,4,5,6]);
create index on public."Areas" (chapter_id);

-- 今日の曜日（日本時間。0 = 日 … 6 = 土）
create function public.jst_weekday()
returns int
language sql stable
set search_path = ''
as $$ select extract(dow from now() at time zone 'Asia/Tokyo')::int $$;
grant execute on function public.jst_weekday() to authenticated;

-- 章の保存（管理者のみ）: [{ id?, title, description, sort_order }]。一覧にない章は消す（エリアは「章なし」になる）
create function public.save_story_chapters(p_chapters jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  c jsonb;
  keep bigint[] := '{}';
  cid bigint;
begin
  if not public.is_admin() then
    raise exception '管理者だけが章を編集できます';
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_chapters, '[]'::jsonb)) loop
    if coalesce(trim(c->>'title'), '') = '' then
      raise exception '章の名前を入れてください';
    end if;
    cid := (c->>'id')::bigint;
    if cid is not null then
      update public."Story_Chapters" set
        title = trim(c->>'title'),
        description = nullif(trim(coalesce(c->>'description', '')), ''),
        sort_order = coalesce((c->>'sort_order')::int, 0)
      where id = cid;
      if not found then cid := null; end if;
    end if;
    if cid is null then
      insert into public."Story_Chapters" (title, description, sort_order)
      values (trim(c->>'title'), nullif(trim(coalesce(c->>'description', '')), ''), coalesce((c->>'sort_order')::int, 0))
      returning id into cid;
    end if;
    keep := keep || cid;
  end loop;
  delete from public."Story_Chapters" where id <> all (keep);
end;
$$;
revoke execute on function public.save_story_chapters(jsonb) from public, anon;
grant execute on function public.save_story_chapters(jsonb) to authenticated;

-- エリアの保存: 章（ストーリー）と挑戦できる曜日（イベント）も保存する
create or replace function public.save_area(
  p_area_id bigint,
  p_area jsonb,
  p_squares jsonb,
  p_encounters jsonb,
  p_loot jsonb,
  p_bosses jsonb
)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  aid bigint := p_area_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけがエリアを編集できます';
  end if;

  if aid is null then
    insert into public."Areas" (name) values (coalesce(p_area->>'name', '新しいエリア'))
    returning id into aid;
  end if;

  update public."Areas" set
    name = coalesce(nullif(p_area->>'name', ''), name),
    description = nullif(p_area->>'description', ''),
    clear_currency_code = coalesce(p_area->>'clear_currency_code', 'perica'),
    clear_amount = coalesce((p_area->>'clear_amount')::bigint, 0),
    min_enemies = coalesce((p_area->>'min_enemies')::int, 1),
    max_enemies = coalesce((p_area->>'max_enemies')::int, 3),
    is_active = coalesce((p_area->>'is_active')::boolean, true),
    is_tutorial = coalesce((p_area->>'is_tutorial')::boolean, false),
    sort_order = coalesce((p_area->>'sort_order')::int, 0),
    kind = coalesce(nullif(p_area->>'kind', ''), 'story'),
    chapter_id = case when coalesce(nullif(p_area->>'kind', ''), 'story') = 'story' then (p_area->>'chapter_id')::bigint end,
    weekdays = case when p_area->>'kind' = 'event' then (
      select nullif(array_agg(distinct d::int order by d::int), '{}')
        from jsonb_array_elements_text(coalesce(p_area->'weekdays', '[]'::jsonb)) d
       where d::int between 0 and 6
    ) end
  where id = aid;
  if not found then
    raise exception 'エリアが見つかりません';
  end if;

  delete from public."Area_Squares" where area_id = aid;
  insert into public."Area_Squares" (area_id, position, monster_rate, item_rate, chest_rate, choice_rate)
  select aid, s.ord::int, coalesce(s.monster_rate, 0), coalesce(s.item_rate, 0), coalesce(s.chest_rate, 0), coalesce(s.choice_rate, 0)
    from rows from (
      jsonb_to_recordset(coalesce(p_squares, '[]'::jsonb))
        as (monster_rate numeric, item_rate numeric, chest_rate numeric, choice_rate numeric)
    ) with ordinality as s(monster_rate, item_rate, chest_rate, choice_rate, ord);

  delete from public."Area_Encounters" where area_id = aid;
  insert into public."Area_Encounters" (area_id, species_id, weight, min_level, max_level)
  select aid, e.species_id, coalesce(e.weight, 1), coalesce(e.min_level, 1), coalesce(e.max_level, coalesce(e.min_level, 1))
    from jsonb_to_recordset(coalesce(p_encounters, '[]'::jsonb))
      as e(species_id bigint, weight numeric, min_level int, max_level int);

  delete from public."Area_Loot" where area_id = aid;
  insert into public."Area_Loot" (area_id, source, item_id, currency_code, weight, min_quantity, max_quantity)
  select aid, l.source, l.item_id, l.currency_code, coalesce(l.weight, 1), coalesce(l.min_quantity, 1), coalesce(l.max_quantity, coalesce(l.min_quantity, 1))
    from jsonb_to_recordset(coalesce(p_loot, '[]'::jsonb))
      as l(source text, item_id bigint, currency_code text, weight numeric, min_quantity int, max_quantity int);

  delete from public."Area_Bosses" where area_id = aid;
  insert into public."Area_Bosses" (area_id, slot, species_id, level, skill_ids, lines)
  select aid, b.ord::int, b.species_id, coalesce(b.level, 1), nullif(b.skill_ids, '{}'),
         case when jsonb_typeof(b.lines) = 'array' and jsonb_array_length(b.lines) > 0 then b.lines end
    from rows from (
      jsonb_to_recordset(coalesce(p_bosses, '[]'::jsonb)) as (species_id bigint, level int, skill_ids bigint[], lines jsonb)
    ) with ordinality as b(species_id, level, skill_ids, lines, ord);

  return aid;
end;
$$;

-- 探索を作る: 曜日クエストは、その曜日（日本時間）だけ始められる
create or replace function public.create_expedition(p_owner_id uuid, p_area_id bigint)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  dish bigint;
  eid uuid;
  days int[];
begin
  select weekdays into days from public."Areas" where id = p_area_id;
  if days is not null and cardinality(days) > 0 and not (public.jst_weekday() = any (days)) then
    raise exception 'このエリアは今日は挑戦できません（%曜日）',
      (select string_agg((array['日','月','火','水','木','金','土'])[d + 1], '・' order by d) from unnest(days) d);
  end if;
  select dish_item_id into dish from public.profiles where id = p_owner_id for update;
  if dish is not null and exists (
    select 1 from public."Player_Items" where owner_id = p_owner_id and item_id = dish and quantity >= 1
  ) then
    perform public.consume_item(p_owner_id, dish, 1);
  else
    dish := null;
  end if;
  insert into public."Expeditions" (owner_id, area_id, dish_item_id) values (p_owner_id, p_area_id, dish) returning id into eid;
  return eid;
end;
$$;
