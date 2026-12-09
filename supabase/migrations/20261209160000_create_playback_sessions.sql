create table if not exists public.playback_sessions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  session_id text not null unique,
  provider_id text not null check (provider_id in ('mock', 'music-assistant', 'spotify')),
  mood_prompt text not null,
  status text not null check (status in ('ready', 'playing', 'paused', 'stopped', 'completed')),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  queue jsonb not null check (
    jsonb_typeof(queue) = 'array'
    and jsonb_array_length(queue) = 10
  ),
  selected_device_id text,
  last_advanced_at timestamptz not null default now(),
  created_at timestamptz not null,
  updated_at timestamptz not null default now()
);

comment on table public.playback_sessions is
  'The current private LYNX mood session for each authenticated user. Queue data is only readable by its owner.';

alter table public.playback_sessions enable row level security;

revoke all on table public.playback_sessions from anon, authenticated;
grant select, insert, update, delete on table public.playback_sessions to authenticated;

create policy "Users can manage their own playback session"
  on public.playback_sessions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
