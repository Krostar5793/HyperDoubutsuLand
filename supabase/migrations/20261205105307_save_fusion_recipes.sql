-- 合成エディタ（/admin/fusion）: 特別な組み合わせと、通常の合成で生まれるか（fusion_selectable）を保存する（管理者のみ）
--   p_recipes   : [{ parent_a_species_id, parent_b_species_id, child_species_id, note }]（全部置き換える。重なりは 1 つにまとめる）
--   p_selectable: { "種族id": true / false }
create function public.save_fusion_recipes(p_recipes jsonb, p_selectable jsonb)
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
  delete from public."Fusion_Recipes" where true;
  insert into public."Fusion_Recipes" (parent_a_species_id, parent_b_species_id, child_species_id, note)
  select distinct on (least(x.a, x.b), greatest(x.a, x.b), x.c) x.a, x.b, x.c, nullif(x.note, '')
    from jsonb_to_recordset(coalesce(p_recipes, '[]'::jsonb)) as x(a bigint, b bigint, c bigint, note text);
  for r in select key, value from jsonb_each(coalesce(p_selectable, '{}'::jsonb)) loop
    update public."Monster_Species" set fusion_selectable = (r.value #>> '{}')::boolean where id = r.key::bigint;
  end loop;
end;
$$;
revoke execute on function public.save_fusion_recipes(jsonb, jsonb) from public, anon;
grant execute on function public.save_fusion_recipes(jsonb, jsonb) to authenticated;
