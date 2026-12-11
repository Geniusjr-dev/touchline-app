begin;

create table if not exists public.news_posts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 140),
  body text not null check (char_length(btrim(body)) between 1 and 10000),
  published_at timestamptz
);

create index if not exists news_posts_published_idx on public.news_posts (published_at desc);
alter table public.news_posts enable row level security;
revoke all on public.news_posts from public, anon, authenticated;
grant select on public.news_posts to anon, authenticated;
grant insert, update on public.news_posts to authenticated;

drop policy if exists "Read published news" on public.news_posts;
create policy "Read published news" on public.news_posts for select to anon, authenticated
  using (published_at <= now());

drop policy if exists "Admins read organization news" on public.news_posts;
create policy "Admins read organization news" on public.news_posts for select to authenticated
  using (public.is_org_admin(organization_id));

drop policy if exists "Admins create organization news" on public.news_posts;
create policy "Admins create organization news" on public.news_posts for insert to authenticated
  with check (public.is_org_admin(organization_id));

drop policy if exists "Admins update organization news" on public.news_posts;
create policy "Admins update organization news" on public.news_posts for update to authenticated
  using (public.is_org_admin(organization_id)) with check (public.is_org_admin(organization_id));

commit;
