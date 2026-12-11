-- 合成エディタの保存で、特別な組み合わせ・4体合成を全部消して作り直していたため、
-- id が変わって「合成したことのある組み合わせ」（Player_Fusion_Recipes / Player_Fusion_Quad_Recipes）も消えていた。
-- 同じ組み合わせ（順番違いも同じ）・同じ子の行は残し（メモだけ書き換える）、なくなったものだけ消して、新しいものだけ足す。
create or replace function public.save_fusion_recipes(p_recipes jsonb, p_selectable jsonb, p_quad jsonb default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  r record;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;

  -- 2 体の特別な組み合わせ（key: 小さい親-大きい親-子）
  drop table if exists pg_temp.new_recipes;
  create temp table new_recipes as
  select distinct on (least(x.a, x.b), greatest(x.a, x.b), x.c)
         x.a, x.b, x.c, nullif(x.note, '') as note,
         least(x.a, x.b) as lo, greatest(x.a, x.b) as hi
    from jsonb_to_recordset(coalesce(p_recipes, '[]'::jsonb)) as x(a bigint, b bigint, c bigint, note text);

  delete from public."Fusion_Recipes" f
   where not exists (
     select 1 from new_recipes n
      where n.lo = least(f.parent_a_species_id, f.parent_b_species_id)
        and n.hi = greatest(f.parent_a_species_id, f.parent_b_species_id)
        and n.c = f.child_species_id);
  update public."Fusion_Recipes" f set note = n.note
    from new_recipes n
   where n.lo = least(f.parent_a_species_id, f.parent_b_species_id)
     and n.hi = greatest(f.parent_a_species_id, f.parent_b_species_id)
     and n.c = f.child_species_id;
  insert into public."Fusion_Recipes" (parent_a_species_id, parent_b_species_id, child_species_id, note)
  select n.a, n.b, n.c, n.note from new_recipes n
   where not exists (
     select 1 from public."Fusion_Recipes" f
      where n.lo = least(f.parent_a_species_id, f.parent_b_species_id)
        and n.hi = greatest(f.parent_a_species_id, f.parent_b_species_id)
        and n.c = f.child_species_id);

  for r in select key, value from jsonb_each(coalesce(p_selectable, '{}'::jsonb)) loop
    update public."Monster_Species" set fusion_selectable = (r.value #>> '{}')::boolean where id = r.key::bigint;
  end loop;

  -- 4体合成（key: 2 組の祖父母の組み合わせ（順番なし）-子）
  if p_quad is not null then
    drop table if exists pg_temp.new_quads;
    create temp table new_quads as
    select distinct on (least(ka, kb), greatest(ka, kb), q.c)
           q.a1, q.a2, q.b1, q.b2, q.c, nullif(q.note, '') as note, least(ka, kb) || '|' || greatest(ka, kb) as k
      from (
        select x.*,
               least(x.a1, x.a2)::text || '-' || greatest(x.a1, x.a2)::text as ka,
               least(x.b1, x.b2)::text || '-' || greatest(x.b1, x.b2)::text as kb
          from jsonb_to_recordset(p_quad) as x(a1 bigint, a2 bigint, b1 bigint, b2 bigint, c bigint, note text)
      ) q;

    drop table if exists pg_temp.old_quads;
    create temp table old_quads as
    select f.id, f.child_species_id as c,
           least(ka, kb) || '|' || greatest(ka, kb) as k
      from (
        select f.*,
               least(f.a1_species_id, f.a2_species_id)::text || '-' || greatest(f.a1_species_id, f.a2_species_id)::text as ka,
               least(f.b1_species_id, f.b2_species_id)::text || '-' || greatest(f.b1_species_id, f.b2_species_id)::text as kb
          from public."Fusion_Quad_Recipes" f
      ) f;

    delete from public."Fusion_Quad_Recipes" f
     using old_quads o
     where o.id = f.id and not exists (select 1 from new_quads n where n.k = o.k and n.c = o.c);
    update public."Fusion_Quad_Recipes" f set note = n.note
      from old_quads o join new_quads n on n.k = o.k and n.c = o.c
     where o.id = f.id;
    insert into public."Fusion_Quad_Recipes" (a1_species_id, a2_species_id, b1_species_id, b2_species_id, child_species_id, note)
    select n.a1, n.a2, n.b1, n.b2, n.c, n.note from new_quads n
     where not exists (select 1 from old_quads o where o.k = n.k and o.c = n.c);
    drop table pg_temp.new_quads, pg_temp.old_quads;
  end if;
  drop table pg_temp.new_recipes;
end;
$$;
revoke execute on function public.save_fusion_recipes(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_fusion_recipes(jsonb, jsonb, jsonb) to authenticated;

-- 消えてしまった 2 体の組み合わせの記録を、持っている個体の両親から戻す（4 体合成は祖父母が残っていないので戻せない）
insert into public."Player_Fusion_Recipes" (owner_id, recipe_id)
select distinct m.owner_id, r.id
  from public."Player_Monsters" m
  join public."Fusion_Recipes" r
    on r.child_species_id = m.species_id
   and least(r.parent_a_species_id, r.parent_b_species_id) = least(m.parent_a_species_id, m.parent_b_species_id)
   and greatest(r.parent_a_species_id, r.parent_b_species_id) = greatest(m.parent_a_species_id, m.parent_b_species_id)
on conflict do nothing;
