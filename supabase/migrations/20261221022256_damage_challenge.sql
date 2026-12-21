-- ダメージチャレンジ（イベント探索）: ボスは HP が減らない的になり、決めたターン数で与えたダメージの合計を競う
alter table public."Areas" add column challenge_turns int;
alter table public."Areas" add constraint "Areas_challenge_turns_check" check (challenge_turns is null or challenge_turns between 1 and 99);

-- 各プレイヤーの、エリアごとの最高記録
create table public."Challenge_Scores" (
  area_id bigint not null references public."Areas" (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  damage bigint not null check (damage >= 0),
  party jsonb not null default '[]'::jsonb,
  achieved_at timestamptz not null default now(),
  primary key (area_id, owner_id)
);
create index on public."Challenge_Scores" (area_id, damage desc, achieved_at);
alter table public."Challenge_Scores" enable row level security;
create policy "自分の記録は読める" on public."Challenge_Scores" for select to authenticated using (owner_id = (select auth.uid()));

-- 記録する（サーバー専用）。最高記録を超えたときだけ書き換える。{ damage, best, improved, rank } を返す
create function public.record_challenge_score(p_owner_id uuid, p_area_id bigint, p_damage bigint, p_party jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  prev bigint;
  best bigint;
  r bigint;
begin
  select damage into prev from public."Challenge_Scores" where area_id = p_area_id and owner_id = p_owner_id for update;
  if prev is null then
    insert into public."Challenge_Scores" (area_id, owner_id, damage, party) values (p_area_id, p_owner_id, greatest(p_damage, 0), coalesce(p_party, '[]'::jsonb));
  elsif p_damage > prev then
    update public."Challenge_Scores" set damage = p_damage, party = coalesce(p_party, '[]'::jsonb), achieved_at = now()
     where area_id = p_area_id and owner_id = p_owner_id;
  end if;
  best := greatest(coalesce(prev, 0), p_damage);
  select count(*) + 1 into r from public."Challenge_Scores" where area_id = p_area_id and damage > best;
  return jsonb_build_object('damage', p_damage, 'best', best, 'improved', prev is null or p_damage > prev, 'previous', prev, 'rank', r);
end;
$$;
revoke execute on function public.record_challenge_score(uuid, bigint, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.record_challenge_score(uuid, bigint, bigint, jsonb) to service_role;

-- ランキング（上位 p_limit 人 + 自分）。同じダメージなら先に出した人が上
create function public.challenge_ranking(p_area_id bigint, p_limit int default 100)
returns table (rank bigint, name text, damage bigint, party jsonb, achieved_at timestamptz, is_me boolean)
language sql stable
security definer set search_path = ''
as $$
  with ranked as (
    select rank() over (order by c.damage desc) as rank,
           row_number() over (order by c.damage desc, c.achieved_at, c.owner_id) as pos,
           p.display_name as name, c.damage, c.party, c.achieved_at, c.owner_id = (select auth.uid()) as is_me
      from public."Challenge_Scores" c
      join public.profiles p on p.id = c.owner_id
     where c.area_id = p_area_id
  )
  select rank, name, damage, party, achieved_at, is_me from ranked
   where pos <= least(greatest(coalesce(p_limit, 100), 1), 500) or is_me
   order by pos
$$;
revoke execute on function public.challenge_ranking(bigint, int) from public, anon;
grant execute on function public.challenge_ranking(bigint, int) to authenticated;

-- ランキングを消す（管理者のみ。イベントの開催ごとにやり直すとき）
create function public.reset_challenge_scores(p_area_id bigint)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception '管理者だけがランキングを消せます';
  end if;
  delete from public."Challenge_Scores" where area_id = p_area_id;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.reset_challenge_scores(bigint) from public, anon;
grant execute on function public.reset_challenge_scores(bigint) to authenticated;

-- エリアの保存: ダメージチャレンジのターン数（イベントのみ）も保存する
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
    ) end,
    challenge_turns = case when p_area->>'kind' = 'event' then nullif((p_area->>'challenge_turns')::int, 0) end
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

