-- Views of the posts, per hour and per place the reader came from, for
-- /admin/stats. Only the admin can read them.
--
-- The counter before this one lived in blogs.views, and increment_views() also
-- set blogs.updated_at. The editor and the MCP tools now use updated_at to tell
-- whether a post changed under them, so one reader could make a save fail. These
-- views have a table of their own and no function here touches blogs.
--
-- Your account needs app_metadata.admin first, as in restrict_blogs_to_admin.sql.
-- Safe to run again: it never adds the old views twice.

begin;

do $$
begin
  if not exists (
    select 1 from auth.users where raw_app_meta_data ->> 'admin' = 'true'
  ) then
    raise exception 'No user has app_metadata.admin = true. Run the update at the top of restrict_blogs_to_admin.sql first.';
  end if;
end $$;

create table if not exists public.post_views (
  slug text not null,
  -- Start of the hour. 1970-01-01 means "before this table": those views count
  -- in the lifetime total and in no chart.
  hour timestamptz not null,
  source text not null,
  views integer not null default 0,
  primary key (slug, hour, source)
);

alter table public.post_views enable row level security;

drop policy if exists "Admin can read" on public.post_views;
create policy "Admin can read"
on public.post_views
for select
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'admin') = 'true');

-- Nobody writes the table directly, the admin included: only record_post_view does.
revoke all on public.post_views from anon, authenticated;
grant select on public.post_views to authenticated;

-- The views counted until February 2026.
insert into public.post_views (slug, hour, source, views)
select slug, 'epoch', 'other', views from public.blogs where views > 0
on conflict do nothing;

-- Published MDX posts with no row in blogs. record_post_view takes a slug it can
-- find in blogs or in this table, so a new MDX post needs a line here too.
insert into public.post_views (slug, hour, source, views)
values ('2025_05_31', 'epoch', 'other', 0), ('ttqteo', 'epoch', 'other', 0)
on conflict do nothing;

-- The papers with a page of their own (data/papers/index.ts), for the same reason.
insert into public.post_views (slug, hour, source, views)
values ('research/aamas2027-findings', 'epoch', 'other', 0)
on conflict do nothing;

-- Adds one view to this hour. Returns false for a slug that is no published post.
-- The anon key is public, so anybody can call this. The checks on the slug and
-- the source keep such a call from filling the table with rows of its own.
create or replace function public.record_post_view(post_slug text, view_source text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.blogs b where b.slug = post_slug and b.is_published)
    and not exists (select 1 from public.post_views v where v.slug = post_slug)
  then
    return false;
  end if;

  insert into public.post_views as v (slug, hour, source, views)
  values (
    post_slug,
    date_trunc('hour', now()),
    -- The same list as VIEW_SOURCES in lib/post-views.ts.
    case
      when view_source in ('direct', 'site', 'search', 'social', 'ai', 'github') then view_source
      else 'other'
    end,
    1
  )
  on conflict (slug, hour, source) do update set views = v.views + 1;
  return true;
end;
$$;

revoke all on function public.record_post_view(text, text) from public;
grant execute on function public.record_post_view(text, text) to anon, authenticated;

-- Everything /admin/stats draws, in one answer. One JSON value and not rows,
-- because the API cuts a list of rows at 1000 without an error. It runs as the
-- caller, so the policy above decides who gets numbers. Days are Vietnam days.
create or replace function public.post_view_report()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'slug', d.slug, 'source', d.source, 'views', d.views))
      from (
        select to_char(v.hour at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as day, v.slug, v.source, sum(v.views) as views
        from public.post_views v
        -- Twice the longest range of the page, for the period before it.
        where v.hour >= now() - interval '731 days'
        group by 1, 2, 3
      ) d
    ), '[]'::jsonb),
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object('hour', h.hour, 'slug', h.slug, 'views', h.views))
      from (
        select v.hour, v.slug, sum(v.views) as views
        from public.post_views v
        where v.hour > date_trunc('hour', now()) - interval '48 hours'
        group by 1, 2
      ) h
    ), '[]'::jsonb),
    'totals', coalesce((
      select jsonb_agg(jsonb_build_object('slug', t.slug, 'views', t.views))
      from (select v.slug, sum(v.views) as views from public.post_views v group by 1) t
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.post_view_report() from public, anon;
grant execute on function public.post_view_report() to authenticated;

-- Replaced by record_post_view. No code calls it, but the anon key still could.
drop function if exists public.increment_views(text);

commit;

-- The API has to learn about the new functions.
notify pgrst, 'reload schema';

-- To check: one policy, "Admin can read", and the old views.
--
--   select policyname, cmd from pg_policies where tablename = 'post_views';
--   select slug, hour, source, views from public.post_views order by views desc;
