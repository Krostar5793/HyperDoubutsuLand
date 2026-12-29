-- ヘルプのエディタ: Guide_Pages をまとめて保存する（管理者のみ）
-- チュートリアルが使うガイド（intro / explore / starter / loot / battle / recruit / party / finish）は消せない（文章は変えられる）
create function public.save_help_pages(p_pages jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  r jsonb;
  k text;
  keep text[] := '{}';
  ord int := 0;
  protected constant text[] := array['intro', 'explore', 'starter', 'loot', 'battle', 'recruit', 'party', 'finish'];
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  for r in select * from jsonb_array_elements(coalesce(p_pages, '[]'::jsonb)) loop
    ord := ord + 1;
    if trim(coalesce(r->>'title', '')) = '' then
      raise exception '% 番目の項目の見出しを入れてください', ord;
    end if;
    k := nullif(r->>'key', '');
    if k is null or not exists (select 1 from public."Guide_Pages" where key = k) then
      k := 'help_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
      insert into public."Guide_Pages" (key, title, body, sort_order, show_in_help)
      values (k, trim(r->>'title'), coalesce(r->>'body', ''), ord, coalesce((r->>'show_in_help')::boolean, true));
    else
      update public."Guide_Pages" set title = trim(r->>'title'), body = coalesce(r->>'body', ''), sort_order = ord,
             show_in_help = coalesce((r->>'show_in_help')::boolean, true)
       where key = k;
    end if;
    keep := keep || k;
  end loop;
  if exists (select 1 from public."Guide_Pages" where key = any (protected) and not (key = any (keep))) then
    raise exception 'チュートリアルで使うガイドは消せません（ヘルプに出さないようにはできます）';
  end if;
  delete from public."Guide_Pages" where not (key = any (keep));
end;
$$;
revoke execute on function public.save_help_pages(jsonb) from public, anon;
grant execute on function public.save_help_pages(jsonb) to authenticated;
