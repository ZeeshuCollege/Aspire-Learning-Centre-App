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

function isPermissionError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();
  return code === '42501' || msg.includes('permission denied');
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
    const permissionErrors = [
      stateErr && isPermissionError(stateErr) ? `app_state: ${stateErr.message}` : null,
      usersErr && isPermissionError(usersErr) ? `app_users: ${usersErr.message}` : null,
      fcmErr && isPermissionError(fcmErr) ? `fcm_tokens: ${fcmErr.message}` : null
    ].filter(Boolean);

    return {
      configured: true,
      url: cfg.url,
      tablesReady,
      missingTables: [
        stateErr && isMissingTableError(stateErr) ? 'app_state' : null,
        usersErr && isMissingTableError(usersErr) ? 'app_users' : null,
        fcmErr && isMissingTableError(fcmErr) ? 'fcm_tokens' : null
      ].filter(Boolean),
      permissionErrors,
      ...(permissionErrors.length > 0 ? { actionRequired: 'Run updated supabase_setup.sql (with GRANT ALL TO service_role) in Supabase SQL Editor.' } : {})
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

  const mergedSnapshot = { ...(snapshotData || {}) };
  if ('aspire_notices_list' in mergedSnapshot || 'aspire_deleted_notices_v1' in mergedSnapshot) {
    try {
      const { data: existingRows } = await supabase
        .from('app_state')
        .select('key, value')
        .in('key', ['aspire_notices_list', 'aspire_deleted_notices_v1']);

      let remoteNotices = [];
      let remoteDeleted = [];
      for (const row of (existingRows || [])) {
        if (row?.key === 'aspire_notices_list' && Array.isArray(row.value)) remoteNotices = row.value;
        if (row?.key === 'aspire_deleted_notices_v1' && Array.isArray(row.value)) remoteDeleted = row.value;
      }

      const incomingDeleted = Array.isArray(mergedSnapshot.aspire_deleted_notices_v1)
        ? mergedSnapshot.aspire_deleted_notices_v1
        : [];
      const mergedDeleted = Array.from(new Set([...remoteDeleted, ...incomingDeleted])).slice(-200);
      const deletedSet = new Set(mergedDeleted);
      mergedSnapshot.aspire_deleted_notices_v1 = mergedDeleted;

      if (Array.isArray(mergedSnapshot.aspire_notices_list) || remoteNotices.length > 0) {
        const incomingNotices = Array.isArray(mergedSnapshot.aspire_notices_list)
          ? mergedSnapshot.aspire_notices_list
          : [];
        const byId = new Map();
        for (const n of remoteNotices) {
          if (n && n.id && !deletedSet.has(n.id)) byId.set(n.id, n);
        }
        for (const n of incomingNotices) {
          if (!n || !n.id || deletedSet.has(n.id)) continue;
          const prev = byId.get(n.id);
          byId.set(n.id, prev ? { ...prev, ...n, read: Boolean(prev.read && n.read) } : n);
        }
        mergedSnapshot.aspire_notices_list = Array.from(byId.values())
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .slice(0, 100);
      }
    } catch {}
  }

  const entries = Object.entries(mergedSnapshot).filter(([, value]) => value !== undefined);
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
      if (isMissingTableError(error) || isPermissionError(error)) {
        return { saved: false, needsSetup: true, reason: error.message || 'Run supabase_setup.sql in Supabase SQL Editor first.' };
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

/**
 * Immediately register or update a single user in Supabase (public.app_users + app_state).
 */
export async function registerUserInSupabase(user = {}, env = process.env) {
  const email = String(user?.email || '').trim().toLowerCase();
  const password = String(user?.password || '').trim();
  if (!email || !password) {
    throw new Error('User email and password are required.');
  }

  let role = String(user?.role || 'student').trim().toLowerCase();
  if (role === 'faculty') role = 'teacher';
  if (!['student', 'teacher', 'parent', 'admin'].includes(role)) role = 'student';

  const now = new Date().toISOString();
  const id = String(user.id || `${role}-${Date.now()}`);
  const meta = {
    ...(user.batches ? { batches: user.batches } : {}),
    ...(user.subjects ? { subjects: user.subjects } : {}),
    ...(user.subject ? { subject: user.subject } : {}),
    ...(user.linkedChild ? { linkedChild: user.linkedChild } : {}),
    ...(user.linkedChildName ? { linkedChildName: user.linkedChildName } : {}),
    ...(user.linkedChildRoll ? { linkedChildRoll: user.linkedChildRoll } : {}),
    ...(user.linkedChildCourse ? { linkedChildCourse: user.linkedChildCourse } : {}),
    ...(user.parentName ? { parentName: user.parentName } : {}),
    ...(user.parentPhone ? { parentPhone: user.parentPhone } : {})
  };

  const supabase = createSupabaseServerClient(env);

  const row = {
    id,
    email,
    name: String(user.name || 'ASPIRE User').trim(),
    role,
    password,
    course: user.course || null,
    roll_number: user.rollNumber || user.roll || null,
    phone: user.phone || null,
    blood_group: user.bloodGroup || null,
    avatar_url: user.avatar || null,
    status: user.status || 'Active',
    meta,
    updated_at: now
  };

  const { error: userErr } = await supabase
    .from('app_users')
    .upsert(row, { onConflict: 'email' });

  if (userErr) {
    if (isMissingTableError(userErr) || isPermissionError(userErr)) {
      return { registered: false, needsSetup: true, reason: userErr.message || 'Run supabase_setup.sql in Supabase SQL Editor first.' };
    }
    throw new Error(userErr.message || 'Failed to register user in Supabase.');
  }

  // Also merge into app_state creds & users map immediately so full-state hydration stays in sync
  const { data: existingRows } = await supabase
    .from('app_state')
    .select('key, value')
    .in('key', ['aspire_creds_v1', 'aspire_users_v1']);

  const stateMap = {};
  for (const r of (existingRows || [])) {
    if (r?.key) stateMap[r.key] = r.value;
  }

  const creds = (stateMap.aspire_creds_v1 && typeof stateMap.aspire_creds_v1 === 'object') ? { ...stateMap.aspire_creds_v1 } : {};
  const users = (stateMap.aspire_users_v1 && typeof stateMap.aspire_users_v1 === 'object') ? { ...stateMap.aspire_users_v1 } : {};

  creds[email] = password;
  users[email] = {
    id,
    name: row.name,
    email,
    password,
    role,
    avatar: row.avatar_url || '',
    course: row.course || '',
    rollNumber: row.roll_number || '',
    phone: row.phone || '',
    bloodGroup: row.blood_group || '',
    status: row.status,
    ...meta,
    createdAt: user.createdAt || now
  };

  await supabase.from('app_state').upsert([
    { key: 'aspire_creds_v1', value: creds, updated_at: now },
    { key: 'aspire_users_v1', value: users, updated_at: now }
  ], { onConflict: 'key' });

  return { registered: true, id, email, role };
}

/**
 * Authenticate a user against Supabase public.app_users and fallback app_state credential stores.
 */
export async function authenticateUserInSupabase(email, password, env = process.env) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '').trim();
  if (!cleanEmail || !cleanPass) {
    return { authenticated: false };
  }

  const cfg = getSupabaseServerConfig(env);
  if (!cfg.configured) {
    return { authenticated: false, configured: false };
  }

  const supabase = createSupabaseServerClient(env);

  // 1. Direct lookup in structured public.app_users table
  const { data: userRow, error: userErr } = await supabase
    .from('app_users')
    .select('*')
    .ilike('email', cleanEmail)
    .maybeSingle();

  if (userErr && !isMissingTableError(userErr)) {
    throw new Error(userErr.message || 'Supabase auth lookup failed.');
  }

  if (userRow && String(userRow.password || '').trim() === cleanPass) {
    const meta = (userRow.meta && typeof userRow.meta === 'object') ? userRow.meta : {};
    return {
      authenticated: true,
      user: {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        role: userRow.role,
        course: userRow.course || '',
        rollNumber: userRow.roll_number || '',
        phone: userRow.phone || '',
        bloodGroup: userRow.blood_group || '',
        avatar: userRow.avatar_url || '',
        ...meta
      }
    };
  }

  // 2. Fallback check against app_state snapshots (in case user was synced via snapshot)
  const { data: stateRows, error: stateErr } = await supabase
    .from('app_state')
    .select('key, value')
    .in('key', ['aspire_creds_v1', 'aspire_users_v1', 'aspire_students_list', 'aspire_teachers_list', 'aspire_parents_list']);

  if (stateErr) {
    if (isMissingTableError(stateErr)) {
      return { authenticated: false, needsSetup: true };
    }
    throw new Error(stateErr.message || 'Supabase state lookup failed.');
  }

  const map = {};
  for (const r of (stateRows || [])) {
    if (r?.key) map[r.key] = r.value;
  }

  const creds = (map.aspire_creds_v1 && typeof map.aspire_creds_v1 === 'object') ? map.aspire_creds_v1 : {};
  const usersMap = (map.aspire_users_v1 && typeof map.aspire_users_v1 === 'object') ? map.aspire_users_v1 : {};

  if (creds[cleanEmail] !== undefined && String(creds[cleanEmail]).trim() === cleanPass) {
    const u = usersMap[cleanEmail];
    if (u) {
      return { authenticated: true, user: u };
    }
    return {
      authenticated: true,
      user: { id: `usr-${cleanEmail}`, email: cleanEmail, role: 'student', name: cleanEmail.split('@')[0] }
    };
  }

  const listSources = [
    { key: 'aspire_students_list', role: 'student' },
    { key: 'aspire_teachers_list', role: 'teacher' },
    { key: 'aspire_parents_list', role: 'parent' }
  ];

  for (const src of listSources) {
    const arr = Array.isArray(map[src.key]) ? map[src.key] : [];
    const found = arr.find(item =>
      String(item?.email || '').trim().toLowerCase() === cleanEmail &&
      String(item?.password || '').trim() === cleanPass
    );
    if (found) {
      return {
        authenticated: true,
        user: {
          ...found,
          role: found.role || src.role
        }
      };
    }
  }

  return { authenticated: false };
}
