import crypto from 'node:crypto';
import {
  loadFcmDevicesFromSupabase,
  registerFcmDeviceInSupabase,
  pruneFcmTokensInSupabase
} from './supabaseNode.js';
import { doesRecipientMatchNotice } from './noticeTargeting.js';

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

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

export async function getFcmStatus(env = process.env) {
  const fcm = getFcmServerConfig(env);
  let registeredCount = 0;
  try {
    const tokens = await loadFcmDevicesFromSupabase(env);
    registeredCount = tokens.length;
  } catch {}

  return {
    configured: fcm.configured,
    projectId: fcm.projectId || null,
    registeredCount,
    tokenStore: 'supabase'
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

  return await registerFcmDeviceInSupabase(entry, env);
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

  const devices = await loadFcmDevicesFromSupabase(env);
  if (devices.length === 0) {
    return { sent: 0, matchedDevices: 0, reason: 'No registered FCM devices yet.' };
  }

  const accessToken = await fetchGoogleAccessToken(fcm);
  const endpoint = `https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`;

  let sent = 0;
  let failed = 0;
  const invalidTokens = new Set();

  for (const notice of noticesList) {
    const targets = devices.filter(device => device?.token && doesRecipientMatchNotice(device, notice));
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
    await pruneFcmTokensInSupabase(Array.from(invalidTokens), env);
  }

  return { sent, failed, pruned: invalidTokens.size };
}
