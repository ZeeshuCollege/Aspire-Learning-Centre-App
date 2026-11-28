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

const PROTECTED_ARRAY_KEYS = new Set([
  'aspire_students_list',
  'aspire_teachers_list',
  'aspire_parents_list',
  'aspire_fees_records_v1',
  'aspire_admin_timetable',
  'aspire_study_materials',
  'aspire_tests_list',
  'aspire_solutions_list'
]);

const explicitlyModifiedArrayKeys = new Set();

export function markStorageKeyModified(key) {
  if (key) explicitlyModifiedArrayKeys.add(key);
}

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
      if (val !== null) {
        const parsed = JSON.parse(val);
        // Never allow an un-modified empty array on a client to wipe cloud records
        if (PROTECTED_ARRAY_KEYS.has(key) && Array.isArray(parsed) && parsed.length === 0 && !explicitlyModifiedArrayKeys.has(key)) {
          continue;
        }
        snapshot[key] = parsed;
      }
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

function mergeDeletedNoticeIds(cloudDeleted) {
  let localDeleted = [];
  try {
    const raw = JSON.parse(localStorage.getItem('aspire_deleted_notices_v1') || '[]');
    if (Array.isArray(raw)) localDeleted = raw;
  } catch {}
  const remoteDeleted = Array.isArray(cloudDeleted) ? cloudDeleted : [];
  return Array.from(new Set([...localDeleted, ...remoteDeleted])).slice(-200);
}

function mergeNoticesArrays(cloudNotices, deletedIds) {
  let localNotices = [];
  let readIds = [];
  try {
    const raw = JSON.parse(localStorage.getItem('aspire_notices_list') || '[]');
    if (Array.isArray(raw)) localNotices = raw;
  } catch {}
  try {
    const rawRead = JSON.parse(localStorage.getItem('aspire_read_notices_v1') || '[]');
    if (Array.isArray(rawRead)) readIds = rawRead;
  } catch {}

  const deletedSet = new Set(deletedIds || []);
  const readSet = new Set(readIds);
  const byId = new Map();

  for (const n of (Array.isArray(cloudNotices) ? cloudNotices : [])) {
    if (!n || !n.id || deletedSet.has(n.id)) continue;
    byId.set(n.id, { ...n, read: Boolean(n.read || readSet.has(n.id)) });
  }
  for (const n of localNotices) {
    if (!n || !n.id || deletedSet.has(n.id)) continue;
    const prev = byId.get(n.id);
    if (prev) {
      byId.set(n.id, { ...prev, ...n, read: Boolean(n.read || prev.read || readSet.has(n.id)) });
    } else {
      byId.set(n.id, { ...n, read: Boolean(n.read || readSet.has(n.id)) });
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 100);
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

  const mergedDeleted = mergeDeletedNoticeIds(payload.data.aspire_deleted_notices_v1);
  if (JSON.stringify(mergedDeleted) !== localStorage.getItem('aspire_deleted_notices_v1')) {
    try {
      localStorage.setItem('aspire_deleted_notices_v1', JSON.stringify(mergedDeleted));
      changed = true;
    } catch {}
  }

  if (Array.isArray(payload.data.aspire_notices_list)) {
    const mergedNotices = mergeNoticesArrays(payload.data.aspire_notices_list, mergedDeleted);
    const mergedJson = JSON.stringify(mergedNotices);
    if (mergedJson !== localStorage.getItem('aspire_notices_list')) {
      try {
        localStorage.setItem('aspire_notices_list', mergedJson);
        changed = true;
      } catch {}
    }
  }

  for (const [key, value] of Object.entries(payload.data)) {
    if (key === 'aspire_notices_list' || key === 'aspire_deleted_notices_v1') continue;
    const existing = localStorage.getItem(key);
    const isEmptyPlaceholder =
      (key === 'aspire_study_materials' ||
        key === 'aspire_tests_list' ||
        key === 'aspire_solutions_list' ||
        key === 'aspire_admin_timetable') &&
      existing === '[]' &&
      Array.isArray(value) &&
      value.length > 0;
    const shouldWrite = existing === null || isEmptyPlaceholder || (cloudTs > localTs);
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
