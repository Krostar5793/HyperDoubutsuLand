-- =========================================================
-- 状態異常エディタ: 状態異常（Status_Effects）と、種族ごとの耐性（Species_Status_Resistances）を保存する（管理者のみ）
-- =========================================================

-- 状態異常を保存する。p_id が null なら新しく作る。戻り値: 状態異常の id
--   p_effect     : { name, description, effect_type, stat, stages }
--   p_resistances: [{ species_id, level }]（普通 'normal' のものは保存しない＝設定なし）
create function public.save_status_effect(p_id bigint, p_effect jsonb, p_resistances jsonb)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  eid bigint := p_id;
begin
  if not public.is_admin() then
    raise exception '管理者だけが状態異常を編集できます';
  end if;
  if coalesce(trim(p_effect->>'name'), '') = '' then
    raise exception '名前を入れてください';
  end if;

  if eid is null then
    insert into public."Status_Effects" (name, effect_type, stat, stages)
    values (trim(p_effect->>'name'),
            coalesce(p_effect->>'effect_type', 'stat_down'),
            p_effect->>'stat',
            coalesce((p_effect->>'stages')::int, 1))
    returning id into eid;
  end if;

  update public."Status_Effects" set
    name = trim(p_effect->>'name'),
    description = nullif(p_effect->>'description', ''),
    effect_type = coalesce(p_effect->>'effect_type', 'stat_down'),
    stat = p_effect->>'stat',
    stages = coalesce((p_effect->>'stages')::int, 1)
  where id = eid;
  if not found then
    raise exception '状態異常が見つかりません';
  end if;

  delete from public."Species_Status_Resistances" where status_effect_id = eid;
  insert into public."Species_Status_Resistances" (species_id, status_effect_id, level)
  select r.species_id, eid, r.level
    from jsonb_to_recordset(coalesce(p_resistances, '[]'::jsonb)) as r(species_id bigint, level text)
   where r.level is not null and r.level <> 'normal';

  return eid;
end;
$$;

-- 状態異常を削除する（特技の追加効果・種族の耐性からも外れる）
create function public.delete_status_effect(p_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが状態異常を削除できます';
  end if;
  delete from public."Status_Effects" where id = p_id;
end;
$$;

revoke execute on function public.save_status_effect(bigint, jsonb, jsonb) from public, anon;
revoke execute on function public.delete_status_effect(bigint) from public, anon;
grant execute on function public.save_status_effect(bigint, jsonb, jsonb) to authenticated;
grant execute on function public.delete_status_effect(bigint) to authenticated;
