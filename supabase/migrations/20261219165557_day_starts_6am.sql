-- 1 日の区切りを日本時間の朝 6 時にそろえる（曜日クエスト・闘技場の 1 日の報酬上限。闇市はもともと 6 時）
create or replace function public.game_day()
returns date
language sql stable
set search_path = ''
as $$ select ((now() at time zone 'Asia/Tokyo') - interval '6 hours')::date $$;
grant execute on function public.game_day() to authenticated;

create or replace function public.jst_weekday()
returns int
language sql stable
set search_path = ''
as $$ select extract(dow from public.game_day())::int $$;

create or replace function public.arena_today()
returns date
language sql stable
set search_path = ''
as $$ select public.game_day() $$;

create or replace function public.black_market_day()
returns date
language sql stable
set search_path = ''
as $$ select public.game_day() $$;
