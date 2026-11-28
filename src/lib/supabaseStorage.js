/**
 * ASPIRE Learning Centre - Supabase Database Sync Client
 * - Handles structured user details & institute data persistence via server API (/api/supabase/db)
 * - Cloudinary is used strictly for binary files (PDFs, images, videos, avatars).
 * - Never embeds SUPABASE_SECRET_KEY in client code.
 */

import { resolveApiBase } from './apiBase';

const SYNCED_STATIC_KEYS = [
  'aspire_creds_v1',
  'aspire_users_v1',
  'aspire_students_list',
  'aspire_teachers_list',
  'aspire_parents_list',
  'aspire_courses_list',
  'aspire_fees_records_v1',
  'aspire_course_default_fees_v1',
  'aspire_attendance_records_v1',
  'aspire_attendance_locked_batches_v1',
  'aspire_admin_timetable',
  'aspire_study_materials',
  'aspire_tests_list',
  'aspire_solutions_list',
  'aspire_notices_list',
  'aspire_deleted_notices_v1'
];

const LOCAL_TIMESTAMP_KEY = 'aspire_local_db_updated_at';
let syncDebounceTimer = null;

export function getSupabaseApiBase() {
  if (import.meta.env.VITE_SUPABASE_API_BASE) {
    return resolveApiBase(import.meta.env.VITE_SUPABASE_API_BASE, '/api/supabase');
  }
  const cloudBase = resolveApiBase(import.meta.env.VITE_CLOUDINARY_API_BASE, '/api/cloudinary');
  if (/\/cloudinary$/i.test(cloudBase)) {
    return cloudBase.replace(/\/cloudinary$/i, '/supabase');
  }
  return resolveApiBase('/api/supabase', '/api/supabase');
}

export function collectLocalDatabaseSnapshot() {
  const snapshot = {};
  if (typeof localStorage === 'undefined') return snapshot;

  for (const key of SYNCED_STATIC_KEYS) {
    try {
      const val = localStorage.getItem(key);
      if (val !== null) snapshot[key] = JSON.parse(val);
    } catch {}
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('aspire_marks_')) {
        try {
          const val = localStorage.getItem(key);
          if (val !== null) snapshot[key] = JSON.parse(val);
        } catch {}
      }
    }
  } catch {}

  return snapshot;
}

export async function syncDatabaseToSupabase() {
  const data = collectLocalDatabaseSnapshot();
  const res = await fetch(`${getSupabaseApiBase()}/db`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data })
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Supabase DB sync failed (${res.status})`);
  }
  if (payload?.saved) {
    try {
      localStorage.setItem(LOCAL_TIMESTAMP_KEY, payload.updatedAt || new Date().toISOString());
    } catch {}
  }
  return payload;
}

export async function loadDatabaseFromSupabase() {
  if (typeof localStorage === 'undefined') return { hydrated: false };

  const res = await fetch(`${getSupabaseApiBase()}/db`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.exists || !payload?.data) {
    return { hydrated: false, needsSetup: Boolean(payload?.needsSetup) };
  }

  const localUpdatedRaw = localStorage.getItem(LOCAL_TIMESTAMP_KEY);
  const localTs = localUpdatedRaw ? Date.parse(localUpdatedRaw) : 0;
  const cloudTs = payload.updatedAt ? Date.parse(payload.updatedAt) : 0;

  let changed = false;
  for (const [key, value] of Object.entries(payload.data)) {
    const existing = localStorage.getItem(key);
    const shouldWrite = existing === null || (cloudTs > localTs);
    if (shouldWrite && value !== undefined) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        changed = true;
      } catch {}
    }
  }

  if (changed) {
    try {
      localStorage.setItem(LOCAL_TIMESTAMP_KEY, payload.updatedAt || new Date().toISOString());
      window.dispatchEvent(new CustomEvent('aspire:sync:all', { detail: { source: 'supabase', timestamp: Date.now() } }));
    } catch {}
  }

  return { hydrated: changed, updatedAt: payload.updatedAt };
}

export function scheduleSupabaseDbSync(delayMs = 1500) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_TIMESTAMP_KEY, new Date().toISOString());
  } catch {}

  if (syncDebounceTimer) {
    clearTimeout(syncDebounceTimer);
  }
  syncDebounceTimer = setTimeout(() => {
    syncDatabaseToSupabase().catch((err) => {
      console.warn('[SupabaseDB] Background sync notice:', err?.message);
    });
  }, delayMs);
}

/**
 * Immediately register/update a user in Supabase at creation time.
 */
export async function registerUserOnServer(user) {
  const res = await fetch(`${getSupabaseApiBase()}/register-user`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user })
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `User registration sync failed (${res.status})`);
  }
  return payload;
}

/**
 * Authenticate email + password against Supabase when logging in from any device.
 */
export async function authenticateUserOnServer(email, password) {
  const res = await fetch(`${getSupabaseApiBase()}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Login verification failed (${res.status})`);
  }
  return payload;
}
