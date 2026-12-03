-- =========================================================
-- 静的配信（サーバーなし）向け: これまでサーバーで管理者クライアントを使っていた管理画面の処理を DB 関数にする
-- =========================================================

-- 図鑑の画像を設定する（管理者のみ）。p_path が null なら画像を外す
create function public.set_species_image(p_species_id bigint, p_path text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが設定できます';
  end if;
  if p_path is not null and p_path not like 'monsters/%' then
    raise exception '画像のパスが不正です';
  end if;
  update public."Monster_Species" set image_path = p_path where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
end;
$$;

-- アイテムごとの「持っているプレイヤーの数」と「合計の個数」（管理者のみ。アイテムエディタで使う）
create function public.item_holder_stats()
returns table (item_id bigint, holders bigint, total bigint)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception '管理者だけが見られます';
  end if;
  return query
    select pi.item_id, count(*)::bigint, sum(pi.quantity)::bigint
      from public."Player_Items" pi
     where pi.quantity > 0
     group by pi.item_id;
end;
$$;

revoke execute on function public.set_species_image(bigint, text) from public, anon;
revoke execute on function public.item_holder_stats() from public, anon;
grant execute on function public.set_species_image(bigint, text) to authenticated;
grant execute on function public.item_holder_stats() to authenticated;
