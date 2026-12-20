-- Omertà: online rooms and host accounts. Run in Supabase → SQL Editor. Safe to run again at any time.
-- Browsers never read these tables: only the Vercel functions do, with the secret key.

-- Online rooms ------------------------------------------------------------------------------------
create table if not exists public.rooms (
  code        text primary key,
  host_hash   text not null,
  version     bigint not null default 0,
  public_view jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.seats (
  room_code  text not null references public.rooms(code) on delete cascade,
  seat_id    text not null,
  ord        int  not null default 0,
  name       text not null,
  view       jsonb not null default '{}'::jsonb,
  token_hash text,
  claimed_at timestamptz,
  seen_at    timestamptz,
  primary key (room_code, seat_id)
);

create table if not exists public.votes (
  room_code  text not null references public.rooms(code) on delete cascade,
  seat_id    text not null,
  vote_key   text not null,
  target     text,
  updated_at timestamptz not null default now(),
  primary key (room_code, seat_id, vote_key)
);

-- Night choices sent from players' phones, when the Game Master allows it: one row per role step per night.
create table if not exists public.night_actions (
  room_code  text not null references public.rooms(code) on delete cascade,
  night_key  text not null,
  step_key   text not null,
  seat_id    text not null,
  ab         text,
  targets    jsonb not null default '[]'::jsonb,
  opts       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (room_code, night_key, step_key)
);

-- The silent chat for the Mafia (and Vampires) on their phones.
create table if not exists public.chat_messages (
  id         bigint generated always as identity primary key,
  room_code  text not null references public.rooms(code) on delete cascade,
  channel    text not null,
  seat_id    text not null,
  name       text not null,
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_room_idx on public.chat_messages (room_code, channel, id desc);

-- Host accounts -----------------------------------------------------------------------------------
-- Passwords and recovery codes are stored only as scrypt hashes; sessions only as SHA-256 hashes.
create table if not exists public.hosts (
  id            uuid primary key,
  username      text not null unique,
  display_name  text not null,
  pass_hash     text not null,
  recovery_hash text not null,
  failed_logins int  not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.host_sessions (
  token_hash text primary key,
  host_id    uuid not null references public.hosts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists host_sessions_host_idx on public.host_sessions (host_id);

-- A host's library: saved role setups, player groups, custom roles and games.
create table if not exists public.host_items (
  id         uuid primary key,
  host_id    uuid not null references public.hosts(id) on delete cascade,
  kind       text not null check (kind in ('setup', 'group', 'role', 'game')),
  name       text not null,
  meta       jsonb not null default '{}'::jsonb,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists host_items_host_idx on public.host_items (host_id, kind, updated_at desc);

-- Lock everything: row level security on with no policies, and no rights for public roles.
alter table public.rooms enable row level security;
alter table public.seats enable row level security;
alter table public.votes enable row level security;
alter table public.night_actions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.hosts enable row level security;
alter table public.host_sessions enable row level security;
alter table public.host_items enable row level security;
revoke all on public.rooms, public.seats, public.votes, public.night_actions, public.chat_messages, public.hosts, public.host_sessions, public.host_items from anon, authenticated;

-- The Vercel functions use the secret (service_role) key. Grant it access explicitly so this also works on
-- projects where new tables are not opened to the Data API automatically.
grant usage on schema public to service_role;
grant all on public.rooms, public.seats, public.votes, public.night_actions, public.chat_messages, public.hosts, public.host_sessions, public.host_items to service_role;
grant usage, select on all sequences in schema public to service_role;

-- The afterlife -----------------------------------------------------------------------------------
-- Players who are out guess who the Mafia are and who wins, on their phones. One row per game, seat and life: a player
-- brought back and killed again guesses afresh. Seat '*' is the game's closing row: once it exists the room takes no more
-- guesses for that game, and it keeps the list the Game Master's phone scored, so closing twice gives the same answer.
-- Only the room reads this table, and it gives each phone its own row.
create table if not exists public.afterlife_guesses (
  room_code  text not null references public.rooms(code) on delete cascade,
  game_id    text not null,
  seat_id    text not null,
  life       int  not null,
  rev        int  not null,
  mafia      jsonb not null default '[]'::jsonb,
  winner     text,
  closed     jsonb,
  updated_at timestamptz not null default now(),
  primary key (room_code, game_id, seat_id, life)
);

-- Saving, closing and opening take the same lock for the room and game, so a guess and the close never interleave:
-- a guess either lands before the close and is counted, or is refused. The database's clock times each change.
drop function if exists public.afterlife_save(text, text, text, int, int, jsonb, text);
create or replace function public.afterlife_save(p_room text, p_game text, p_seat text, p_tok text, p_life int, p_rev int, p_mafia jsonb, p_winner text)
returns jsonb language plpgsql set search_path = '' as $$
declare cur public.afterlife_guesses%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('afterlife|' || p_room || '|' || p_game, 0));
  -- only while the seat still holds this phone's token (the part before the PIN). The row stays locked until the save
  -- is done, so a reset or a removed seat either waits for it and then clears it, or comes first and stops it.
  perform 1 from public.seats where room_code = p_room and seat_id = p_seat and token_hash is not null and p_tok <> ''
    and split_part(token_hash, ':', 1) = p_tok for share;
  if not found then return jsonb_build_object('result', 'gone', 'rev', 0); end if;
  if exists (select 1 from public.afterlife_guesses where room_code = p_room and game_id = p_game and seat_id = '*') then
    return jsonb_build_object('result', 'closed', 'rev', 0);
  end if;
  select * into cur from public.afterlife_guesses where room_code = p_room and game_id = p_game and seat_id = p_seat and life = p_life;
  if found then
    -- a late save, or the same revision with other choices, never replaces what is saved; a plain retry changes nothing
    if p_rev < cur.rev or (p_rev = cur.rev and (cur.mafia <> p_mafia or cur.winner is distinct from p_winner)) then
      return jsonb_build_object('result', 'stale', 'rev', cur.rev);
    end if;
    if p_rev = cur.rev then return jsonb_build_object('result', 'same', 'rev', cur.rev); end if;
    update public.afterlife_guesses set rev = p_rev, mafia = p_mafia, winner = p_winner, updated_at = clock_timestamp()
      where room_code = p_room and game_id = p_game and seat_id = p_seat and life = p_life;
  else
    insert into public.afterlife_guesses (room_code, game_id, seat_id, life, rev, mafia, winner, updated_at)
      values (p_room, p_game, p_seat, p_life, p_rev, p_mafia, p_winner, clock_timestamp());
  end if;
  return jsonb_build_object('result', 'saved', 'rev', p_rev);
end $$;

create or replace function public.afterlife_close(p_room text, p_game text)
returns jsonb language plpgsql set search_path = '' as $$
declare list jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('afterlife|' || p_room || '|' || p_game, 0));
  select closed into list from public.afterlife_guesses where room_code = p_room and game_id = p_game and seat_id = '*';
  if found then return list; end if;
  select coalesce(jsonb_agg(jsonb_build_object('seat', seat_id, 'life', life, 'mafia', mafia, 'winner', winner, 'rev', rev,
           'at', floor(extract(epoch from updated_at) * 1000)::bigint) order by seat_id, life), '[]'::jsonb)
    into list from public.afterlife_guesses where room_code = p_room and game_id = p_game and seat_id <> '*';
  insert into public.afterlife_guesses (room_code, game_id, seat_id, life, rev, closed, updated_at)
    values (p_room, p_game, '*', 0, 0, list, clock_timestamp());
  return list;
end $$;

-- The Game Master undid the end: guesses open again. Nothing was written while they were closed.
create or replace function public.afterlife_open(p_room text, p_game text)
returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('afterlife|' || p_room || '|' || p_game, 0));
  delete from public.afterlife_guesses where room_code = p_room and game_id = p_game and seat_id = '*';
end $$;

-- Clearing a seat for its next player: only while the seat still holds what the caller put there (a reset's marker, or a
-- new claim's token before it is handed out). The seat's row stays locked until the clear is done, so a save waits for
-- it, and a clear that runs late, after the seat has moved on, removes nothing.
create or replace function public.afterlife_clear(p_room text, p_seat text, p_holder text)
returns boolean language plpgsql set search_path = '' as $$
begin
  perform 1 from public.seats where room_code = p_room and seat_id = p_seat and token_hash = p_holder for update;
  if not found then return false; end if;
  delete from public.afterlife_guesses where room_code = p_room and seat_id = p_seat;
  return true;
end $$;

-- Seats taken out of the game: their guesses go. A seat that is there, added back perhaps, is never touched.
create or replace function public.afterlife_prune(p_room text)
returns void language plpgsql set search_path = '' as $$
begin
  delete from public.afterlife_guesses g where g.room_code = p_room and g.seat_id <> '*'
    and not exists (select 1 from public.seats s where s.room_code = p_room and s.seat_id = g.seat_id);
end $$;

alter table public.afterlife_guesses enable row level security;
revoke all on public.afterlife_guesses from anon, authenticated;
grant all on public.afterlife_guesses to service_role;
revoke all on function public.afterlife_save(text, text, text, text, int, int, jsonb, text), public.afterlife_close(text, text), public.afterlife_open(text, text), public.afterlife_clear(text, text, text), public.afterlife_prune(text) from public, anon, authenticated;
grant execute on function public.afterlife_save(text, text, text, text, int, int, jsonb, text), public.afterlife_close(text, text), public.afterlife_open(text, text), public.afterlife_clear(text, text, text), public.afterlife_prune(text) to service_role;
-- tell the Data API about the new table and functions straight away
notify pgrst, 'reload schema';
