-- 図鑑のモンスター（種族）を管理画面から追加・名前とランクの変更・削除できるようにする

-- 追加: ステータスの初期値は、同じランクの種族の平均（いなければ全種族の平均。それもなければ控えめな値）
create function public.create_species(p_name text, p_rank text, p_size int)
returns bigint
language plpgsql
security definer set search_path = ''
as $$
declare
  nid bigint;
  avg_row record;
begin
  if not public.is_admin() then
    raise exception '管理者だけが追加できます';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception '名前を入れてください';
  end if;
  if p_rank is not null and not exists (select 1 from public."Ranks" where code = p_rank) then
    raise exception 'ランク「%」がありません', p_rank;
  end if;
  if p_size is null or p_size < 1 or p_size > 4 then
    raise exception 'サイズは 1〜4 にしてください';
  end if;
  select round(avg(hp)) hp, round(avg(mp)) mp, round(avg(atk)) atk, round(avg(def)) def, round(avg(int)) int_, round(avg(spd)) spd
    into avg_row from public."Monster_Species" where rank is not distinct from p_rank and hp is not null;
  if avg_row.hp is null then
    select round(avg(hp)) hp, round(avg(mp)) mp, round(avg(atk)) atk, round(avg(def)) def, round(avg(int)) int_, round(avg(spd)) spd
      into avg_row from public."Monster_Species" where hp is not null;
  end if;
  insert into public."Monster_Species" (name, rank, size, hp, mp, atk, def, int, spd)
  values (trim(p_name), p_rank, p_size,
          coalesce(avg_row.hp, 100), coalesce(avg_row.mp, 30), coalesce(avg_row.atk, 50),
          coalesce(avg_row.def, 50), coalesce(avg_row.int_, 50), coalesce(avg_row.spd, 50))
  returning id into nid;
  return nid;
end;
$$;
revoke execute on function public.create_species(text, text, int) from public, anon;
grant execute on function public.create_species(text, text, int) to authenticated;

-- 名前とランクを変える（ランクを変えると、持っているモンスターの成長・経験値にもすぐ効く）
create function public.update_species_profile(p_species_id bigint, p_name text, p_rank text)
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
  update public."Monster_Species" set name = trim(p_name), rank = p_rank where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.update_species_profile(bigint, text, text) from public, anon;
grant execute on function public.update_species_profile(bigint, text, text) to authenticated;

-- 削除: プレイヤーが 1 体でも持っていれば消せない。
-- 出現・ボス・合成の組み合わせ・ショップ・特技・耐性・図鑑の記録などは一緒に消える（タマゴの種族指定などは外れる）
create function public.delete_species(p_species_id bigint)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  owned int;
begin
  if not public.is_admin() then
    raise exception '管理者だけが削除できます';
  end if;
  select count(*) into owned from public."Player_Monsters" where species_id = p_species_id;
  if owned > 0 then
    raise exception 'プレイヤーが % 体持っているので削除できません', owned;
  end if;
  delete from public."Monster_Species" where id = p_species_id;
  if not found then
    raise exception '図鑑のモンスターが見つかりません';
  end if;
end;
$$;
revoke execute on function public.delete_species(bigint) from public, anon;
grant execute on function public.delete_species(bigint) to authenticated;

-- これまでの種族は id を指定して入れていたので、自動の番号を今の最大の id の次から始める（重ならないように）
select setval(pg_get_serial_sequence('public."Monster_Species"', 'id'), greatest((select max(id) from public."Monster_Species"), 1));
