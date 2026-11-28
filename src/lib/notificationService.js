import { Capacitor, registerPlugin } from '@capacitor/core';
import { isMarketingUnsubscribed } from './consentService';
import { broadcastDataChange } from './syncEvents';
import { dispatchFcmPush } from './fcmClient';
import { dispatchWebPush } from './webPushClient';

const NativeAppPermissions = registerPlugin('AppPermissions');
const NOTICES_STORAGE_KEY = 'aspire_notices_list';
const DELETED_NOTICES_KEY = 'aspire_deleted_notices_v1';
const READ_NOTICES_KEY = 'aspire_read_notices_v1';

// BroadcastChannel for instant same-browser cross-tab synchronization
let noticesBroadcastChannel = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    noticesBroadcastChannel = new BroadcastChannel('aspire_notices_channel');
  }
} catch (e) {
  console.warn('BroadcastChannel not supported:', e);
}

/**
 * Triggers a real, native OS/system notification pop-up (Heads-up notification banner).
 * On Android: Uses AppPermissionsPlugin NotificationCompat with HIGH importance channel for a heads-up banner pop-up.
 * On Browser: Uses HTML5 Notification API.
 */
export async function sendSystemNotification({ title, message, body, id, category }) {
  const notifTitle = title || '📢 Aspire Learning Centre';
  const notifMessage = message || body || 'New notice posted by Aspire Learning Centre';
  const rawId = id ? String(id) : String(Date.now());
  const notifId = id
    ? (typeof id === 'number' ? id : Math.abs(rawId.split('').reduce((a, b) => (a << 5) - a + b.charCodeAt(0), 0)))
    : Date.now();
  const notifCategory = category || 'General';

  const triggerOpen = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aspire:open-notifications', {
        detail: { data: { noticeId: rawId, category: notifCategory } }
      }));
    }
  };

  // 1. Android Native via Capacitor bridge
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await NativeAppPermissions.showSystemNotification({
        title: notifTitle,
        message: notifMessage,
        body: notifMessage,
        id: rawId,
        category: notifCategory
      });
      return res;
    } catch (err) {
      console.warn('[NotificationService] Native Android notification call failed:', err);
    }
  }

  // 2. Web & iOS Home Screen PWA Notification Fallback
  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      let perm = Notification.permission;
      if (perm !== 'granted' && perm !== 'denied') {
        perm = await Notification.requestPermission();
      }
      if (perm === 'granted') {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          try {
            const reg = await navigator.serviceWorker.ready;
            if (reg && typeof reg.showNotification === 'function') {
              await reg.showNotification(notifTitle, {
                body: notifMessage,
                icon: '/logo.png',
                badge: '/logo.png',
                tag: String(notifId),
                renotify: true,
                vibrate: [200, 100, 200],
                data: {
                  noticeId: rawId,
                  category: notifCategory,
                  url: '/'
                }
              });
              return { success: true };
            }
          } catch (swErr) {
            console.warn('[NotificationService] SW showNotification fallback:', swErr);
          }
        }

        const notif = new Notification(notifTitle, {
          body: notifMessage,
          icon: '/logo.png',
          badge: '/logo.png',
          tag: String(notifId),
          vibrate: [200, 100, 200]
        });
        notif.onclick = () => {
          window.focus();
          notif.close();
          triggerOpen();
        };
        return { success: true };
      }
    }
  } catch (err) {
    console.warn('[NotificationService] Web notification failed:', err);
  }

  return { success: false };
}

/**
 * Read deleted notice IDs so deleted notices stay deleted across syncs.
 */
export function getDeletedNoticeIds() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(DELETED_NOTICES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getReadNoticeIds() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(READ_NOTICES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Mark one or more notice IDs as read persistently (both read-set and stored list).
 */
export function markNoticesRead(ids = []) {
  if (typeof localStorage === 'undefined') return [];
  const targetIds = new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean));
  if (targetIds.size === 0) return getStoredNotices();

  try {
    const mergedRead = Array.from(new Set([...getReadNoticeIds(), ...targetIds])).slice(-200);
    localStorage.setItem(READ_NOTICES_KEY, JSON.stringify(mergedRead));
  } catch {}

  const updated = getStoredNotices().map(n =>
    targetIds.has(n.id) ? { ...n, read: true } : n
  );
  saveStoredNotices(updated);
  return updated;
}

/**
 * Read persisted notices from localStorage cleanly (excluding legacy mock IDs and deleted IDs).
 */
export function getStoredNotices() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const saved = localStorage.getItem(NOTICES_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    const deletedIds = new Set(getDeletedNoticeIds());
    const readIds = new Set(getReadNoticeIds());
    const byId = new Map();
    for (const n of parsed) {
      if (!n || !n.id || String(n.id).startsWith('n-') || deletedIds.has(n.id)) continue;
      if (!byId.has(n.id)) {
        byId.set(n.id, {
          ...n,
          read: Boolean(n.read || readIds.has(n.id)),
          courses: n.courses || n.targetCourses || ['All Courses']
        });
      }
    }
    return Array.from(byId.values())
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
  } catch {
    return [];
  }
}

/**
 * Synchronously persist notice array to localStorage.
 */
export function saveStoredNotices(list) {
  if (typeof localStorage === 'undefined') return [];
  const clean = (Array.isArray(list) ? list : []).filter(n => n && n.id && !String(n.id).startsWith('n-'));
  try {
    localStorage.setItem(NOTICES_STORAGE_KEY, JSON.stringify(clean));
  } catch (e) {
    console.warn('[NotificationService] Failed to save notices:', e);
  }
  return clean;
}

function normalizeNoticePayload(rawNotice) {
  const courses = Array.isArray(rawNotice?.courses) && rawNotice.courses.length > 0
    ? rawNotice.courses
    : Array.isArray(rawNotice?.targetCourses) && rawNotice.targetCourses.length > 0
      ? rawNotice.targetCourses
      : ['All Courses'];

  return {
    id: rawNotice?.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: String(rawNotice?.title || 'Aspire Notice').trim(),
    message: String(rawNotice?.message || '').trim(),
    category: rawNotice?.category || 'General',
    courses,
    targetCourses: courses,
    ...(Array.isArray(rawNotice?.targetRoles) ? { targetRoles: rawNotice.targetRoles } : {}),
    ...(rawNotice?.targetStudentId !== undefined ? { targetStudentId: rawNotice.targetStudentId } : {}),
    ...(rawNotice?.targetStudentName ? { targetStudentName: rawNotice.targetStudentName } : {}),
    ...(rawNotice?.targetStudentEmail ? { targetStudentEmail: rawNotice.targetStudentEmail } : {}),
    priority: rawNotice?.priority || 'normal',
    timestamp: rawNotice?.timestamp || 'Just now',
    date: rawNotice?.date || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    read: Boolean(rawNotice?.read),
    createdAt: rawNotice?.createdAt || Date.now()
  };
}

/**
 * Synchronously persist a targeted notice, broadcast it locally/across tabs, and schedule Cloudinary DB sync.
 */
export function publishTargetedNotice(rawNotice) {
  const notice = normalizeNoticePayload(rawNotice);
  const current = getStoredNotices();
  const next = [notice, ...current.filter(n => n.id !== notice.id)];
  saveStoredNotices(next);

  broadcastNotice(notice);
  broadcastDataChange('notices', { notice, action: 'publish' });
  dispatchFcmPush(notice);
  dispatchWebPush(notice);
  return notice;
}

/**
 * Atomically persist and broadcast multiple targeted notices (e.g. per-student attendance alerts).
 */
export function publishTargetedNoticesBatch(rawNotices = []) {
  const normalized = (Array.isArray(rawNotices) ? rawNotices : [])
    .filter(Boolean)
    .map(normalizeNoticePayload);
  if (normalized.length === 0) return [];

  const newIds = new Set(normalized.map(n => n.id));
  const current = getStoredNotices().filter(n => !newIds.has(n.id));
  saveStoredNotices([...normalized, ...current]);

  normalized.forEach(notice => broadcastNotice(notice));
  broadcastDataChange('notices', { action: 'batch-publish', count: normalized.length });
  dispatchFcmPush(normalized);
  dispatchWebPush(normalized);
  return normalized;
}

/**
 * Synchronously delete a notice from localStorage, record deletion ID, notify listeners, and sync to Cloudinary.
 */
export function deleteStoredNotice(noticeId) {
  if (!noticeId) return [];
  const next = getStoredNotices().filter(n => n.id !== noticeId);
  saveStoredNotices(next);

  try {
    const deleted = getDeletedNoticeIds();
    if (!deleted.includes(noticeId)) {
      localStorage.setItem(DELETED_NOTICES_KEY, JSON.stringify([...deleted, noticeId].slice(-100)));
    }
  } catch {}

  if (noticesBroadcastChannel) {
    try {
      noticesBroadcastChannel.postMessage({ type: 'DELETE_NOTICE', noticeId });
    } catch {}
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aspire:delete-notice', { detail: { noticeId } }));
  }
  broadcastDataChange('notices', { deletedNoticeId: noticeId, action: 'delete' });
  return next;
}

/**
 * Broadcasts a newly created notice across:
 * 1. BroadcastChannel (for other tabs on the same browser)
 * 2. Local CustomEvent (for active components in the current window)
 *
 * NOTE: The posting admin does NOT receive a popup for their own notice.
 */
export function broadcastNotice(notice) {
  if (!notice) return;

  // 1. BroadcastChannel for other tabs on the same browser
  if (noticesBroadcastChannel) {
    try {
      noticesBroadcastChannel.postMessage({
        type: 'NEW_NOTICE',
        notice
      });
    } catch (e) {}
  }

  // 2. Local CustomEvent for components in current window
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aspire:new-notice', { detail: { notice } }));
  }
}

/**
 * Listen for notices broadcasted from other tabs or admin.
 * Connects to:
 * 1. BroadcastChannel
 * 2. Local CustomEvent
 */
export function subscribeToNoticeBroadcasts(onNoticeReceived, onNoticeDeleted) {
  const deliverNotice = (notice) => {
    if (!notice) return;
    const cat = (notice.category || '').toLowerCase();
    if ((cat === 'promotional' || cat === 'marketing' || cat === 'seminar') && isMarketingUnsubscribed()) {
      console.log('[NotificationService] Suppressed promotional notice per user unsubscribe preference:', notice.title);
      return;
    }
    if (typeof onNoticeReceived === 'function') {
      onNoticeReceived(notice);
    }
  };

  // 1. BroadcastChannel (same browser multi-tab)
  const channelListener = (event) => {
    if (event?.data?.type === 'NEW_NOTICE' && event?.data?.notice) {
      deliverNotice(event.data.notice);
    } else if (event?.data?.type === 'DELETE_NOTICE' && event?.data?.noticeId && typeof onNoticeDeleted === 'function') {
      onNoticeDeleted(event.data.noticeId);
    }
  };

  // 2. Window CustomEvent
  const windowListener = (event) => {
    if (event?.detail?.notice) {
      deliverNotice(event.detail.notice);
    }
  };

  const deleteWindowListener = (event) => {
    if (event?.detail?.noticeId && typeof onNoticeDeleted === 'function') {
      onNoticeDeleted(event.detail.noticeId);
    }
  };

  if (noticesBroadcastChannel) {
    noticesBroadcastChannel.addEventListener('message', channelListener);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('aspire:new-notice', windowListener);
    window.addEventListener('aspire:delete-notice', deleteWindowListener);
  }

  return () => {
    if (noticesBroadcastChannel) {
      noticesBroadcastChannel.removeEventListener('message', channelListener);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('aspire:new-notice', windowListener);
      window.removeEventListener('aspire:delete-notice', deleteWindowListener);
    }
  };
}
