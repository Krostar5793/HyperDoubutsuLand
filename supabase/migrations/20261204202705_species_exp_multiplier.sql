-- 図鑑エディタで、種族ごとの「倒したときの経験値の倍率」（Monster_Species.exp_multiplier）を変えられるようにする
create function public.set_species_exp_multiplier(p_species_id bigint, p_multiplier numeric)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if p_multiplier is null or p_multiplier <= 0 then
    raise exception '経験値の倍率は 0 より大きくしてください';
  end if;
  update public."Monster_Species" set exp_multiplier = p_multiplier where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.set_species_exp_multiplier(bigint, numeric) from public, anon;
grant execute on function public.set_species_exp_multiplier(bigint, numeric) to authenticated;
