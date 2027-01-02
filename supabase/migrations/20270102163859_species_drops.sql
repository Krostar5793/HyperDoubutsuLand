-- =========================================================
-- 敵のドロップアイテム: 種族ごとに、倒したときに落とすアイテム・確率（%）・個数の範囲
--   探索の戦闘に勝つと、敵 1 体ごと・候補ごとに確率で判定する（ボスも）。闘技場・ダメージチャレンジでは落とさない
--   落としたアイテムは落とし物と同じく持ち歩き（Expedition_Loot）、クリア・引き返したときに受け取る（全滅・逃げたら失う）
-- =========================================================

create table public."Species_Drops" (
  id bigint generated always as identity primary key,
  species_id bigint not null references public."Monster_Species" (id) on delete cascade,
  item_id bigint not null references public."Items" (id) on delete cascade,
  chance numeric(6, 3) not null check (chance > 0 and chance <= 100),
  min_quantity int not null default 1 check (min_quantity between 1 and 999),
  max_quantity int not null default 1,
  sort_order int not null default 0,
  constraint "Species_Drops_quantity" check (max_quantity between min_quantity and 999)
);
create index "Species_Drops_species_idx" on public."Species_Drops" (species_id, sort_order);

alter table public."Species_Drops" enable row level security;
create policy "ドロップアイテムを読める" on public."Species_Drops" for select to authenticated using (true);
revoke all on public."Species_Drops" from anon, authenticated;
grant select on public."Species_Drops" to authenticated;
grant all on public."Species_Drops" to service_role;

-- 種族のドロップアイテムをまとめて置き換える（管理者のみ）。p_drops: [{item_id, chance, min_quantity, max_quantity}]
create function public.set_species_drops(p_species_id bigint, p_drops jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  d jsonb;
  n int := 0;
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if not exists (select 1 from public."Monster_Species" where id = p_species_id) then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
  if jsonb_typeof(coalesce(p_drops, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_drops, '[]'::jsonb)) > 20 then
    raise exception 'ドロップアイテムは 20 個までです';
  end if;
  delete from public."Species_Drops" where species_id = p_species_id;
  for d in select * from jsonb_array_elements(coalesce(p_drops, '[]'::jsonb)) loop
    insert into public."Species_Drops" (species_id, item_id, chance, min_quantity, max_quantity, sort_order)
    values (
      p_species_id,
      (d->>'item_id')::bigint,
      (d->>'chance')::numeric,
      coalesce((d->>'min_quantity')::int, 1),
      coalesce((d->>'max_quantity')::int, coalesce((d->>'min_quantity')::int, 1)),
      n
    );
    n := n + 1;
  end loop;
end;
$$;
revoke execute on function public.set_species_drops(bigint, jsonb) from public, anon;
grant execute on function public.set_species_drops(bigint, jsonb) to authenticated;

-- 戦闘の 1 ターンの保存: 敵が落としたアイテム（p_loot）を、拾ったものに入れられるようにする
drop function public.commit_battle_turn(uuid, int, jsonb, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, numeric);

create function public.commit_battle_turn(
  p_battle_id uuid,
  p_expected_turn int,
  p_state jsonb,
  p_item_id bigint default null,
  p_result text default null,
  p_exp jsonb default '[]'::jsonb,
  p_party_state jsonb default '{}'::jsonb,
  p_recruit jsonb default null,
  p_event jsonb default null,
  p_boss boolean default false,
  p_currency_multiplier numeric default 1,
  p_loot jsonb default '[]'::jsonb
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
    -- 敵が落としたアイテム（勝ったときだけ。落とし物と同じく、クリア・引き返したときに受け取る）
    case when p_result = 'won' then coalesce(p_loot, '[]'::jsonb) else '[]'::jsonb end,
    case when p_result = 'won' then p_recruit else null end,
    case when p_result = 'lost' then 'failed' when p_result = 'fled' then 'abandoned' when p_boss then 'cleared' else null end,
    p_currency_multiplier
  );

  return step || jsonb_build_object('levels_gained', levels);
end;
$$;


revoke execute on function public.commit_battle_turn(uuid, int, jsonb, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.commit_battle_turn(uuid, int, jsonb, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, numeric, jsonb) to service_role;
