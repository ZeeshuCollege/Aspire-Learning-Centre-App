import { Capacitor, registerPlugin } from '@capacitor/core';
import buildStamp from './otaBuildStamp.json';

const OtaUpdater = registerPlugin('OtaUpdater');

const SUPABASE_BASE = (
  import.meta.env.VITE_SUPABASE_URL ||
  'https://bjueeqzxksechmzxzsqv.supabase.co'
).replace(/\/$/, '');

const OTA_MANIFEST_URL = `${SUPABASE_BASE}/storage/v1/object/public/app-ota/latest.json`;

let isCheckingOta = false;

/**
 * Checks Supabase Storage for a newer OTA bundle on native Android devices,
 * downloads & extracts it in the background, and reloads Capacitor's WebView
 * from the updated bundle without requiring a new APK install.
 */
export async function checkAndApplyOtaUpdate({ onStatus } = {}) {
  if (!Capacitor.isNativePlatform()) {
    return { updated: false, reason: 'web' };
  }
  if (isCheckingOta) {
    return { updated: false, reason: 'in-progress' };
  }

  isCheckingOta = true;
  try {
    const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, {
      cache: 'no-store'
    });
    if (!res.ok) {
      return { updated: false, reason: `manifest_${res.status}` };
    }

    const remote = await res.json().catch(() => null);
    if (!remote?.version || !remote?.bundleUrl) {
      return { updated: false, reason: 'invalid_manifest' };
    }

    const currentInfo = await OtaUpdater.getCurrentVersion().catch(() => ({ version: '' }));
    const currentVersion = currentInfo?.version || '';

    if (currentVersion === remote.version) {
      return { updated: false, reason: 'up_to_date', version: currentVersion };
    }

    // If running the freshly packaged APK (no OTA applied yet), skip older OTA bundles
    const bakedBuiltAt = Number(buildStamp?.builtAt || 0);
    if (!currentVersion && bakedBuiltAt > 0 && Number(remote.builtAt || 0) <= bakedBuiltAt) {
      return { updated: false, reason: 'bundled_is_newer' };
    }

    onStatus?.('downloading', remote);

    const applied = await OtaUpdater.downloadAndApply({
      url: remote.bundleUrl,
      version: remote.version,
      sha256: remote.sha256 || ''
    });

    onStatus?.('applied', remote);
    return { updated: Boolean(applied?.applied), version: remote.version };
  } catch (err) {
    console.warn('[OTA] Update check failed:', err?.message || err);
    return { updated: false, reason: err?.message || 'error' };
  } finally {
    isCheckingOta = false;
  }
}
