-- 耐性の指定（element_resist / status_resist / type_resist）も、段階と同じく対象を空にできる（空ならすべての属性・状態異常・タイプ）
do $$
declare
  r record;
  d text;
begin
  for r in
    select c.oid, c.conrelid::regclass as t, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public."Skill_Passives"'::regclass, 'public."Equipment_Effects"'::regclass, 'public."Dish_Effects"'::regclass)
      and pg_get_constraintdef(c.oid) like '%WHEN ''element_resist''::text%'
  loop
    d := pg_get_constraintdef(r.oid);
    d := replace(d, 'WHEN ''element_resist''::text THEN ((element_id IS NOT NULL) AND (level IS NOT NULL))', 'WHEN ''element_resist''::text THEN (level IS NOT NULL)');
    d := replace(d, 'WHEN ''status_resist''::text THEN ((status_effect_id IS NOT NULL) AND (level IS NOT NULL) AND (level <> ''absorb''::text))', 'WHEN ''status_resist''::text THEN ((level IS NOT NULL) AND (level <> ''absorb''::text))');
    d := replace(d, 'WHEN ''type_resist''::text THEN ((skill_type_id IS NOT NULL) AND (level = ANY', 'WHEN ''type_resist''::text THEN ((level = ANY');
    execute format('alter table %s drop constraint %I, add constraint %I %s', r.t, r.conname, r.conname, d);
  end loop;
end $$;
