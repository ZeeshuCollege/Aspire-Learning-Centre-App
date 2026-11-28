import { createClient } from '@supabase/supabase-js';

export function getSupabaseServerConfig(env = process.env) {
  const url = (env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const secretKey = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {
    configured: Boolean(url && secretKey),
    url,
    secretKey
  };
}

export function createSupabaseServerClient(env = process.env) {
  const cfg = getSupabaseServerConfig(env);
  if (!cfg.configured) {
    throw new Error('Missing Supabase server credentials. Set SUPABASE_URL and SUPABASE_SECRET_KEY.');
  }
  return createClient(cfg.url, cfg.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

function isMissingTableError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('could not find the table') || msg.includes('does not exist');
}

export async function getSupabaseStatus(env = process.env) {
  const cfg = getSupabaseServerConfig(env);
  if (!cfg.configured) {
    return { configured: false, url: null, tablesReady: false };
  }

  try {
    const supabase = createSupabaseServerClient(env);
    const { error: stateErr } = await supabase.from('app_state').select('key').limit(1);
    const { error: usersErr } = await supabase.from('app_users').select('id').limit(1);
    const { error: fcmErr } = await supabase.from('fcm_tokens').select('token').limit(1);

    const tablesReady = !stateErr && !usersErr && !fcmErr;
    return {
      configured: true,
      url: cfg.url,
      tablesReady,
      missingTables: [
        stateErr && isMissingTableError(stateErr) ? 'app_state' : null,
        usersErr && isMissingTableError(usersErr) ? 'app_users' : null,
        fcmErr && isMissingTableError(fcmErr) ? 'fcm_tokens' : null
      ].filter(Boolean)
    };
  } catch (err) {
    return {
      configured: true,
      url: cfg.url,
      tablesReady: false,
      error: err?.message || 'Supabase connection error'
    };
  }
}

function buildNormalizedUserRows(snapshot = {}) {
  const byEmail = new Map();
  const upsertUser = (u, fallbackRole = 'student') => {
    if (!u || typeof u !== 'object') return;
    const email = String(u.email || '').trim().toLowerCase();
    if (!email) return;

    let role = String(u.role || fallbackRole).trim().toLowerCase();
    if (role === 'faculty') role = 'teacher';
    if (!['student', 'teacher', 'parent', 'admin'].includes(role)) role = fallbackRole;

    const existing = byEmail.get(email) || {};
    const mergedMeta = {
      ...(existing.meta || {}),
      ...(u.batches ? { batches: u.batches } : {}),
      ...(u.subjects ? { subjects: u.subjects } : {}),
      ...(u.subject ? { subject: u.subject } : {}),
      ...(u.linkedChild ? { linkedChild: u.linkedChild } : {}),
      ...(u.linkedChildName ? { linkedChildName: u.linkedChildName } : {}),
      ...(u.parentName ? { parentName: u.parentName } : {}),
      ...(u.parentPhone ? { parentPhone: u.parentPhone } : {}),
      ...(u.totalFee !== undefined ? { totalFee: u.totalFee } : {}),
      ...(u.paidFee !== undefined ? { paidFee: u.paidFee } : {})
    };

    byEmail.set(email, {
      id: String(u.id || existing.id || `${role}-${email}`),
      email,
      name: String(u.name || existing.name || email.split('@')[0]),
      role,
      password: u.password ?? existing.password ?? null,
      course: u.course || existing.course || null,
      roll_number: u.rollNumber || u.roll || existing.roll_number || null,
      phone: u.phone || existing.phone || null,
      blood_group: u.bloodGroup || existing.blood_group || null,
      avatar_url: u.avatar || existing.avatar_url || null,
      status: u.status || existing.status || 'Active',
      meta: mergedMeta,
      updated_at: new Date().toISOString()
    });
  };

  const creds = snapshot.aspire_creds_v1 && typeof snapshot.aspire_creds_v1 === 'object'
    ? snapshot.aspire_creds_v1
    : {};
  const usersMap = snapshot.aspire_users_v1 && typeof snapshot.aspire_users_v1 === 'object'
    ? snapshot.aspire_users_v1
    : {};

  for (const userObj of Object.values(usersMap)) {
    upsertUser(userObj, 'student');
  }

  for (const listItem of (Array.isArray(snapshot.aspire_students_list) ? snapshot.aspire_students_list : [])) {
    const em = String(listItem?.email || '').trim().toLowerCase();
    upsertUser({ ...listItem, password: listItem?.password || creds[em] }, 'student');
  }
  for (const listItem of (Array.isArray(snapshot.aspire_teachers_list) ? snapshot.aspire_teachers_list : [])) {
    const em = String(listItem?.email || '').trim().toLowerCase();
    upsertUser({ ...listItem, password: listItem?.password || creds[em] }, 'teacher');
  }
  for (const listItem of (Array.isArray(snapshot.aspire_parents_list) ? snapshot.aspire_parents_list : [])) {
    const em = String(listItem?.email || '').trim().toLowerCase();
    upsertUser({ ...listItem, password: listItem?.password || creds[em] }, 'parent');
  }

  return Array.from(byEmail.values());
}

/**
 * Persist all institute JSON domain keys into public.app_state and sync user records into public.app_users.
 */
export async function saveAppDatabaseSnapshot(snapshotData = {}, env = process.env) {
  const supabase = createSupabaseServerClient(env);
  const updatedAt = new Date().toISOString();

  const entries = Object.entries(snapshotData || {}).filter(([, value]) => value !== undefined);
  if (entries.length > 0) {
    const stateRows = entries.map(([key, value]) => ({
      key: String(key),
      value,
      updated_at: updatedAt
    }));

    const { error } = await supabase
      .from('app_state')
      .upsert(stateRows, { onConflict: 'key' });

    if (error) {
      if (isMissingTableError(error)) {
        return { saved: false, needsSetup: true, reason: 'Run supabase_setup.sql in Supabase SQL Editor first.' };
      }
      throw new Error(error.message || 'Failed to save state to Supabase.');
    }
  }

  // Sync structured user directory into public.app_users
  const userRows = buildNormalizedUserRows(snapshotData);
  if (userRows.length > 0) {
    const { error: userErr } = await supabase
      .from('app_users')
      .upsert(userRows, { onConflict: 'email' });
    if (userErr && !isMissingTableError(userErr)) {
      console.warn('[Supabase] app_users sync notice:', userErr.message);
    }
  }

  return {
    saved: true,
    updatedAt,
    keysCount: entries.length,
    usersSynced: userRows.length
  };
}

/**
 * Load all institute domain keys from Supabase public.app_state.
 */
export async function loadAppDatabaseSnapshot(env = process.env) {
  const supabase = createSupabaseServerClient(env);
  const { data: rows, error } = await supabase
    .from('app_state')
    .select('key, value, updated_at');

  if (error) {
    if (isMissingTableError(error)) {
      return { exists: false, data: null, needsSetup: true };
    }
    throw new Error(error.message || 'Failed to load state from Supabase.');
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { exists: false, data: null };
  }

  const data = {};
  let latestTs = 0;
  for (const row of rows) {
    if (row?.key) {
      data[row.key] = row.value;
    }
    if (row?.updated_at) {
      const ts = Date.parse(row.updated_at);
      if (ts > latestTs) latestTs = ts;
    }
  }

  return {
    exists: true,
    updatedAt: latestTs ? new Date(latestTs).toISOString() : new Date().toISOString(),
    data
  };
}

export async function loadFcmDevicesFromSupabase(env = process.env) {
  const cfg = getSupabaseServerConfig(env);
  if (!cfg.configured) return [];

  const supabase = createSupabaseServerClient(env);
  const { data, error } = await supabase
    .from('fcm_tokens')
    .select('token, platform, role, user_id, email, name, course, linked_child, updated_at')
    .order('updated_at', { ascending: false })
    .limit(1000);

  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(error.message || 'Failed to read FCM tokens from Supabase.');
  }

  return (data || []).map(row => ({
    token: row.token,
    platform: row.platform,
    role: row.role,
    userId: row.user_id || '',
    email: row.email || '',
    name: row.name || '',
    course: row.course || '',
    linkedChild: row.linked_child || null,
    updatedAt: row.updated_at
  }));
}

export async function registerFcmDeviceInSupabase(entry, env = process.env) {
  const supabase = createSupabaseServerClient(env);
  const row = {
    token: entry.token,
    platform: entry.platform || 'android',
    role: entry.role || 'student',
    user_id: entry.userId || null,
    email: entry.email || null,
    name: entry.name || null,
    course: entry.course || null,
    linked_child: entry.linkedChild || null,
    updated_at: entry.updatedAt || new Date().toISOString()
  };

  const { error } = await supabase
    .from('fcm_tokens')
    .upsert(row, { onConflict: 'token' });

  if (error) {
    if (isMissingTableError(error)) {
      return { registered: false, needsSetup: true };
    }
    throw new Error(error.message || 'Failed to save FCM token in Supabase.');
  }

  const { count } = await supabase
    .from('fcm_tokens')
    .select('token', { count: 'exact', head: true });

  return { registered: true, totalDevices: count || 1 };
}

export async function pruneFcmTokensInSupabase(invalidTokens = [], env = process.env) {
  if (!Array.isArray(invalidTokens) || invalidTokens.length === 0) return;
  const supabase = createSupabaseServerClient(env);
  await supabase.from('fcm_tokens').delete().in('token', invalidTokens);
}
