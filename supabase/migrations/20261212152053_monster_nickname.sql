-- モンスター（個体）にニックネームを付ける。空にすると種族名に戻る
-- Player_Monsters.nickname はもともとあり、各画面は「ニックネームがあればそれ、なければ種族名」で表示している
create function public.set_monster_nickname(p_monster_id uuid, p_nickname text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  -- 前後の空白（全角も）を取り、改行などの制御文字は消す
  name text := nullif(btrim(regexp_replace(coalesce(p_nickname, ''), '[[:cntrl:]]', '', 'g'), E' 　'), '');
begin
  if auth.uid() is null then
    raise exception 'ログインが必要です';
  end if;
  if char_length(name) > 12 then
    raise exception 'ニックネームは 12 文字までです';
  end if;
  update public."Player_Monsters" set nickname = name
   where id = p_monster_id and owner_id = auth.uid();
  if not found then
    raise exception 'モンスターが見つかりません';
  end if;
  return name;
end;
$$;
revoke execute on function public.set_monster_nickname(uuid, text) from public, anon;
grant execute on function public.set_monster_nickname(uuid, text) to authenticated;
