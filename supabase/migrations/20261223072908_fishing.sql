-- 釣りのミニゲーム
--   ・釣りの候補ごとの難しさ（1〜5。3 以上はファイトあり。src/lib/game/fishing.ts の FISH_LEVELS）
--   ・釣りの最中の状態（Expedition_Fishing。サーバーだけが読める）: 何がかかったか・難しさ・乱数の種・ウキが沈む時刻・合わせた時刻
--   ・Areas.fishing_miss_rate は使わなくなった（失敗はミニゲームで決まる）
alter table public."Area_Event_Loot"
  add column difficulty int not null default 1 check (difficulty between 1 and 5);

-- 何がかかったかは、釣り上げるまでプレイヤーに見せない（ポリシーなし = サーバーだけ）
create table public."Expedition_Fishing" (
  expedition_id uuid primary key references public."Expeditions" (id) on delete cascade,
  at int not null,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public."Expedition_Fishing" enable row level security;
revoke all on public."Expedition_Fishing" from anon, authenticated;
grant all on public."Expedition_Fishing" to service_role;

do $$
declare
  src text := pg_get_functiondef('public.save_area_routes'::regproc);
  a text := 'insert into public."Area_Event_Loot" (area_id, route_id, kind, item_id, currency_code, weight, min_quantity, max_quantity)
    select p_area_id, rid, x.kind, x.item_id, x.currency_code, x.weight, x.min_quantity, x.max_quantity
      from jsonb_to_recordset(coalesce(r.value->''loot'', ''[]''::jsonb))
        as x(kind text, item_id bigint, currency_code text, weight numeric, min_quantity int, max_quantity int)';
  b text := 'insert into public."Area_Event_Loot" (area_id, route_id, kind, item_id, currency_code, weight, min_quantity, max_quantity, difficulty)
    select p_area_id, rid, x.kind, x.item_id, x.currency_code, x.weight, x.min_quantity, x.max_quantity, least(5, greatest(1, coalesce(x.difficulty, 1)))
      from jsonb_to_recordset(coalesce(r.value->''loot'', ''[]''::jsonb))
        as x(kind text, item_id bigint, currency_code text, weight numeric, min_quantity int, max_quantity int, difficulty int)';
begin
  if position(a in src) = 0 then
    raise exception 'save_area_routes の釣り・採取の部分が見つかりません';
  end if;
  execute replace(src, a, b);
end $$;
