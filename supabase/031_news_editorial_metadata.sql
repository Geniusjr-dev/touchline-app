-- Add optional editorial metadata; existing articles and RLS policies are preserved.
begin;
alter table public.news_posts
  add column if not exists cover_image_url text,
  add column if not exists competition_id uuid references public.competitions(id) on delete set null,
  add column if not exists team_id uuid references public.teams(id) on delete set null;
create index if not exists news_posts_competition_idx on public.news_posts (competition_id, published_at desc);
create index if not exists news_posts_team_idx on public.news_posts (team_id, published_at desc);
commit;
