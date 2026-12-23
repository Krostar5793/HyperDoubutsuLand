-- ギャンブル系の特技（ダイス・スロット）
--   Skills.gamble_kind: dice / slot（null はふつうの特技）。使うと、出目・揃った絵柄で決まる特技が出る（出た特技の MP は払わない）
--   Slot_Symbols: スロットの絵柄（全体で共通。パッシブ特技で「この絵柄が増える」と指定できるように）
--   Skill_Gamble: ダイスの面（face: 出目・weight: 出やすさ・result_skill_id: 何も設定しないときの特技）/
--                 スロットのリールの絵柄（symbol_id・count: 1 本のリールに並ぶ数・result_skill_id: 揃ったときの特技）/
--                 スロットの外れ（miss: 揃わなかったときの特技の候補。weight の比率で 1 つ）
--   Skills.slot_reels・slot_speed（1 秒に進む絵柄の数）・slot_power_rate・slot_chance_rate（揃ったときの威力・付与率の %）
--   Monster_Dice_Tables: 個体ごとの「出目 → 特技」（パーティ内のモンスターが持つアクティブ特技から選ぶ）
--   パッシブ特技: dice_weight（出目の出やすさ %）・slot_symbol（絵柄がリールに増える数）・slot_speed（リールの速さ %）

create table public."Slot_Symbols" (
  id bigint generated always as identity primary key,
  name text not null,
  -- リールに出す文字（「７」「BAR」など）
  label text not null,
  color text,
  sort_order int not null default 0
);
alter table public."Slot_Symbols" enable row level security;
create policy "ログインユーザーはスロットの絵柄を読める" on public."Slot_Symbols" for select to authenticated using (true);
grant select on public."Slot_Symbols" to authenticated;

alter table public."Skills"
  add column gamble_kind text check (gamble_kind in ('dice', 'slot')),
  add column slot_reels int not null default 3 check (slot_reels between 2 and 5),
  add column slot_speed numeric not null default 6 check (slot_speed > 0 and slot_speed <= 30),
  add column slot_power_rate numeric not null default 100 check (slot_power_rate between 0 and 1000),
  add column slot_chance_rate numeric not null default 100 check (slot_chance_rate between 0 and 1000);

create table public."Skill_Gamble" (
  id bigint generated always as identity primary key,
  skill_id bigint not null references public."Skills" (id) on delete cascade,
  kind text not null check (kind in ('face', 'symbol', 'miss')),
  sort_order int not null default 0,
  face int check (face between 1 and 20),
  symbol_id bigint references public."Slot_Symbols" (id) on delete cascade,
  count int check (count between 1 and 50),
  weight numeric not null default 1 check (weight >= 0),
  result_skill_id bigint references public."Skills" (id) on delete set null,
  constraint "Skill_Gamble_params" check (
    case kind
      when 'face' then face is not null
      when 'symbol' then symbol_id is not null and count is not null
      else true
    end
  )
);
create index "Skill_Gamble_skill_idx" on public."Skill_Gamble" (skill_id);
alter table public."Skill_Gamble" enable row level security;
create policy "ギャンブル特技の設定を読める" on public."Skill_Gamble" for select to authenticated using (true);
grant select on public."Skill_Gamble" to authenticated;

create table public."Monster_Dice_Tables" (
  monster_id uuid not null references public."Player_Monsters" (id) on delete cascade,
  skill_id bigint not null references public."Skills" (id) on delete cascade,
  face int not null check (face between 1 and 20),
  result_skill_id bigint not null references public."Skills" (id) on delete cascade,
  primary key (monster_id, skill_id, face)
);
alter table public."Monster_Dice_Tables" enable row level security;
create policy "自分のモンスターのダイスの表を読める" on public."Monster_Dice_Tables" for select to authenticated
  using (exists (select 1 from public."Player_Monsters" m where m.id = monster_id and m.owner_id = auth.uid()));
grant select on public."Monster_Dice_Tables" to authenticated;

-- 個体のダイスの表を保存する（本人のモンスターだけ）。p_faces: [{ face, skill_id }]（skill_id が null の面は設定しない）
create function public.set_dice_table(p_monster_id uuid, p_skill_id bigint, p_faces jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public."Player_Monsters" where id = p_monster_id and owner_id = auth.uid()) then
    raise exception 'モンスターが見つかりません';
  end if;
  if coalesce((select gamble_kind from public."Skills" where id = p_skill_id), '') <> 'dice' then
    raise exception 'ダイスの特技ではありません';
  end if;
  delete from public."Monster_Dice_Tables" where monster_id = p_monster_id and skill_id = p_skill_id;
  insert into public."Monster_Dice_Tables" (monster_id, skill_id, face, result_skill_id)
  select distinct on (f.face) p_monster_id, p_skill_id, f.face, f.skill_id
    from jsonb_to_recordset(coalesce(p_faces, '[]'::jsonb)) as f(face int, skill_id bigint)
    join public."Skills" s on s.id = f.skill_id
   where f.skill_id is not null
     and f.face between 1 and 20
     -- 出せるのはアクティブ特技だけ（パッシブ・ギャンブルの特技は出せない）
     and s.category <> 'passive' and s.gamble_kind is null
     and exists (select 1 from public."Skill_Gamble" g where g.skill_id = p_skill_id and g.kind = 'face' and g.face = f.face);
end;
$$;
revoke execute on function public.set_dice_table(uuid, bigint, jsonb) from public, anon;
grant execute on function public.set_dice_table(uuid, bigint, jsonb) to authenticated;

-- スロットの絵柄を保存する（管理者のみ）。p_symbols: [{ id（新しいものは null）, name, label, color }]（並び順のまま）。載っていない絵柄は消す
create function public.save_slot_symbols(p_symbols jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  t record;
  keep bigint[] := '{}';
  new_id bigint;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  for t in select x.id, x.name, x.label, x.color, x.ord
      from rows from (jsonb_to_recordset(coalesce(p_symbols, '[]'::jsonb)) as (id bigint, name text, label text, color text))
      with ordinality as x(id, name, label, color, ord) loop
    if coalesce(trim(t.name), '') = '' or coalesce(trim(t.label), '') = '' then
      raise exception '絵柄の名前と、リールに出す文字を入れてください';
    end if;
    if t.id is null then
      insert into public."Slot_Symbols" (name, label, color, sort_order) values (trim(t.name), trim(t.label), nullif(t.color, ''), t.ord) returning id into new_id;
      keep := keep || new_id;
    else
      update public."Slot_Symbols" set name = trim(t.name), label = trim(t.label), color = nullif(t.color, ''), sort_order = t.ord where id = t.id;
      keep := keep || t.id;
    end if;
  end loop;
  delete from public."Slot_Symbols" where not (id = any (keep));
end;
$$;
revoke execute on function public.save_slot_symbols(jsonb) from public, anon;
grant execute on function public.save_slot_symbols(jsonb) to authenticated;

-- パッシブ特技: ダイスの出目・スロットの絵柄の指定
alter table public."Skill_Passives"
  add column dice_face int check (dice_face between 1 and 20),
  add column slot_symbol_id bigint references public."Slot_Symbols" (id) on delete cascade;
alter table public."Skill_Passives" drop constraint "Skill_Passives_effect_type_check";
alter table public."Skill_Passives" add constraint "Skill_Passives_effect_type_check" check (effect_type = any (array[
  'stat', 'element_resist', 'element_resist_step', 'status_resist', 'status_resist_step', 'type_resist', 'type_resist_step',
  'skill_mp', 'skill_power', 'skill_chance', 'exp_rate', 'perica_rate', 'multi_action', 'multi_hit', 'evasion', 'crit_rate',
  'accuracy', 'damage_taken', 'endure', 'status_damage', 'attack_status', 'counter_status', 'action_speed', 'counter',
  'element_break', 'status_break', 'type_break', 'recruit_rate', 'dice_weight', 'slot_symbol', 'slot_speed'
]));
alter table public."Skill_Passives" add constraint "Skill_Passives_gamble" check (
  case effect_type
    when 'dice_weight' then dice_face is not null and value is not null and value >= -100
    when 'slot_symbol' then slot_symbol_id is not null and value is not null and value = trunc(value) and value <> 0
    when 'slot_speed' then value is not null and value > -100
    else true
  end
);

-- 特技を保存する（p_gamble: ギャンブルの設定 { faces: [{face, weight, skill_id}], symbols: [{symbol_id, count, skill_id}], miss: [{skill_id, weight}] }。null なら変えない）
drop function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb);
create function public.save_skill(p_skill_id bigint, p_skill jsonb, p_effects jsonb, p_passives jsonb default null, p_buffs jsonb default null, p_gamble jsonb default null)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  sid bigint := p_skill_id;
  gk text;
begin
  if not public.is_admin() then
    raise exception '管理者だけが特技を編集できます';
  end if;

  if sid is null then
    insert into public."Skills" (name) values (coalesce(nullif(p_skill->>'name', ''), '新しい特技'))
    returning id into sid;
  end if;

  gk := case when coalesce(p_skill->>'category', 'attack') = 'passive' then null else nullif(p_skill->>'gamble_kind', '') end;

  update public."Skills" set
    name = coalesce(nullif(p_skill->>'name', ''), name),
    description = nullif(p_skill->>'description', ''),
    category = coalesce(p_skill->>'category', 'attack'),
    attack_stat = coalesce(p_skill->>'attack_stat', 'atk'),
    defense_stat = coalesce(p_skill->>'defense_stat', 'def'),
    power = coalesce((p_skill->>'power')::numeric, 100),
    mp_cost = coalesce((p_skill->>'mp_cost')::int, 0),
    -- ギャンブルの特技は、出た特技が相手を決める（自分に使う）
    target = case when gk is not null then 'self' else coalesce(p_skill->>'target', 'enemy') end,
    accuracy = coalesce((p_skill->>'accuracy')::numeric, 100),
    element_id = (p_skill->>'element_id')::bigint,
    slot_cost = coalesce((p_skill->>'slot_cost')::int, 1),
    hits_min = coalesce((p_skill->>'hits_min')::int, 1),
    hits_max = coalesce((p_skill->>'hits_max')::int, coalesce((p_skill->>'hits_min')::int, 1)),
    hits_chance = coalesce((p_skill->>'hits_chance')::numeric, 0),
    hits_only = coalesce((p_skill->>'hits_only')::boolean, false),
    crit_rate = (p_skill->>'crit_rate')::numeric,
    skill_type_id = (p_skill->>'skill_type_id')::bigint,
    self_faint = coalesce((p_skill->>'self_faint')::boolean, false),
    self_hp_percent = nullif((p_skill->>'self_hp_percent')::numeric, 0),
    self_condition = coalesce(nullif(p_skill->>'self_condition', ''), 'always'),
    drain_percent = nullif((p_skill->>'drain_percent')::numeric, 0),
    stat_curve = case
      when jsonb_typeof(p_skill->'stat_curve') = 'array' and jsonb_array_length(p_skill->'stat_curve') > 0 then p_skill->'stat_curve'
    end,
    -- HP・MP のときだけ使う
    stat_ref_percent = case
      when coalesce(p_skill->>'attack_stat', 'atk') in ('hp', 'mp') then nullif((p_skill->>'stat_ref_percent')::numeric, 0)
    end,
    -- 攻撃・補助の特技だけ
    ignore_substitute = coalesce(p_skill->>'category', 'attack') in ('attack', 'support') and coalesce((p_skill->>'ignore_substitute')::boolean, false),
    speed_mod = nullif((p_skill->>'speed_mod')::int, 0),
    status_bonus = case
      when jsonb_typeof(p_skill->'status_bonus') = 'array' and jsonb_array_length(p_skill->'status_bonus') > 0 then p_skill->'status_bonus'
    end,
    gamble_kind = gk,
    slot_reels = coalesce((p_skill->>'slot_reels')::int, 3),
    slot_speed = coalesce((p_skill->>'slot_speed')::numeric, 6),
    slot_power_rate = coalesce((p_skill->>'slot_power_rate')::numeric, 100),
    slot_chance_rate = coalesce((p_skill->>'slot_chance_rate')::numeric, 100)
  where id = sid;
  if not found then
    raise exception '特技が見つかりません';
  end if;

  delete from public."Skill_Effects" where skill_id = sid;
  insert into public."Skill_Effects" (skill_id, status_effect_id, chance, to_self)
  select distinct on (e.status_effect_id, coalesce(e.to_self, false)) sid, e.status_effect_id, coalesce(e.chance, 100), coalesce(e.to_self, false)
    from jsonb_to_recordset(coalesce(p_effects, '[]'::jsonb)) as e(status_effect_id bigint, chance numeric, to_self boolean);

  -- パッシブ特技の効果（p_passives が null なら変えない）
  if p_passives is not null then
    delete from public."Skill_Passives" where skill_id = sid;
    insert into public."Skill_Passives" (
      skill_id, sort_order, effect_type, stat, mode, value, element_id, status_effect_id, level,
      target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, dice_face, slot_symbol_id
    )
    select sid, (s.ord - 1)::int, s.effect_type, s.stat, coalesce(s.mode, 'percent'), s.value, s.element_id, s.status_effect_id, s.level,
           s.target_skill_id, s.target_element_id, s.target_category, s.min_count, s.max_count, s.skill_type_id, s.chance, s.dice_face, s.slot_symbol_id
      from rows from (jsonb_to_recordset(p_passives) as (
        effect_type text, stat text, mode text, value numeric, element_id bigint, status_effect_id bigint, level text,
        target_skill_id bigint, target_element_id bigint, target_category text, min_count int, max_count int, skill_type_id bigint, chance numeric,
        dice_face int, slot_symbol_id bigint
      )) with ordinality as s(effect_type, stat, mode, value, element_id, status_effect_id, level, target_skill_id, target_element_id, target_category, min_count, max_count, skill_type_id, chance, dice_face, slot_symbol_id, ord);
  end if;
  -- ステータスアップ・デバフ解除（p_buffs が null なら変えない）
  if p_buffs is not null then
    delete from public."Skill_Buffs" where skill_id = sid;
    insert into public."Skill_Buffs" (skill_id, sort_order, kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, to_self)
    select sid, (b.ord - 1)::int, b.kind, b.stat, b.stats, b.status_ids, b.percent, b.turns_min, b.turns_max, coalesce(b.chance, 100), coalesce(b.to_self, false)
      from rows from (jsonb_to_recordset(p_buffs) as (
        kind text, stat text, stats text[], status_ids bigint[], percent numeric, turns_min int, turns_max int, chance numeric, to_self boolean
      )) with ordinality as b(kind, stat, stats, status_ids, percent, turns_min, turns_max, chance, to_self, ord);
  end if;
  -- ギャンブルの設定（p_gamble が null なら変えない。ギャンブルの特技でなければ消す）
  if gk is null then
    delete from public."Skill_Gamble" where skill_id = sid;
  elsif p_gamble is not null then
    delete from public."Skill_Gamble" where skill_id = sid;
    if gk = 'dice' then
      insert into public."Skill_Gamble" (skill_id, kind, sort_order, face, weight, result_skill_id)
      select sid, 'face', f.face, f.face, greatest(0, coalesce(f.weight, 1)), f.skill_id
        from (select distinct on (x.face) x.* from jsonb_to_recordset(coalesce(p_gamble->'faces', '[]'::jsonb)) as x(face int, weight numeric, skill_id bigint) order by x.face) f
       where f.face between 1 and 20;
    else
      insert into public."Skill_Gamble" (skill_id, kind, sort_order, symbol_id, count, result_skill_id)
      select sid, 'symbol', (s.ord - 1)::int, s.symbol_id, least(50, greatest(1, coalesce(s.count, 1))), s.skill_id
        from rows from (jsonb_to_recordset(coalesce(p_gamble->'symbols', '[]'::jsonb)) as (symbol_id bigint, count int, skill_id bigint))
        with ordinality as s(symbol_id, count, skill_id, ord)
       where s.symbol_id is not null;
      insert into public."Skill_Gamble" (skill_id, kind, sort_order, weight, result_skill_id)
      select sid, 'miss', (m.ord - 1)::int, greatest(0, coalesce(m.weight, 1)), m.skill_id
        from rows from (jsonb_to_recordset(coalesce(p_gamble->'miss', '[]'::jsonb)) as (skill_id bigint, weight numeric))
        with ordinality as m(skill_id, weight, ord)
       where m.skill_id is not null;
    end if;
  end if;
  -- ギャンブルの特技から出る特技に、ギャンブルの特技・パッシブ特技は使えない
  if exists (
    select 1 from public."Skill_Gamble" g join public."Skills" r on r.id = g.result_skill_id
     where g.skill_id = sid and (r.gamble_kind is not null or r.category = 'passive')
  ) then
    raise exception 'ダイス・スロットから出る特技に、ダイス・スロットやパッシブの特技は選べません';
  end if;
  -- パッシブ特技は追加効果（状態異常の付与・ステータスアップなど）を持たない
  if (select category from public."Skills" where id = sid) = 'passive' then
    delete from public."Skill_Effects" where skill_id = sid;
    delete from public."Skill_Buffs" where skill_id = sid;
    update public."Skills" set self_faint = false, self_hp_percent = null, self_condition = 'always', drain_percent = null, stat_curve = null, status_bonus = null, stat_ref_percent = null, speed_mod = null where id = sid;
  end if;

  return sid;
end;
$$;
revoke execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_skill(bigint, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;
