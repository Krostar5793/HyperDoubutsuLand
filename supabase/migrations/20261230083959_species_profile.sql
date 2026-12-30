-- 図鑑の編集: 名前・ランクに加えて、属性と説明文も変えられるようにする
drop function public.update_species_profile(bigint, text, text);

create function public.update_species_profile(p_species_id bigint, p_name text, p_rank text, p_element_id bigint, p_description text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが変更できます';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception '名前を入れてください';
  end if;
  if p_rank is not null and not exists (select 1 from public."Ranks" where code = p_rank) then
    raise exception 'ランク「%」がありません', p_rank;
  end if;
  if p_element_id is not null and not exists (select 1 from public."Elements" where id = p_element_id) then
    raise exception '属性が見つかりません';
  end if;
  if length(coalesce(p_description, '')) > 1000 then
    raise exception '説明文は 1000 文字までにしてください';
  end if;
  update public."Monster_Species"
     set name = trim(p_name), rank = p_rank, element_id = p_element_id, description = nullif(trim(coalesce(p_description, '')), '')
   where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.update_species_profile(bigint, text, text, bigint, text) from public, anon;
grant execute on function public.update_species_profile(bigint, text, text, bigint, text) to authenticated;
