-- スロットの絵柄を画像でも設定できるようにする（画像があればリールに画像を出す。文字は戦闘ログと、画像がないときに使う）
alter table public."Slot_Symbols" add column image_path text;

create or replace function public.save_slot_symbols(p_symbols jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  t record;
  keep bigint[] := '{}';
  new_id bigint;
begin
  if not public.is_admin() then
    raise exception '管理者だけが編集できます';
  end if;
  for t in select x.id, x.name, x.label, x.color, x.image_path, x.ord
      from rows from (jsonb_to_recordset(coalesce(p_symbols, '[]'::jsonb)) as (id bigint, name text, label text, color text, image_path text))
      with ordinality as x(id, name, label, color, image_path, ord) loop
    if coalesce(trim(t.name), '') = '' or coalesce(trim(t.label), '') = '' then
      raise exception '絵柄の名前と、リールに出す文字を入れてください';
    end if;
    if t.id is null then
      insert into public."Slot_Symbols" (name, label, color, image_path, sort_order)
      values (trim(t.name), trim(t.label), nullif(t.color, ''), nullif(t.image_path, ''), t.ord) returning id into new_id;
      keep := keep || new_id;
    else
      update public."Slot_Symbols"
         set name = trim(t.name), label = trim(t.label), color = nullif(t.color, ''), image_path = nullif(t.image_path, ''), sort_order = t.ord
       where id = t.id;
      keep := keep || t.id;
    end if;
  end loop;
  delete from public."Slot_Symbols" where not (id = any (keep));
end;
$$;
revoke execute on function public.save_slot_symbols(jsonb) from public, anon;
grant execute on function public.save_slot_symbols(jsonb) to authenticated;
