import { createRequire } from 'node:module';
import { createSupabaseServerClient, getSupabaseServerConfig } from './supabaseNode.js';
import { doesRecipientMatchNotice } from './noticeTargeting.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const WEB_PUSH_STATE_KEY = 'aspire_web_push_subs_v1';

export function getWebPushServerConfig(env = process.env) {
  const publicKey = (env.VAPID_PUBLIC_KEY || env.VITE_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (env.VAPID_SUBJECT || 'mailto:aspirelearningcentre@outlook.com').trim();
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject
  };
}

async function loadWebPushSubscriptions(env = process.env) {
  const cfg = getSupabaseServerConfig(env);
  if (!cfg.configured) return [];

  const supabase = createSupabaseServerClient(env);
  const { data, error } = await supabase
    .from('app_state')
    .select('value')
    .eq('key', WEB_PUSH_STATE_KEY)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load web push subscriptions: ${error.message}`);
  }

  const list = data?.value?.subscriptions;
  return Array.isArray(list) ? list : [];
}

async function saveWebPushSubscriptions(subscriptions, env = process.env) {
  const supabase = createSupabaseServerClient(env);
  const clean = Array.isArray(subscriptions) ? subscriptions : [];
  const { error } = await supabase
    .from('app_state')
    .upsert({
      key: WEB_PUSH_STATE_KEY,
      value: {
        subscriptions: clean,
        updatedAt: new Date().toISOString()
      },
      updated_at: new Date().toISOString()
    }, { onConflict: 'key' });

  if (error) {
    throw new Error(`Failed to save web push subscriptions: ${error.message}`);
  }
  return clean.length;
}

export async function getWebPushStatus(env = process.env) {
  const cfg = getWebPushServerConfig(env);
  let registeredCount = 0;
  try {
    const subs = await loadWebPushSubscriptions(env);
    registeredCount = subs.length;
  } catch {}

  return {
    configured: cfg.configured,
    publicKey: cfg.publicKey || null,
    registeredCount,
    store: 'supabase'
  };
}

export async function registerWebPushSubscription(payload = {}, env = process.env) {
  const sub = payload.subscription;
  const endpoint = String(sub?.endpoint || '').trim();
  if (!endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
    throw new Error('Valid Web Push subscription object is required.');
  }

  const entry = {
    endpoint,
    subscription: {
      endpoint,
      expirationTime: sub.expirationTime ?? null,
      keys: {
        p256dh: String(sub.keys.p256dh),
        auth: String(sub.keys.auth)
      }
    },
    platform: String(payload.platform || 'web'),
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

  const existing = await loadWebPushSubscriptions(env);
  const filtered = existing.filter(item => item?.endpoint !== endpoint);
  filtered.push(entry);
  const total = await saveWebPushSubscriptions(filtered, env);
  return { saved: true, total };
}

export async function sendTargetedWebPushNotifications(payload = {}, env = process.env) {
  const cfg = getWebPushServerConfig(env);
  if (!cfg.configured) {
    return {
      sent: 0,
      skipped: true,
      reason: 'VAPID Web Push credentials are not configured yet.'
    };
  }

  const noticesList = Array.isArray(payload.notices)
    ? payload.notices
    : (payload.notice ? [payload.notice] : []);
  if (noticesList.length === 0) {
    return { sent: 0, matchedSubscriptions: 0 };
  }

  const subscriptions = await loadWebPushSubscriptions(env);
  if (subscriptions.length === 0) {
    return { sent: 0, matchedSubscriptions: 0, reason: 'No registered Web Push subscribers yet.' };
  }

  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);

  let sent = 0;
  let failed = 0;
  const invalidEndpoints = new Set();

  for (const notice of noticesList) {
    const targets = subscriptions.filter(sub => sub?.endpoint && doesRecipientMatchNotice(sub, notice));
    for (const target of targets) {
      const title = String(notice.title || 'Aspire Learning Centre');
      const body = String(notice.message || 'You have a new update.');
      const pushPayload = JSON.stringify({
        title,
        body,
        message: body,
        noticeId: String(notice.id || ''),
        category: String(notice.category || 'General')
      });

      try {
        await webpush.sendNotification(target.subscription, pushPayload, { TTL: 86400 });
        sent += 1;
      } catch (err) {
        failed += 1;
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          invalidEndpoints.add(target.endpoint);
        }
      }
    }
  }

  if (invalidEndpoints.size > 0) {
    const remaining = subscriptions.filter(s => s?.endpoint && !invalidEndpoints.has(s.endpoint));
    await saveWebPushSubscriptions(remaining, env);
  }

  return { sent, failed, pruned: invalidEndpoints.size };
}
