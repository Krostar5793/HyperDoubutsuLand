-- =========================================================
-- ドロップアイテムの「通常ドロップ」「レアドロップ」（Species_Drops.rarity: normal / rare）と、
-- プレイヤーがどの種族からどのアイテムを手に入れたか（Player_Drop_Records。図鑑で見せる）
--   敵が落とした時点で記録する（そのあと全滅して持ち帰れなくても、手に入れたことにする）
-- =========================================================

alter table public."Species_Drops" add column rarity text not null default 'normal' check (rarity in ('normal', 'rare'));

create table public."Player_Drop_Records" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  species_id bigint not null references public."Monster_Species" (id) on delete cascade,
  item_id bigint not null references public."Items" (id) on delete cascade,
  first_at timestamptz not null default now(),
  primary key (owner_id, species_id, item_id)
);
alter table public."Player_Drop_Records" enable row level security;
create policy "自分のドロップの記録を読める" on public."Player_Drop_Records" for select to authenticated using (auth.uid() = owner_id);
revoke all on public."Player_Drop_Records" from anon, authenticated;
grant select on public."Player_Drop_Records" to authenticated;
grant all on public."Player_Drop_Records" to service_role;

-- 種族のドロップアイテムをまとめて置き換える（管理者のみ）。p_drops: [{item_id, chance, min_quantity, max_quantity, rarity}]
create or replace function public.set_species_drops(p_species_id bigint, p_drops jsonb)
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
    insert into public."Species_Drops" (species_id, item_id, chance, min_quantity, max_quantity, sort_order, rarity)
    values (
      p_species_id,
      (d->>'item_id')::bigint,
      (d->>'chance')::numeric,
      coalesce((d->>'min_quantity')::int, 1),
      coalesce((d->>'max_quantity')::int, coalesce((d->>'min_quantity')::int, 1)),
      n,
      coalesce(d->>'rarity', 'normal')
    );
    n := n + 1;
  end loop;
end;
$$;
