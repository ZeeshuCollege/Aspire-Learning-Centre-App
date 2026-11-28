import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { resolveApiBase } from './apiBase';

const FCM_TOKEN_STORAGE_KEY = 'aspire_fcm_device_token';

let listenersBound = false;
let latestUserContext = { user: null, role: 'student' };

export function getFcmApiBase() {
  if (import.meta.env.VITE_FCM_API_BASE) {
    return resolveApiBase(import.meta.env.VITE_FCM_API_BASE, '/api/fcm');
  }
  const cloudBase = resolveApiBase(import.meta.env.VITE_CLOUDINARY_API_BASE, '/api/cloudinary');
  if (/\/cloudinary$/i.test(cloudBase)) {
    return cloudBase.replace(/\/cloudinary$/i, '/fcm');
  }
  return resolveApiBase('/api/fcm', '/api/fcm');
}

export async function syncFcmTokenWithUser(user, role, explicitToken = null) {
  latestUserContext = { user: user || null, role: role || 'student' };
  if (typeof localStorage === 'undefined') return { synced: false };

  const token = explicitToken || localStorage.getItem(FCM_TOKEN_STORAGE_KEY);
  if (!token) return { synced: false };

  try {
    const res = await fetch(`${getFcmApiBase()}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        platform: Capacitor.getPlatform(),
        role: latestUserContext.role,
        userId: user?.id,
        email: user?.email,
        name: user?.name,
        course: user?.course || user?.enrolledCourse || '',
        linkedChild: user?.linkedChild || null
      })
    });
    if (!res.ok) return { synced: false };
    return await res.json().catch(() => ({ synced: true }));
  } catch (err) {
    console.warn('[FCM] Token registration sync failed:', err?.message);
    return { synced: false };
  }
}

export async function initFcmPushNotifications(user, role, onForegroundNotification) {
  latestUserContext = { user: user || null, role: role || 'student' };

  if (!Capacitor.isNativePlatform()) {
    return { supported: false };
  }

  try {
    if (!listenersBound) {
      listenersBound = true;

      PushNotifications.addListener('registration', (token) => {
        if (token?.value) {
          try {
            localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token.value);
          } catch {}
          syncFcmTokenWithUser(latestUserContext.user, latestUserContext.role, token.value);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.warn('[FCM] Native push registration error (ensure google-services.json is configured):', err);
      });

      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        if (typeof onForegroundNotification === 'function') {
          onForegroundNotification(notification);
        }
      });

      PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('aspire:open-notifications', {
            detail: { data: action?.notification?.data || null }
          }));
        }
      });
    }

    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      return { granted: false };
    }

    await PushNotifications.register();
    await syncFcmTokenWithUser(user, role);
    return { granted: true };
  } catch (err) {
    console.warn('[FCM] Push init skipped:', err?.message);
    return { granted: false };
  }
}

export async function dispatchFcmPush(noticesOrNotice) {
  const payload = Array.isArray(noticesOrNotice)
    ? { notices: noticesOrNotice }
    : { notice: noticesOrNotice };

  try {
    const res = await fetch(`${getFcmApiBase()}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await res.json().catch(() => ({ sent: 0 }));
  } catch (err) {
    console.warn('[FCM] Push dispatch notice:', err?.message);
    return { sent: 0 };
  }
}
