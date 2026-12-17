-- =========================================================
-- 画像の軽量化（管理画面の「画像を軽くする」）
--   admin_image_usage: 使われている画像（Images バケット）と、その大きさ
--   admin_replace_image_path: ある画像のパスを、別のパス（軽くした画像）に、使っている場所すべてで差し替える
--   元の画像ファイルは消さない（バックアップとして Storage に残る）
-- =========================================================

create function public.admin_image_usage()
returns table (path text, bytes bigint, uses int)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  return query
  with used as (
    select image_path p from public."Monster_Species" where image_path is not null
    union all select image_path from public."Character_Portraits" where image_path is not null
    union all select image_path from public."Items" where image_path is not null
    union all select image_path from public."Equipments" where image_path is not null
    union all select image_path from public."Status_Icons" where image_path is not null
    union all select image_path from public."Areas" where image_path is not null
    union all select background_image_path from public."UI_Screens" where background_image_path is not null
    union all select props->>'imagePath' from public."UI_Elements" where props->>'imagePath' is not null
    union all select species_egg_image_path from public."House_Settings" where species_egg_image_path is not null
  )
  select u.p, (o.metadata->>'size')::bigint, count(*)::int
    from used u
    left join storage.objects o on o.bucket_id = 'Images' and o.name = u.p
   group by u.p, o.metadata->>'size'
   order by 2 desc nulls last;
end;
$$;
revoke execute on function public.admin_image_usage() from public, anon;
grant execute on function public.admin_image_usage() to authenticated;

create function public.admin_replace_image_path(p_old text, p_new text)
returns int
language plpgsql
security definer set search_path = ''
as $$
declare
  n int := 0;
  c int;
begin
  if not public.is_admin() then
    raise exception '管理者だけが使えます';
  end if;
  if coalesce(p_old, '') = '' or coalesce(p_new, '') = '' or p_old = p_new then
    raise exception 'パスが不正です';
  end if;
  if split_part(p_old, '/', 1) <> split_part(p_new, '/', 1) then
    raise exception '同じフォルダの画像にだけ差し替えられます';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'Images' and name = p_new) then
    raise exception '差し替え先の画像がありません: %', p_new;
  end if;
  update public."Monster_Species" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Character_Portraits" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Items" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Equipments" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Status_Icons" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."Areas" set image_path = p_new where image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."UI_Screens" set background_image_path = p_new where background_image_path = p_old; get diagnostics c = row_count; n := n + c;
  update public."UI_Elements" set props = jsonb_set(props, '{imagePath}', to_jsonb(p_new)) where props->>'imagePath' = p_old; get diagnostics c = row_count; n := n + c;
  update public."House_Settings" set species_egg_image_path = p_new where species_egg_image_path = p_old; get diagnostics c = row_count; n := n + c;
  return n;
end;
$$;
revoke execute on function public.admin_replace_image_path(text, text) from public, anon;
grant execute on function public.admin_replace_image_path(text, text) to authenticated;
