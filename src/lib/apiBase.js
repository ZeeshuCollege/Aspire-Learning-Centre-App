import { Capacitor } from '@capacitor/core';

const DEFAULT_NATIVE_ORIGIN = (
  import.meta.env.VITE_APP_BACKEND_ORIGIN ||
  'https://aspire-learning-centre-app.netlify.app'
).replace(/\/$/, '');

/**
 * Resolve API base URL for browser (relative /api/*) and Capacitor native APK (deployed Netlify origin).
 */
export function resolveApiBase(explicitBase, defaultPath) {
  const cleanExplicit = String(explicitBase || '').trim().replace(/\/$/, '');
  if (/^https?:\/\//i.test(cleanExplicit)) {
    return cleanExplicit;
  }

  const path = cleanExplicit || defaultPath;
  if (Capacitor.isNativePlatform()) {
    return `${DEFAULT_NATIVE_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`;
  }
  return path;
}
