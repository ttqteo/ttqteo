-- Likes of the posts, for /admin/stats. Only the admin can read them.
--
-- The counter before this one lived in blogs.likes, and increment_likes() also
-- set blogs.updated_at, which the editor and the MCP tools use to tell whether a
-- post changed under them. It counted every click of one reader too. These likes
-- have a table of their own, one row each, and no function here touches blogs.
--
-- Run add_post_views.sql first. Safe to run again: it never adds the old likes
-- twice.

begin;

do $$
begin
  if to_regclass('public.post_views') is null then
    raise exception 'There is no table post_views. Run add_post_views.sql first.';
  end if;
end $$;

create table if not exists public.post_likes (
  slug text not null,
  -- A random id the browser makes for this one like and keeps. Only who knows it
  -- can take the like back. It is new for each post, so it does not tell which
  -- likes came from the same reader.
  id uuid not null,
  -- 1970-01-01 means "before this table": those likes count in the lifetime
  -- total and in no period.
  liked_at timestamptz not null default now(),
  primary key (slug, id)
);

alter table public.post_likes enable row level security;

drop policy if exists "Admin can read" on public.post_likes;
create policy "Admin can read"
on public.post_likes
for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'admin') = 'true');

-- Nobody writes the table directly, the admin included: only set_post_like does.
revoke all on public.post_likes from anon, authenticated;
grant select on public.post_likes to authenticated;

-- The likes counted until February 2026.
insert into public.post_likes (slug, id, liked_at)
select b.slug, gen_random_uuid(), 'epoch'
from public.blogs b, generate_series(1, b.likes)
where not exists (
  select 1 from public.post_likes l where l.slug = b.slug and l.liked_at = 'epoch'
);

-- Adds the like `like_id` of a post, or takes it back. Sending the same one twice
-- changes nothing. Returns false when a like was not stored.
-- The anon key is public, so anybody can call this with ids of their own. The
-- limit keeps such calls from filling the database; no post here gets near it.
create or replace function public.set_post_like(post_slug text, like_id uuid, liked boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not liked then
    delete from public.post_likes l where l.slug = post_slug and l.id = like_id;
    return true;
  end if;

  -- The same test as in record_post_view: a published post, or an MDX post, which
  -- has a line in post_views and no row in blogs.
  if not exists (select 1 from public.blogs b where b.slug = post_slug and b.is_published)
    and not exists (select 1 from public.post_views v where v.slug = post_slug)
  then
    return false;
  end if;
  if (select count(*) from public.post_likes l where l.slug = post_slug) >= 10000 then
    return false;
  end if;

  insert into public.post_likes (slug, id) values (post_slug, like_id) on conflict do nothing;
  return true;
end;
$$;

revoke all on function public.set_post_like(text, uuid, boolean) from public;
grant execute on function public.set_post_like(text, uuid, boolean) to anon, authenticated;

-- The likes /admin/stats draws, in one JSON value and as the caller, for the
-- reasons given at post_view_report(). Days are Vietnam days.
create or replace function public.post_like_report()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'slug', d.slug, 'likes', d.likes))
      from (
        select to_char(l.liked_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as day, l.slug, count(*) as likes
        from public.post_likes l
        where l.liked_at >= now() - interval '366 days'
        group by 1, 2
      ) d
    ), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object('slug', t.slug, 'likes', t.likes))
      from (select l.slug, count(*) as likes from public.post_likes l group by 1) t
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.post_like_report() from public, anon;
grant execute on function public.post_like_report() to authenticated;

-- Replaced by set_post_like. No code calls it, but the anon key still could.
drop function if exists public.increment_likes(text);

commit;

-- The API has to learn about the new functions.
notify pgrst, 'reload schema';

-- To check: one policy, "Admin can read", and the old likes.
--
--   select policyname, cmd from pg_policies where tablename = 'post_likes';
--   select slug, count(*) from public.post_likes group by slug;
