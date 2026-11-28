import crypto from 'node:crypto';
import { configureCloudinary } from './cloudinaryNode.js';

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

function normalizeCourse(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const s = raw.trim().toLowerCase();
  if (s.includes('jee')) return 'jee';
  if (s.includes('neet')) return 'neet';
  if (s.includes('mht') || s.includes('cet')) return 'mht-cet';
  if (s.includes('9th') || s === '9' || s.includes('std 9') || s.includes('class 9')) return '9th';
  if (s.includes('10th') || s === '10' || s.includes('std 10') || s.includes('class 10')) return '10th';
  if (s.includes('11th') || s === '11' || s.includes('std 11') || s.includes('class 11')) return '11th';
  if (s.includes('12th') || s === '12' || s.includes('std 12') || s.includes('class 12')) return '12th';
  return s.replace(/[^a-z0-9]/g, '');
}

function parseServiceAccountJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }
}

export function getFcmServerConfig(env = process.env) {
  const fromJson = parseServiceAccountJson(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const projectId = (env.FIREBASE_PROJECT_ID || fromJson?.project_id || '').trim();
  const clientEmail = (env.FIREBASE_CLIENT_EMAIL || fromJson?.client_email || '').trim();
  const rawKey = (env.FIREBASE_PRIVATE_KEY || fromJson?.private_key || '').trim();
  const privateKey = rawKey.includes('\\n') ? rawKey.replace(/\\n/g, '\n') : rawKey;

  return {
    configured: Boolean(projectId && clientEmail && privateKey),
    projectId,
    clientEmail,
    privateKey
  };
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function fetchGoogleAccessToken({ clientEmail, privateKey }) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(JSON.stringify({
    iss: clientEmail,
    scope: FCM_SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const unsignedJwt = `${header}.${claimSet}`;

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `OAuth2 token request failed (${res.status})`);
  }
  return json.access_token;
}

async function loadTokenRegistry(env = process.env) {
  const { cloudinary, config } = configureCloudinary(env);
  const publicId = `${config.baseFolder}/db/fcm-tokens.json`;

  try {
    const meta = await cloudinary.api.resource(publicId, {
      resource_type: 'raw',
      type: 'upload'
    });
    const url = meta?.secure_url || meta?.url;
    if (!url) return [];
    const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`);
    if (!res.ok) return [];
    const parsed = await res.json().catch(() => ({}));
    return Array.isArray(parsed?.tokens) ? parsed.tokens : [];
  } catch (err) {
    if (err?.error?.http_code === 404 || err?.http_code === 404) {
      return [];
    }
    throw err;
  }
}

async function saveTokenRegistry(tokens, env = process.env) {
  const { cloudinary, config } = configureCloudinary(env);
  const publicId = `${config.baseFolder}/db/fcm-tokens.json`;
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    tokens: Array.isArray(tokens) ? tokens : []
  };
  const base64Json = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  const dataUri = `data:application/json;base64,${base64Json}`;

  await cloudinary.uploader.upload(dataUri, {
    public_id: publicId,
    resource_type: 'raw',
    type: 'upload',
    overwrite: true,
    invalidate: true
  });

  return payload.tokens;
}

export async function getFcmStatus(env = process.env) {
  const fcm = getFcmServerConfig(env);
  let registeredCount = 0;
  try {
    const tokens = await loadTokenRegistry(env);
    registeredCount = tokens.length;
  } catch {}

  return {
    configured: fcm.configured,
    projectId: fcm.projectId || null,
    registeredCount
  };
}

export async function registerDeviceToken(payload = {}, env = process.env) {
  const token = String(payload.token || '').trim();
  if (!token) {
    throw new Error('FCM device token is required.');
  }

  const entry = {
    token,
    platform: String(payload.platform || 'android'),
    role: String(payload.role || 'student').toLowerCase(),
    userId: payload.userId !== undefined && payload.userId !== null ? String(payload.userId) : '',
    email: String(payload.email || '').trim().toLowerCase(),
    name: String(payload.name || '').trim(),
    course: String(payload.course || '').trim(),
    linkedChild: payload.linkedChild && typeof payload.linkedChild === 'object'
      ? {
          id: payload.linkedChild.id !== undefined ? String(payload.linkedChild.id) : '',
          name: String(payload.linkedChild.name || '').trim(),
          email: String(payload.linkedChild.email || '').trim().toLowerCase(),
          course: String(payload.linkedChild.course || payload.linkedChild.class || '').trim()
        }
      : null,
    updatedAt: new Date().toISOString()
  };

  const existing = await loadTokenRegistry(env);
  const next = [entry, ...existing.filter(item => item && item.token !== token)].slice(0, 1000);
  await saveTokenRegistry(next, env);

  return { registered: true, totalDevices: next.length };
}

function doesDeviceMatchNotice(device, notice) {
  if (!device?.token || !notice) return false;
  const role = String(device.role || '').toLowerCase();

  // Admins do not get broadcast popups for admin posts
  if (role === 'admin') return false;

  if (Array.isArray(notice.targetRoles) && notice.targetRoles.length > 0) {
    if (!notice.targetRoles.map(r => String(r).toLowerCase()).includes(role)) {
      return false;
    }
  }

  // Individual student/parent targeting
  if (notice.targetStudentId !== undefined || notice.targetStudentEmail || notice.targetStudentName) {
    const targetId = notice.targetStudentId !== undefined ? String(notice.targetStudentId) : '';
    const targetEmail = String(notice.targetStudentEmail || '').trim().toLowerCase();
    const targetName = String(notice.targetStudentName || '').trim().toLowerCase();

    if (role === 'student') {
      return Boolean(
        (targetId && device.userId && targetId === device.userId) ||
        (targetEmail && device.email && targetEmail === device.email) ||
        (targetName && device.name && targetName === device.name.toLowerCase())
      );
    }

    if (role === 'parent') {
      const childId = device.linkedChild?.id || '';
      const childEmail = device.linkedChild?.email || '';
      const childName = String(device.linkedChild?.name || '').toLowerCase();
      if (childId || childEmail || childName) {
        return Boolean(
          (targetId && childId && targetId === childId) ||
          (targetEmail && childEmail && targetEmail === childEmail) ||
          (targetName && childName && targetName === childName)
        );
      }
    }

    if (role === 'teacher') return false;
  }

  if (role === 'teacher') return true;

  const targetCourses = notice.courses || notice.targetCourses;
  if (!Array.isArray(targetCourses) || targetCourses.length === 0) return true;
  if (targetCourses.some(c => {
    const s = String(c).trim().toLowerCase();
    return s === 'all' || s === 'all courses' || s === 'all batches';
  })) {
    return true;
  }

  const deviceCourse = role === 'parent'
    ? (device.linkedChild?.course || device.course)
    : device.course;
  const normDeviceCourse = normalizeCourse(deviceCourse);
  if (!normDeviceCourse) return false;

  return targetCourses.some(c => normalizeCourse(String(c)) === normDeviceCourse);
}

export async function sendTargetedFcmNotifications(payload = {}, env = process.env) {
  const fcm = getFcmServerConfig(env);
  if (!fcm.configured) {
    return {
      sent: 0,
      skipped: true,
      reason: 'Firebase service account credentials are not configured yet.'
    };
  }

  const noticesList = Array.isArray(payload.notices)
    ? payload.notices
    : (payload.notice ? [payload.notice] : []);
  if (noticesList.length === 0) {
    return { sent: 0, matchedDevices: 0 };
  }

  const devices = await loadTokenRegistry(env);
  if (devices.length === 0) {
    return { sent: 0, matchedDevices: 0, reason: 'No registered FCM devices yet.' };
  }

  const accessToken = await fetchGoogleAccessToken(fcm);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`;

  let sent = 0;
  let failed = 0;
  const invalidTokens = new Set();

  for (const notice of noticesList) {
    const targets = devices.filter(device => doesDeviceMatchNotice(device, notice));
    for (const target of targets) {
      const title = String(notice.title || 'Aspire Learning Centre');
      const body = String(notice.message || 'You have a new update.');

      const fcmBody = {
        message: {
          token: target.token,
          notification: { title, body },
          data: {
            noticeId: String(notice.id || ''),
            category: String(notice.category || 'General'),
            title,
            message: body
          },
          android: {
            priority: 'HIGH',
            notification: {
              channel_id: 'aspire_notifications_channel',
              sound: 'default'
            }
          }
        }
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(fcmBody)
      });

      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        const errPayload = await res.json().catch(() => ({}));
        const errCode = errPayload?.error?.details?.[0]?.errorCode || errPayload?.error?.status || '';
        if (errCode === 'UNREGISTERED' || errCode === 'NOT_FOUND') {
          invalidTokens.add(target.token);
        }
      }
    }
  }

  if (invalidTokens.size > 0) {
    const cleaned = devices.filter(d => !invalidTokens.has(d.token));
    await saveTokenRegistry(cleaned, env);
  }

  return { sent, failed, pruned: invalidTokens.size };
}
