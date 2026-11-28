/**
 * ASPIRE Learning Centre - Cloudinary File Storage Service
 * - File storage ONLY (PDFs, images, videos, avatars) via signed direct browser uploads
 * - Structured user details & institute data are stored in Supabase (src/lib/supabaseStorage.js)
 * Never embeds CLOUDINARY_API_SECRET in client code.
 */

import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { resolveApiBase } from './apiBase';

export const CLOUDINARY_CONFIG = {
  cloudName: (import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || 'fgnwkvvn').trim(),
  apiBase: resolveApiBase(import.meta.env.VITE_CLOUDINARY_API_BASE, '/api/cloudinary'),
  baseFolder: (import.meta.env.VITE_CLOUDINARY_BASE_FOLDER || 'aspire').trim()
};

export function isCloudinaryConfigured() {
  return Boolean(CLOUDINARY_CONFIG.cloudName && CLOUDINARY_CONFIG.apiBase);
}

/**
 * Convert a base64 Data URL (e.g. captured camera photo) to a File for Cloudinary upload.
 */
export function dataUrlToFile(dataUrl, fileName = `avatar-${Date.now()}.jpg`) {
  const parts = String(dataUrl || '').split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = window.atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: mime });
}

function inferResourceType(file) {
  const mime = (file?.type || '').toLowerCase();
  const name = (file?.name || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/') || mime.startsWith('audio/')) return 'video';
  if (name.endsWith('.pdf') || name.endsWith('.doc') || name.endsWith('.docx') || name.endsWith('.ppt') || name.endsWith('.pptx') || name.endsWith('.xlsx') || name.endsWith('.csv') || name.endsWith('.zip')) {
    return 'raw';
  }
  return 'auto';
}

/**
 * Request a server-signed upload signature from /api/cloudinary/sign-upload.
 */
export async function requestCloudinarySignature({ folder = 'uploads', publicId, resourceType = 'auto' } = {}) {
  const res = await fetch(`${CLOUDINARY_CONFIG.apiBase}/sign-upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder, publicId, resourceType })
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.signature) {
    throw new Error(payload?.error || `Cloudinary signature request failed (${res.status})`);
  }
  return payload;
}

/**
 * Upload a File or Blob directly to Cloudinary with real-time progress.
 */
export async function uploadFileToCloudinary(
  file,
  {
    folder = 'uploads',
    publicId,
    resourceType,
    onProgress
  } = {}
) {
  if (!file) {
    throw new Error('No file selected for upload.');
  }

  const targetResourceType = resourceType || inferResourceType(file);
  const maxBytes = targetResourceType === 'video' ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`File exceeds Cloudinary's ${maxMb} MB limit for ${targetResourceType} uploads.`);
  }

  const sign = await requestCloudinarySignature({
    folder,
    publicId,
    resourceType: targetResourceType
  });

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', sign.apiKey);
  formData.append('timestamp', String(sign.timestamp));
  formData.append('signature', sign.signature);
  formData.append('folder', sign.folder);
  if (sign.publicId) {
    formData.append('public_id', sign.publicId);
  }

  const result = await new Promise((resolve, reject) => {
    const xhr = new window.XMLHttpRequest();
    xhr.open('POST', sign.uploadUrl);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress({ loaded: event.loaded, total: event.total, progress: pct });
      }
    };

    xhr.onload = () => {
      let body = {};
      try {
        body = JSON.parse(xhr.responseText || '{}');
      } catch {}

      if (xhr.status >= 200 && xhr.status < 300 && body.secure_url) {
        if (typeof onProgress === 'function') {
          onProgress({ loaded: file.size || 1, total: file.size || 1, progress: 100 });
        }
        resolve(body);
      } else {
        reject(new Error(body?.error?.message || `Cloudinary upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to Cloudinary.'));
    xhr.send(formData);
  });

  return {
    url: result.secure_url || result.url,
    secureUrl: result.secure_url || result.url,
    publicId: result.public_id,
    resourceType: result.resource_type || targetResourceType,
    format: result.format || '',
    bytes: result.bytes || file.size || 0,
    originalFilename: result.original_filename || file.name || ''
  };
}

/**
 * Delete a file from Cloudinary via backend API.
 */
export async function deleteCloudinaryFile({ publicId, resourceType = 'auto' }) {
  if (!publicId) return { deleted: false };
  const res = await fetch(`${CLOUDINARY_CONFIG.apiBase}/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicId, resourceType })
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Failed to delete Cloudinary asset (${res.status})`);
  }
  return payload;
}

/**
 * List uploaded files under a Cloudinary folder prefix.
 */
export async function listCloudinaryFiles({ prefix, resourceType = 'image', maxResults = 50 } = {}) {
  const params = new URLSearchParams();
  if (prefix) params.set('prefix', prefix);
  if (resourceType) params.set('resourceType', resourceType);
  if (maxResults) params.set('maxResults', String(maxResults));

  const res = await fetch(`${CLOUDINARY_CONFIG.apiBase}/list?${params.toString()}`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Failed to list Cloudinary assets (${res.status})`);
  }
  return payload.resources || [];
}

/**
 * Open a Cloudinary PDF, image, video, or document in the user's browser or system PDF reader.
 */
export async function openDocumentExternally(url) {
  const clean = String(url || '').trim();
  if (!clean) {
    if (typeof window !== 'undefined') {
      window.alert('No document file is attached to this item yet.');
    }
    return false;
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await Browser.open({ url: clean });
      return true;
    } catch (e) {}
  }

  if (typeof window !== 'undefined') {
    window.open(clean, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}

