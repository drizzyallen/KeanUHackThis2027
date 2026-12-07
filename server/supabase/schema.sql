-- =====================================================================
-- KeanUHackThis Supabase schema — PART 1 of 2
--   1. Profiles        (one per account, survives yearly resets)
--   2. Registrations   (the form, one per account)
--   3. Resume storage  (optional PDF or image upload, private bucket)
--
-- Run this file FIRST, then team-system.sql.
--
-- Authentication is handled by Supabase Auth. Never store passwords here.
-- The Node server uses the service role key, which bypasses RLS. RLS stays
-- on so the public anon key (it ships inside the frontend) can't read or
-- change anything it shouldn't.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;


-- =====================================================================
-- 1. PROFILES
-- =====================================================================
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  first_name text not null check (char_length(btrim(first_name)) > 0),
  last_name text not null check (char_length(btrim(last_name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row
execute function public.set_updated_at();


-- =====================================================================
-- 2. REGISTRATIONS (the form)
-- =====================================================================
create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  -- one registration per account; deleting the profile/account deletes it
  user_id uuid not null unique references public.profiles(user_id) on delete cascade,
  phone text not null check (char_length(btrim(phone)) > 0),
  age integer not null check (age >= 13 and age <= 120),
  gender text,
  college_university text not null,
  major text not null,
  year_of_study text check (year_of_study in ('Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate')),
  level_of_study text check (level_of_study in ('Undergraduate', 'Graduate', 'Bootcamp/Other')),

  -- 'Create a Team' / 'Join a Team' are only ever set by the team functions in
  -- team-system.sql, in the same transaction that creates/joins the team.
  team_status text not null default 'Solo'
    check (team_status in ('Solo', 'Find at event', 'Create a Team', 'Join a Team')),

  intended_track text not null check (intended_track in (
    '#1 . Healthcare',
    '#2 . Finance & Business',
    '#3 . AI',
    '#4 . Cybersecurity',
    '#5 . Education'
  )),

  tshirt_size text not null check (tshirt_size in ('S', 'M', 'L', 'XL', 'XXL')),
  dietary_restrictions text,
  referral_source text,
  additional_info text,
  terms_accepted boolean not null check (terms_accepted = true),

  -- Optional resume (PDF or image). The file lives in the private 'resumes' storage
  -- bucket at "<user_id>/resume". The check makes it impossible to point a
  -- registration at somebody else's file.
  resume_path text check (resume_path is null or resume_path = user_id::text || '/resume'),
  resume_uploaded_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_registrations_updated_at on public.registrations;
create trigger set_registrations_updated_at
before update on public.registrations
for each row
execute function public.set_updated_at();


-- =====================================================================
-- 3. RESUME STORAGE BUCKET (private)
-- No storage policies are created on purpose: only the server (service
-- role) can upload, read, or delete resumes. Viewing uses short-lived
-- signed URLs handed out by the server.
-- SVG is deliberately NOT allowed (an SVG can contain scripts).
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes',
  'resumes',
  false,
  5242880, -- 5 MB
  array['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp',
        'image/tiff', 'image/heic', 'image/heif', 'image/avif']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;


-- =====================================================================
-- ROW LEVEL SECURITY
-- Users may READ their own rows with the anon key. All writes go through
-- the server, so nobody can set their own team_status or resume_path
-- directly and skip the server's validation.
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.registrations enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
on public.profiles
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can read own registration" on public.registrations;
create policy "Users can read own registration"
on public.registrations
for select
to authenticated
using (auth.uid() = user_id);
