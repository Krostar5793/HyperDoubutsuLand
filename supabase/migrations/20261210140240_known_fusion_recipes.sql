-- =========================================================
-- 合成したことのある特別な組み合わせ（図鑑で組み合わせを見せる。まだなら親を「？？？」にする）
--   Player_Fusion_Recipes: 2 体の特別な組み合わせ（Fusion_Recipes）
--   Player_Fusion_Quad_Recipes: 4 体合成（Fusion_Quad_Recipes）
--   記録は合成のサーバー処理（src/lib/game/fusion-server.ts の performFusion）
-- =========================================================

create table public."Player_Fusion_Recipes" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  recipe_id bigint not null references public."Fusion_Recipes" (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, recipe_id)
);
alter table public."Player_Fusion_Recipes" enable row level security;
create policy "自分の合成した組み合わせを読める" on public."Player_Fusion_Recipes" for select to authenticated using (owner_id = auth.uid());
grant select on public."Player_Fusion_Recipes" to authenticated;
grant all on public."Player_Fusion_Recipes" to service_role;

create table public."Player_Fusion_Quad_Recipes" (
  owner_id uuid not null references auth.users (id) on delete cascade,
  recipe_id bigint not null references public."Fusion_Quad_Recipes" (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, recipe_id)
);
alter table public."Player_Fusion_Quad_Recipes" enable row level security;
create policy "自分の4体合成した組み合わせを読める" on public."Player_Fusion_Quad_Recipes" for select to authenticated using (owner_id = auth.uid());
grant select on public."Player_Fusion_Quad_Recipes" to authenticated;
grant all on public."Player_Fusion_Quad_Recipes" to service_role;

-- これまでの分: 持っている個体の両親と種族が 2 体の組み合わせに合えば、合成したことにする
-- （4 体合成は祖父母が残っていないので、これからの分だけ）
insert into public."Player_Fusion_Recipes" (owner_id, recipe_id)
select distinct m.owner_id, r.id
  from public."Player_Monsters" m
  join public."Fusion_Recipes" r
    on r.child_species_id = m.species_id
   and least(r.parent_a_species_id, r.parent_b_species_id) = least(m.parent_a_species_id, m.parent_b_species_id)
   and greatest(r.parent_a_species_id, r.parent_b_species_id) = greatest(m.parent_a_species_id, m.parent_b_species_id)
on conflict do nothing;
