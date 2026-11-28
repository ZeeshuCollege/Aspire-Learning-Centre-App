-- =============================================================================
-- ASPIRE LEARNING CENTRE - SUPABASE DATABASE SCHEMA
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Purpose: Stores users, students, teachers, parents, courses, fees, attendance,
--          timetable, study material metadata, tests, marks, notices, and FCM tokens.
--          (Binary files/PDFs/images are stored separately in Cloudinary.)
-- =============================================================================

-- 1. Key-value state table for full institute sync across devices
CREATE TABLE IF NOT EXISTS public.app_state (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Structured user directory table (Students, Teachers, Parents, Admins)
CREATE TABLE IF NOT EXISTS public.app_users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'parent', 'admin')),
  password TEXT,
  course TEXT,
  roll_number TEXT,
  phone TEXT,
  blood_group TEXT,
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_users_role ON public.app_users (role);
CREATE INDEX IF NOT EXISTS idx_app_users_course ON public.app_users (course);

-- 3. Firebase Cloud Messaging (FCM) device registry table for targeted push alerts
CREATE TABLE IF NOT EXISTS public.fcm_tokens (
  token TEXT PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'android',
  role TEXT NOT NULL DEFAULT 'student',
  user_id TEXT,
  email TEXT,
  name TEXT,
  course TEXT,
  linked_child JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fcm_tokens_role_course ON public.fcm_tokens (role, course);

-- 4. Enable Row Level Security (server uses sb_secret key; public anon access locked down)
ALTER TABLE public.app_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fcm_tokens ENABLE ROW LEVEL SECURITY;
