-- =========================================================
-- 戦闘の「逃げる」: 戦闘から逃げると、探索をあきらめる（拾ったアイテム・通貨は失う。経験値もなし）
--   Battles.status    に fled（逃げた）を追加
--   Expeditions.status に abandoned（あきらめた）を追加
-- =========================================================

alter table public."Battles" drop constraint "Battles_status_check";
alter table public."Battles" add constraint "Battles_status_check"
  check (status in ('active', 'won', 'lost', 'fled'));

alter table public."Expeditions" drop constraint "Expeditions_status_check";
alter table public."Expeditions" add constraint "Expeditions_status_check"
  check (status in ('exploring', 'cleared', 'failed', 'retreated', 'abandoned'));

-- 探索を 1 マス進める（終了状態に abandoned を追加。拾ったものは全滅と同じく失う）
create or replace function public.commit_expedition_step(
  p_expedition_id uuid,
  p_expected_position int,
  p_advance boolean,
  p_event jsonb,
  p_loot jsonb default '[]'::jsonb,
  p_recruit jsonb default null,
  p_finish text default null
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  exp record;
  area record;
  joined record;
  result jsonb := '{}'::jsonb;
  row jsonb;
  loot record;
begin
  if p_finish is not null and p_finish not in ('cleared', 'failed', 'retreated', 'abandoned') then
    raise exception '終了状態が不正です: %', p_finish;
  end if;

  select * into exp from public."Expeditions"
   where id = p_expedition_id
   for update;
  if not found then
    raise exception '探索が見つかりません';
  end if;
  if exp.status <> 'exploring' then
    raise exception 'この探索はすでに終わっています';
  end if;
  if exp.position <> p_expected_position then
    raise exception '探索の状態が変わっています。もう一度読み込んでください'
      using errcode = 'P0002';
  end if;

  -- 拾ったもの
  for row in select * from jsonb_array_elements(coalesce(p_loot, '[]'::jsonb)) loop
    insert into public."Expedition_Loot" (expedition_id, item_id, currency_code, quantity)
    values (
      p_expedition_id,
      (row->>'item_id')::bigint,
      row->>'currency_code',
      (row->>'quantity')::bigint
    );
  end loop;

  -- 仲間になったモンスター（全滅しても失われない）
  if p_recruit is not null then
    select * into joined from public.grant_monster(
      exp.owner_id,
      (p_recruit->>'species_id')::bigint,
      (p_recruit->>'level')::int,
      'explore'
    );
    result := result || jsonb_build_object(
      'recruited_monster_id', joined.monster_id,
      'recruited_in_storage', joined.in_storage
    );
  end if;

  update public."Expeditions"
     set position = position + (case when p_advance then 1 else 0 end),
         log = log || jsonb_build_array(p_event),
         status = coalesce(p_finish, status),
         ended_at = case when p_finish is not null then now() else ended_at end
   where id = p_expedition_id;

  -- 終了処理
  if p_finish in ('cleared', 'retreated') then
    for loot in
      select item_id, currency_code, sum(quantity) as quantity
        from public."Expedition_Loot"
       where expedition_id = p_expedition_id
       group by item_id, currency_code
    loop
      if loot.item_id is not null then
        perform public.grant_item(exp.owner_id, loot.item_id, loot.quantity::int);
      else
        perform public.grant_currency(exp.owner_id, loot.currency_code, loot.quantity::bigint);
      end if;
    end loop;
  end if;

  if p_finish = 'cleared' then
    select a.clear_currency_code, a.clear_amount into area
      from public."Areas" a where a.id = exp.area_id;
    if area.clear_amount > 0 then
      perform public.grant_currency(exp.owner_id, area.clear_currency_code, area.clear_amount);
    end if;
    result := result || jsonb_build_object(
      'clear_currency_code', area.clear_currency_code,
      'clear_amount', area.clear_amount
    );
  end if;

  if p_finish in ('failed', 'abandoned') then
    delete from public."Expedition_Loot" where expedition_id = p_expedition_id;
  end if;

  return result;
end;
$$;


-- 戦闘の 1 ターン分を保存する（結果に fled を追加。逃げたら探索をあきらめる）
create or replace function public.commit_battle_turn(
  p_battle_id uuid,
  p_expected_turn int,
  p_state jsonb,
  p_item_id bigint default null,
  p_result text default null,
  p_exp jsonb default '[]'::jsonb,
  p_party_state jsonb default '{}'::jsonb,
  p_recruit jsonb default null,
  p_event jsonb default null,
  p_boss boolean default false
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  b record;
  exp record;
  row jsonb;
  gained int;
  levels jsonb := '{}'::jsonb;
  step jsonb;
begin
  if p_result is not null and p_result not in ('won', 'lost', 'fled') then
    raise exception '戦闘結果が不正です: %', p_result;
  end if;

  select * into b from public."Battles" where id = p_battle_id for update;
  if not found or b.status <> 'active' then
    raise exception 'この戦闘はすでに終わっています';
  end if;
  if b.turn <> p_expected_turn then
    raise exception '戦闘の状態が変わっています。もう一度読み込んでください' using errcode = 'P0002';
  end if;

  if p_item_id is not null then
    perform public.consume_item(b.owner_id, p_item_id, 1);
  end if;

  update public."Battles"
     set state = p_state,
         turn = turn + 1,
         status = coalesce(p_result, 'active'),
         updated_at = now()
   where id = p_battle_id;

  if p_result is null then
    return '{}'::jsonb;
  end if;

  -- 経験値（探索中に逃がしたモンスターは飛ばす。逃げたときはもらえない）
  for row in select * from jsonb_array_elements(case when p_result = 'fled' then '[]'::jsonb else coalesce(p_exp, '[]'::jsonb) end) loop
    if (row->>'amount')::bigint > 0 and exists (
      select 1 from public."Player_Monsters" m where m.id = (row->>'monster_id')::uuid
    ) then
      gained := public.grant_exp((row->>'monster_id')::uuid, (row->>'amount')::bigint);
      levels := levels || jsonb_build_object(row->>'monster_id', gained);
    end if;
  end loop;

  select * into exp from public."Expeditions" where id = b.expedition_id for update;
  update public."Expeditions"
     set battle_id = null, party_state = coalesce(p_party_state, '{}'::jsonb)
   where id = b.expedition_id;

  step := public.commit_expedition_step(
    b.expedition_id,
    exp.position,
    p_result = 'won' and not p_boss,
    coalesce(p_event, '{}'::jsonb),
    '[]'::jsonb,
    case when p_result = 'won' then p_recruit else null end,
    case when p_result = 'lost' then 'failed' when p_result = 'fled' then 'abandoned' when p_boss then 'cleared' else null end
  );

  return step || jsonb_build_object('levels_gained', levels);
end;
$$;

