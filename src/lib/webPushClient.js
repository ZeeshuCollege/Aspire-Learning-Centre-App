import { Capacitor } from '@capacitor/core';
import { resolveApiBase } from './apiBase';

let swRegistrationPromise = null;
let latestWebPushContext = { user: null, role: 'student' };

export function getWebPushApiBase() {
  if (import.meta.env.VITE_WEBPUSH_API_BASE) {
    return resolveApiBase(import.meta.env.VITE_WEBPUSH_API_BASE, '/api/webpush');
  }
  const cloudBase = resolveApiBase(import.meta.env.VITE_CLOUDINARY_API_BASE, '/api/cloudinary');
  if (/\/cloudinary$/i.test(cloudBase)) {
    return cloudBase.replace(/\/cloudinary$/i, '/webpush');
  }
  return resolveApiBase('/api/webpush', '/api/webpush');
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  const navStandalone = window.navigator?.standalone === true;
  const displayStandalone = typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false;
  return Boolean(navStandalone || displayStandalone);
}

export async function registerServiceWorker() {
  if (Capacitor.isNativePlatform()) return null;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return null;
  if (!('serviceWorker' in navigator)) return null;

  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch((err) => {
        swRegistrationPromise = null;
        console.warn('[WebPush] Service worker registration failed:', err?.message || err);
        return null;
      });
  }
  return swRegistrationPromise;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function resolveVapidPublicKey() {
  const envKey = String(import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  if (envKey) return envKey;

  try {
    const res = await fetch(`${getWebPushApiBase()}/status`);
    if (res.ok) {
      const json = await res.json();
      if (json?.publicKey) return String(json.publicKey).trim();
    }
  } catch {}
  return '';
}

function getFallbackUserContext() {
  const ctx = {
    user: latestWebPushContext.user,
    role: latestWebPushContext.role || 'student'
  };
  if (typeof localStorage === 'undefined') return ctx;
  try {
    const savedRole = localStorage.getItem('aspire_user_role');
    if (savedRole) ctx.role = savedRole;
    if (!ctx.user) {
      const savedProfile = localStorage.getItem(`aspire_${ctx.role}_profile`);
      if (savedProfile) ctx.user = JSON.parse(savedProfile);
    }
  } catch {}
  return ctx;
}

async function postSubscriptionToServer(subscription, user, role) {
  if (!subscription) return { synced: false };
  const ctx = getFallbackUserContext();
  const activeUser = user || ctx.user;
  const activeRole = role || ctx.role || 'student';

  try {
    const res = await fetch(`${getWebPushApiBase()}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: typeof subscription.toJSON === 'function' ? subscription.toJSON() : subscription,
        platform: isIosDevice() ? (isStandalonePwa() ? 'ios-pwa' : 'ios-web') : 'web',
        role: activeRole,
        userId: activeUser?.id,
        email: activeUser?.email,
        name: activeUser?.name,
        course: activeUser?.course || activeUser?.enrolledCourse || '',
        linkedChild: activeUser?.linkedChild || null
      })
    });
    if (!res.ok) return { synced: false };
    return await res.json().catch(() => ({ synced: true }));
  } catch (err) {
    console.warn('[WebPush] Subscription upload failed:', err?.message);
    return { synced: false };
  }
}

export async function subscribeWebPush(user = null, role = null) {
  if (user || role) {
    latestWebPushContext = {
      user: user || latestWebPushContext.user,
      role: role || latestWebPushContext.role
    };
  }
  if (Capacitor.isNativePlatform()) return { supported: false };
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return { supported: false };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { supported: false };
  }
  if (Notification.permission !== 'granted') {
    return { supported: true, permission: Notification.permission };
  }

  try {
    const initialReg = await registerServiceWorker();
    const reg = (await navigator.serviceWorker.ready) || initialReg;
    if (!reg || !reg.pushManager) return { supported: false };

    let subscription = await reg.pushManager.getSubscription();
    if (!subscription) {
      const publicKey = await resolveVapidPublicKey();
      if (!publicKey) {
        return { supported: true, subscribed: false, reason: 'Missing VAPID public key.' };
      }
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
    }

    const syncRes = await postSubscriptionToServer(subscription, user, role);
    return { supported: true, subscribed: true, ...syncRes };
  } catch (err) {
    console.warn('[WebPush] Subscribe error:', err?.message || err);
    return { supported: true, subscribed: false, error: err?.message };
  }
}

export async function syncWebPushSubscription(user, role) {
  latestWebPushContext = { user: user || null, role: role || 'student' };
  if (Capacitor.isNativePlatform()) return { synced: false };
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return { synced: false };
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return { synced: false };

  await registerServiceWorker();
  if (Notification.permission === 'granted' && 'PushManager' in window) {
    return await subscribeWebPush(user, role);
  }
  return { synced: false };
}

export async function dispatchWebPush(noticesOrNotice) {
  if (typeof fetch === 'undefined' || !noticesOrNotice) return { sent: 0 };
  const payload = Array.isArray(noticesOrNotice)
    ? { notices: noticesOrNotice }
    : { notice: noticesOrNotice };

  try {
    const res = await fetch(`${getWebPushApiBase()}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(payload)
    });
    if (!res.ok) return { sent: 0 };
    return await res.json().catch(() => ({ sent: 0 }));
  } catch (err) {
    console.warn('[WebPush] Dispatch call failed:', err?.message);
    return { sent: 0 };
  }
}
