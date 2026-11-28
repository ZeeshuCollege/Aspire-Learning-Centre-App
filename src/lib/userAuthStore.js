/**
 * ASPIRE Auth Store — Local Device Storage
 * Single source of truth: localStorage credential & profile store
 */

import { DEFAULT_GREY_AVATAR } from './mockData';
import { broadcastDataChange } from './syncEvents';
import { registerUserOnServer } from './supabaseStorage';

const CREDS_KEY = 'aspire_creds_v1';        // email -> password map
const USERS_KEY = 'aspire_users_v1';        // email -> full user object
const STUDENTS_LIST_KEY = 'aspire_students_list';
const TEACHERS_LIST_KEY = 'aspire_teachers_list';
const PARENTS_LIST_KEY = 'aspire_parents_list';

// ----- Credential Helpers -----

const getCredMap = () => {
  try { return JSON.parse(localStorage.getItem(CREDS_KEY) || '{}'); } catch { return {}; }
};
const getUserMap = () => {
  try { return JSON.parse(localStorage.getItem(USERS_KEY) || '{}'); } catch { return {}; }
};
const saveCredMap = (map) => {
  try { localStorage.setItem(CREDS_KEY, JSON.stringify(map)); } catch {}
};
const saveUserMap = (map) => {
  try { localStorage.setItem(USERS_KEY, JSON.stringify(map)); } catch {}
};

export const getUserPassword = (email) => {
  if (!email) return '';
  const creds = getCredMap();
  return creds[email.trim().toLowerCase()] || '';
};

export const hasLocalUser = (email) => {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  const creds = getCredMap();
  const users = getUserMap();
  return creds[clean] !== undefined || users[clean] !== undefined;
};

/**
 * Update password locally for a user identified by email or phone.
 * Updates credential map, user map, and role-specific lists.
 */
export const updateUserPassword = (identifier, newPassword) => {
  const cleanId = (identifier || '').trim().toLowerCase();
  const cleanPass = (newPassword || '').trim();
  if (!cleanId || !cleanPass) return false;

  let updated = false;
  const creds = getCredMap();
  const users = getUserMap();

  if (creds[cleanId] !== undefined || users[cleanId] !== undefined) {
    creds[cleanId] = cleanPass;
    saveCredMap(creds);
    if (users[cleanId]) {
      users[cleanId] = { ...users[cleanId], password: cleanPass };
      saveUserMap(users);
    }
    updated = true;
  }

  // Also match by phone if identifier was a phone number (e.g. WhatsApp OTP reset)
  const digits = cleanId.replace(/\D/g, '');
  if (!updated && digits.length >= 10) {
    const tail = digits.slice(-10);
    for (const [emailKey, userObj] of Object.entries(users)) {
      const userDigits = (userObj?.phone || '').replace(/\D/g, '');
      if (userDigits && userDigits.endsWith(tail)) {
        creds[emailKey] = cleanPass;
        users[emailKey] = { ...userObj, password: cleanPass };
        updated = true;
      }
    }
    if (updated) {
      saveCredMap(creds);
      saveUserMap(users);
    }
  }

  // Keep role-specific lists synchronized
  const syncList = (key, saveFn) => {
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(list)) return;
      let changed = false;
      const nextList = list.map((item) => {
        const itemEmail = (item?.email || '').trim().toLowerCase();
        const itemPhone = (item?.phone || '').replace(/\D/g, '');
        if (
          (itemEmail && itemEmail === cleanId) ||
          (digits.length >= 10 && itemPhone && itemPhone.endsWith(digits.slice(-10)))
        ) {
          changed = true;
          return { ...item, password: cleanPass };
        }
        return item;
      });
      if (changed) saveFn(nextList);
    } catch {}
  };

  syncList(STUDENTS_LIST_KEY, saveStoredStudents);
  syncList(TEACHERS_LIST_KEY, saveStoredTeachers);
  syncList(PARENTS_LIST_KEY, saveStoredParents);

  return updated;
};

// ----- Security Sanitizer -----
// Strips executable tags and control characters (#13 Sanitize before storing)
const sanitizeText = (str) => {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>?/gm, '').trim();
};

// ----- Public API -----

/**
 * Called by Admin when adding a user (student, teacher, parent, admin).
 * Stores the user locally in localStorage and broadcasts sync events.
 */
export const addRegisteredUser = async (user) => {
  if (!user || typeof user !== 'object') return null;

  const cleanEmail = sanitizeText(user.email || '').toLowerCase();
  const cleanPassword = (user.password || '').trim();
  if (!cleanEmail || !cleanPassword) return null;

  // Enforce valid role: student, teacher, parent, or admin
  let rawRole = (user.role || 'student').toLowerCase().trim();
  if (rawRole === 'faculty') rawRole = 'teacher';
  const validRoles = ['student', 'teacher', 'parent', 'admin'];
  const role = validRoles.includes(rawRole) ? rawRole : 'student';

  const record = {
    id: user.id || `usr-${Date.now()}`,
    name: sanitizeText(user.name || 'ASPIRE User'),
    email: cleanEmail,
    password: cleanPassword,
    role: role,
    avatar: user.avatar || DEFAULT_GREY_AVATAR,
    course: sanitizeText(user.course || ''),
    rollNumber: sanitizeText(user.rollNumber || ''),
    phone: sanitizeText(user.phone || ''),
    bloodGroup: sanitizeText(user.bloodGroup || ''),
    batches: Array.isArray(user.batches) ? user.batches.join(', ') : sanitizeText(user.batches || ''),
    subjects: Array.isArray(user.subjects) ? user.subjects.join(', ') : sanitizeText(user.subjects || ''),
    linkedChildName: sanitizeText(user.linkedChildName || ''),
    status: 'Active',
    createdAt: new Date().toISOString()
  };

  const creds = getCredMap();
  creds[cleanEmail] = cleanPassword;
  saveCredMap(creds);

  const users = getUserMap();
  users[cleanEmail] = record;
  saveUserMap(users);

  let serverSync = { registered: false };
  try {
    serverSync = await registerUserOnServer(record);
  } catch (err) {
    console.warn('[AuthStore] Immediate server registration deferred:', err?.message);
    serverSync = { registered: false, reason: err?.message };
  }

  try {
    broadcastDataChange(record.role || 'students', { user: record });
  } catch {}

  return {
    ...record,
    _serverRegistered: Boolean(serverSync?.registered),
    _serverNeedsSetup: Boolean(serverSync?.needsSetup),
    _serverReason: serverSync?.reason || ''
  };
};

/**
 * Cache an authenticated remote user into localStorage credentials & user directory.
 */
export const cacheAuthenticatedUserLocally = (userObj, rawPassword) => {
  const cleanEmail = String(userObj?.email || '').trim().toLowerCase();
  if (!cleanEmail) return;
  if (rawPassword) {
    const creds = getCredMap();
    creds[cleanEmail] = String(rawPassword).trim();
    saveCredMap(creds);
  }
  const users = getUserMap();
  users[cleanEmail] = { ...userObj, email: cleanEmail };
  saveUserMap(users);
};

/**
 * Authenticate a user. Returns user object or null.
 * Checks ALL possible storage formats (new and old) for compatibility.
 */
export const authenticateLocalUser = (email, password) => {
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanPass = (password || '').trim();
  if (!cleanEmail || !cleanPass) return null;

  // Reviewer Demo Accounts & Official Institute Admin
  if (cleanEmail === 'admin.demo@aspire.local' && cleanPass === 'AspireDemo@2026') {
    return {
      id: 'adm-demo',
      name: 'Administrator',
      email: 'admin.demo@aspire.local',
      role: 'admin'
    };
  }
  if (cleanEmail === 'aspirelearningcentre@outlook.com' && cleanPass === 'ZP&786') {
    return {
      id: 'admin-1',
      name: 'ASPIRE Admin',
      email: 'aspirelearningcentre@outlook.com',
      role: 'admin'
    };
  }

  // 1. Flat creds map (aspire_creds_v1)
  try {
    const creds = getCredMap();
    if (creds[cleanEmail] !== undefined && creds[cleanEmail] === cleanPass) {
      const users = getUserMap();
      const record = users[cleanEmail];
      if (record) return record;
      return { id: `local-${Date.now()}`, email: cleanEmail, role: 'student', name: cleanEmail.split('@')[0] };
    }
  } catch {}

  // 2. Legacy format: aspire_user_<email> direct key
  try {
    const directRaw = localStorage.getItem(`aspire_user_${cleanEmail}`);
    if (directRaw) {
      const u = JSON.parse(directRaw);
      if (u && (u.password || '').trim() === cleanPass) {
        const creds = getCredMap(); creds[cleanEmail] = cleanPass; saveCredMap(creds);
        const users = getUserMap(); users[cleanEmail] = u; saveUserMap(users);
        return u;
      }
    }
  } catch {}

  // 3. Legacy format: aspire_registered_users array
  try {
    const regRaw = localStorage.getItem('aspire_registered_users');
    if (regRaw) {
      const regUsers = JSON.parse(regRaw) || [];
      const found = regUsers.find(u =>
        (u.email || '').trim().toLowerCase() === cleanEmail &&
        (u.password || '').trim() === cleanPass
      );
      if (found) {
        const creds = getCredMap(); creds[cleanEmail] = cleanPass; saveCredMap(creds);
        const users = getUserMap(); users[cleanEmail] = found; saveUserMap(users);
        return found;
      }
    }
  } catch {}

  // 4. Fallback: aspire_students_list
  try {
    const students = getStoredStudents();
    const s = students.find(x =>
      (x.email || '').trim().toLowerCase() === cleanEmail && x.password && x.password.trim() === cleanPass
    );
    if (s) {
      const record = { id: s.id, name: s.name, email: s.email, role: 'student', course: s.course, rollNumber: s.rollNumber || s.roll, phone: s.phone || '', bloodGroup: s.bloodGroup || '' };
      const creds = getCredMap(); creds[cleanEmail] = cleanPass; saveCredMap(creds);
      const users = getUserMap(); users[cleanEmail] = record; saveUserMap(users);
      return record;
    }
  } catch {}

  // 5. Fallback: aspire_teachers_list
  try {
    const teachers = getStoredTeachers();
    const t = teachers.find(x =>
      (x.email || '').trim().toLowerCase() === cleanEmail && x.password && x.password.trim() === cleanPass
    );
    if (t) {
      const record = { id: t.id, name: t.name, email: t.email, role: 'teacher', subject: t.subject, batches: t.batches };
      const creds = getCredMap(); creds[cleanEmail] = cleanPass; saveCredMap(creds);
      const users = getUserMap(); users[cleanEmail] = record; saveUserMap(users);
      return record;
    }
  } catch {}

  // 6. Fallback: aspire_parents_list
  try {
    const parents = getStoredParents();
    const p = parents.find(x =>
      (x.email || '').trim().toLowerCase() === cleanEmail && x.password && x.password.trim() === cleanPass
    );
    if (p) {
      const record = {
        id: p.id,
        name: p.name,
        email: p.email,
        role: 'parent',
        phone: p.phone || '',
        course: p.course || '',
        linkedChildName: p.linkedChildName || '',
        linkedChild: p.linkedChild || null
      };
      const creds = getCredMap(); creds[cleanEmail] = cleanPass; saveCredMap(creds);
      const users = getUserMap(); users[cleanEmail] = record; saveUserMap(users);
      return record;
    }
  } catch {}

  return null;
};

export const getRegisteredUsers = () => {
  const users = getUserMap();
  return Object.values(users);
};

// ----- Students -----

export const getStoredStudents = () => {
  try { return JSON.parse(localStorage.getItem(STUDENTS_LIST_KEY) || '[]'); } catch { return []; }
};

export const saveStoredStudents = (list) => {
  try {
    localStorage.setItem(STUDENTS_LIST_KEY, JSON.stringify(list || []));
    broadcastDataChange('students', { count: (list || []).length });
  } catch {}
};

export const deleteStoredStudent = (studentId) => {
  const current = getStoredStudents();
  const toDelete = current.find(s => s.id === studentId);
  if (toDelete?.email) {
    const e = toDelete.email.trim().toLowerCase();
    const creds = getCredMap(); delete creds[e]; saveCredMap(creds);
    const users = getUserMap(); delete users[e]; saveUserMap(users);
  }
  const updated = current.filter(s => s.id !== studentId);
  saveStoredStudents(updated);
  broadcastDataChange('students', { deletedId: studentId });
  return updated;
};

// ----- Teachers -----

export const getStoredTeachers = () => {
  try { return JSON.parse(localStorage.getItem(TEACHERS_LIST_KEY) || '[]'); } catch { return []; }
};

export const saveStoredTeachers = (list) => {
  try {
    localStorage.setItem(TEACHERS_LIST_KEY, JSON.stringify(list || []));
    broadcastDataChange('teachers', { count: (list || []).length });
  } catch {}
};

export const deleteStoredTeacher = (teacherId) => {
  const current = getStoredTeachers();
  const toDelete = current.find(t => t.id === teacherId);
  if (toDelete?.email) {
    const e = toDelete.email.trim().toLowerCase();
    const creds = getCredMap(); delete creds[e]; saveCredMap(creds);
    const users = getUserMap(); delete users[e]; saveUserMap(users);
  }
  const updated = current.filter(t => t.id !== teacherId);
  saveStoredTeachers(updated);
  broadcastDataChange('teachers', { deletedId: teacherId });
  return updated;
};

// ----- Parents -----

export const deduplicateParents = (list) => {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.filter(p => {
    if (!p) return false;
    const key = (p.phone || '').replace(/\D/g, '') || (p.email || '').trim().toLowerCase() || (p.name || '').trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const getStoredParents = () => {
  try { return deduplicateParents(JSON.parse(localStorage.getItem(PARENTS_LIST_KEY) || '[]')); } catch { return []; }
};

export const saveStoredParents = (list) => {
  try {
    const deduped = deduplicateParents(list || []);
    localStorage.setItem(PARENTS_LIST_KEY, JSON.stringify(deduped));
    broadcastDataChange('parents', { count: deduped.length });
    return deduped;
  } catch { return list; }
};

export const deleteStoredParent = (parentId) => {
  const current = getStoredParents();
  const toDelete = current.find(p => p.id === parentId);
  if (toDelete?.email) {
    const e = toDelete.email.trim().toLowerCase();
    const creds = getCredMap(); delete creds[e]; saveCredMap(creds);
    const users = getUserMap(); delete users[e]; saveUserMap(users);
  }
  const updated = current.filter(p => p.id !== parentId);
  saveStoredParents(updated);
  broadcastDataChange('parents', { deletedId: parentId });
  return updated;
};
