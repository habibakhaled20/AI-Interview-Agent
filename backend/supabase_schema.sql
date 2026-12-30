-- Run this once in your Supabase Dashboard -> SQL Editor -> New query -> Run

create table if not exists public.profile_cvs (
    user_id text primary key,
    file_name text not null,
    file_type text not null,
    file_size integer not null,
    content_base64 text not null,
    updated_at timestamptz not null default now()
);

create table if not exists public.interview_reports (
    report_id text primary key,
    user_id text not null,
    session_id text not null,
    job_id text not null,
    job_title text not null,
    cv_file_name text,
    created_at timestamptz not null default now(),
    questions_answered integer not null,
    overall_score integer not null,
    readiness_level text not null,
    summary text not null,
    generation_mode text not null,
    report_json jsonb not null
);

create index if not exists idx_interview_reports_user_created
    on public.interview_reports (user_id, created_at desc);

create table if not exists public.interview_sessions (
    session_id text primary key,
    user_id text,
    job_id text not null,
    job_title text not null,
    job_description text not null default '',
    cv_file_name text,
    cv_text text not null,
    messages jsonb not null default '[]'::jsonb,
    used_question_ids jsonb not null default '[]'::jsonb,
    report_id text,
    report_message_count integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_interview_sessions_updated
    on public.interview_sessions (updated_at desc);

-- Enable Row Level Security (the backend connects with SUPABASE_SERVICE_ROLE_KEY,
-- which bypasses RLS safely on the server side only).
alter table public.profile_cvs enable row level security;
alter table public.interview_reports enable row level security;
alter table public.interview_sessions enable row level security;
