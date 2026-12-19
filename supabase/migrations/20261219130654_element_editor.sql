-- =========================================================
-- 属性エディタ（管理画面「属性」）
--   save_elements: 属性の名前の変更・追加（消すと関係するパッシブ・装備効果まで消えるので、消すことはできない）
--   save_element_matchups: 属性のすくみをまとめて保存（普通は登録しない）
--   save_element_resistances: ある属性について、種族ごとの上書きを保存（すくみどおりの種族は登録しない）
-- =========================================================

create function public.save_elements(p_elements jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  e jsonb;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  for e in select * from jsonb_array_elements(coalesce(p_elements, '[]'::jsonb)) loop
    if coalesce(trim(e->>'name'), '') = '' then
      raise exception '属性の名前を入れてください';
    end if;
    if e->>'id' is null then
      insert into public."Elements" (name) values (trim(e->>'name'));
    else
      update public."Elements" set name = trim(e->>'name') where id = (e->>'id')::bigint;
    end if;
  end loop;
end;
$$;
revoke execute on function public.save_elements(jsonb) from public, anon;
grant execute on function public.save_elements(jsonb) to authenticated;

-- p_matchups: [{ "attack": 属性id, "defense": 属性id, "level": 段階 }, ...]
create function public.save_element_matchups(p_matchups jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  delete from public."Element_Matchups" where true;
  insert into public."Element_Matchups" (attack_element_id, defense_element_id, level)
  select distinct on ((m->>'attack')::bigint, (m->>'defense')::bigint)
         (m->>'attack')::bigint, (m->>'defense')::bigint, m->>'level'
    from jsonb_array_elements(coalesce(p_matchups, '[]'::jsonb)) m
   where coalesce(m->>'level', 'normal') <> 'normal';
end;
$$;
revoke execute on function public.save_element_matchups(jsonb) from public, anon;
grant execute on function public.save_element_matchups(jsonb) to authenticated;

-- p_levels: { "種族id": 段階, ... }（ここにない種族は、すくみどおり）
create function public.save_element_resistances(p_element_id bigint, p_levels jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  delete from public."Species_Element_Resistances" where element_id = p_element_id;
  insert into public."Species_Element_Resistances" (species_id, element_id, level)
  select r.key::bigint, p_element_id, r.value #>> '{}'
    from jsonb_each(coalesce(p_levels, '{}'::jsonb)) r
   where jsonb_typeof(r.value) = 'string' and r.value #>> '{}' <> '';
end;
$$;
revoke execute on function public.save_element_resistances(bigint, jsonb) from public, anon;
grant execute on function public.save_element_resistances(bigint, jsonb) to authenticated;
