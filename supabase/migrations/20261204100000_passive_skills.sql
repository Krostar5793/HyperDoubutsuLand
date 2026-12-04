-- =========================================================
-- パッシブ特技: 持っているだけで効く特技（Skills.category = passive。特技の枠を使う）
--   効果は Skill_Passives に 1 行ずつ（1 つの特技に何個でも）:
--     stat          : ステータスが変わる       stat, mode（percent: % / fixed: 値）, value（マイナスも可）
--     element_resist: 属性への耐性が変わる     element_id, level（耐性段階）
--     status_resist : 状態異常への耐性が変わる status_effect_id, level（吸収は不可）
--     skill_mp      : 特技の消費 MP が減る     mode（percent: % 減 / fixed: 値だけ減）, value, 対象
--     skill_power   : 特技の威力（ダメージ・回復量）が上がる  value（%）, 対象
--     skill_chance  : 特技の追加効果の付与率が上がる          value（ポイント。30% → 30 + value%）, 対象
--     exp_rate      : 持っているモンスターが得る経験値が増える value（%）
--     perica_rate   : パーティ（バトル・スタンバイ）の誰かが持っていれば、探索で得るペリーカが増える value（%）
--   対象（skill_mp / skill_power / skill_chance）: target_skill_id（特技 1 つ）/ target_element_id（属性）/
--     target_category（攻撃・回復・効果のみ）のどれか 1 つ。どれもなければすべての特技
-- =========================================================

alter table public."Skills" drop constraint "Skills_category_check";
alter table public."Skills" add constraint "Skills_category_check"
  check (category in ('attack', 'heal', 'support', 'passive'));

create table public."Skill_Passives" (
  id bigint generated always as identity primary key,
  skill_id bigint not null references public."Skills" (id) on delete cascade,
  sort_order int not null default 0,
  effect_type text not null check (effect_type in (
    'stat', 'element_resist', 'status_resist', 'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate'
  )),
  stat text check (stat in ('hp', 'mp', 'atk', 'def', 'int', 'spd')),
  mode text not null default 'percent' check (mode in ('percent', 'fixed')),
  value numeric,
  element_id bigint references public."Elements" (id) on delete cascade,
  status_effect_id bigint references public."Status_Effects" (id) on delete cascade,
  level text references public."Resistance_Levels" (code),
  target_skill_id bigint references public."Skills" (id) on delete cascade,
  target_element_id bigint references public."Elements" (id) on delete cascade,
  target_category text check (target_category in ('attack', 'heal', 'support')),
  constraint "Skill_Passives_params" check (
    case effect_type
      when 'stat' then stat is not null and value is not null
      when 'element_resist' then element_id is not null and level is not null
      when 'status_resist' then status_effect_id is not null and level is not null and level <> 'absorb'
      else value is not null
    end
  ),
  -- 対象は 1 つまで
  constraint "Skill_Passives_one_target" check (
    (target_skill_id is not null)::int + (target_element_id is not null)::int + (target_category is not null)::int <= 1
  )
);
create index "Skill_Passives_skill_idx" on public."Skill_Passives" (skill_id);

alter table public."Skill_Passives" enable row level security;
create policy "ログインユーザーはパッシブ特技の効果を読める"
  on public."Skill_Passives" for select to authenticated using (true);
grant select on public."Skill_Passives" to authenticated;
grant all on public."Skill_Passives" to service_role;

-- 特技を保存する（パッシブ特技の効果も）
drop function public.save_skill(bigint, jsonb, jsonb);
create function public.save_skill(p_skill_id bigint, p_skill jsonb, p_effects jsonb, p_passives jsonb default null)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  sid bigint := p_skill_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけが特技を編集できます';
  end if;

  if sid is null then
    insert into public."Skills" (name) values (coalesce(nullif(p_skill->>'name', ''), '新しい特技'))
    returning id into sid;
  end if;

  update public."Skills" set
    name = coalesce(nullif(p_skill->>'name', ''), name),
    description = nullif(p_skill->>'description', ''),
    category = coalesce(p_skill->>'category', 'attack'),
    attack_stat = coalesce(p_skill->>'attack_stat', 'atk'),
    defense_stat = coalesce(p_skill->>'defense_stat', 'def'),
    power = coalesce((p_skill->>'power')::numeric, 100),
    mp_cost = coalesce((p_skill->>'mp_cost')::int, 0),
    target = coalesce(p_skill->>'target', 'enemy'),
    accuracy = coalesce((p_skill->>'accuracy')::numeric, 100),
    element_id = (p_skill->>'element_id')::bigint,
    slot_cost = coalesce((p_skill->>'slot_cost')::int, 1)
  where id = sid;
  if not found then
    raise exception '特技が見つかりません';
  end if;

  delete from public."Skill_Effects" where skill_id = sid;
  insert into public."Skill_Effects" (skill_id, status_effect_id, chance)
  select sid, e.status_effect_id, coalesce(e.chance, 100)
    from jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as e(status_effect_id bigint, chance numeric);

  -- パッシブ特技の効果（p_passives が null なら変えない）
  if p_passives is not null then
    delete from public."Skill_Passives" where skill_id = sid;
    insert into public."Skill_Passives" (
      skill_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
      target_skill_id, target_element_id, target_category
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, ord);
  end if;
  -- パッシブ特技は追加効果（状態異常の付与）を持たない
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
  end if;

  return sid;
end;
$$;


revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb) to authenticated;

-- 探索の 1 マス・戦闘の 1 ターンの保存: クリア報酬にペリーカの倍率をかけられるようにする
drop function public.commit_battle_turn(uuid, int, jsonb, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean);
drop function public.commit_expedition_step(uuid, int, boolean, jsonb, jsonb, jsonb, text);

create function public.commit_expedition_step(
  p_expedition_id uuid,
  p_expected_position int,
  p_advance boolean,
  p_event jsonb,
  p_loot jsonb default '[]'::jsonb,
  p_recruit jsonb default null,
  p_finish text default null,
  p_currency_multiplier numeric default 1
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

  -- 拾ったもの（宝箱の中身は Treasure_Chests に入れて、クリアするまで持ち歩く）
  for row in select * from jsonb_array_elements(coalesce(p_loot, '[]'::jsonb)) loop
    if row->>'source' = 'chest' then
      insert into public."Treasure_Chests" (owner_id, expedition_id, area_id, item_id, currency_code, quantity)
      values (
        exp.owner_id,
        p_expedition_id,
        exp.area_id,
        (row->>'item_id')::bigint,
        row->>'currency_code',
        (row->>'quantity')::bigint
      );
    else
      insert into public."Expedition_Loot" (expedition_id, item_id, currency_code, quantity)
      values (
        p_expedition_id,
        (row->>'item_id')::bigint,
        row->>'currency_code',
        (row->>'quantity')::bigint
      );
    end if;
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
    -- ペリーカが増えるパッシブ特技の倍率（サーバーがパーティから計算して渡す）
    area.clear_amount := floor(area.clear_amount * greatest(coalesce(p_currency_multiplier, 1), 0));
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

  -- 宝箱: クリアしたら「未開封」として受け取る。引き返す・全滅・逃げたときは失う
  if p_finish = 'cleared' then
    update public."Treasure_Chests" set status = 'unopened'
     where expedition_id = p_expedition_id and status = 'carried';
  elsif p_finish is not null then
    delete from public."Treasure_Chests" where expedition_id = p_expedition_id and status = 'carried';
  end if;

  return result;
end;
$$;



revoke execute on function public.commit_expedition_step(uuid, int, boolean, jsonb, jsonb, jsonb, text, numeric) from public, anon, authenticated;
grant execute on function public.commit_expedition_step(uuid, int, boolean, jsonb, jsonb, jsonb, text, numeric) to service_role;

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
  p_currency_multiplier numeric default 1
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
    case when p_result = 'lost' then 'failed' when p_result = 'fled' then 'abandoned' when p_boss then 'cleared' else null end,
    p_currency_multiplier
  );

  return step || jsonb_build_object('levels_gained', levels);
end;
$$;


revoke execute on function public.commit_battle_turn(uuid, int, jsonb, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, numeric) from public, anon, authenticated;
grant execute on function public.commit_battle_turn(uuid, int, jsonb, bigint, text, jsonb, jsonb, jsonb, jsonb, boolean, numeric) to service_role;
