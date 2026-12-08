-- 図鑑のステータス（初期値）を変える（管理者のみ）
--   p_stats: { hp, mp, atk, def, int, spd }（0 以上の整数。HP は 1 以上）
create function public.set_species_stats(p_species_id bigint, p_stats jsonb)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  k text;
  v numeric;
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  foreach k in array array['hp', 'mp', 'atk', 'def', 'int', 'spd'] loop
    v := (p_stats->>k)::numeric;
    if v is null or v < 0 or (k = 'hp' and v < 1) or v <> trunc(v) or v > 99999 then
      raise exception 'ステータスは 0〜99999 の整数にしてください（HP は 1 以上）';
    end if;
  end loop;
  update public."Monster_Species" set
    hp = (p_stats->>'hp')::bigint,
    mp = (p_stats->>'mp')::bigint,
    atk = (p_stats->>'atk')::bigint,
    def = (p_stats->>'def')::bigint,
    int = (p_stats->>'int')::bigint,
    spd = (p_stats->>'spd')::bigint
  where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.set_species_stats(bigint, jsonb) from public, anon;
grant execute on function public.set_species_stats(bigint, jsonb) to authenticated;
