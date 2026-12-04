-- ランクの成長倍率を保存する（管理者のみ。ランクエディタ /admin/ranks）。p_rates: { "E": 1.3, ... }
create function public.save_rank_growth_rates(p_rates jsonb)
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
  for r in select key, value from jsonb_each_text(p_rates) loop
    if r.value::numeric <= 0 then
      raise exception '成長倍率は 0 より大きくしてください（%）', r.key;
    end if;
    update public."Ranks" set growth_rate = r.value::numeric where code = r.key;
  end loop;
end;
$$;
revoke execute on function public.save_rank_growth_rates(jsonb) from public, anon;
grant execute on function public.save_rank_growth_rates(jsonb) to authenticated;
