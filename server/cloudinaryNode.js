import { v2 as cloudinary } from 'cloudinary';

function parseCloudinaryUrl(rawUrl) {
  if (!rawUrl || !rawUrl.startsWith('cloudinary://')) return null;
  try {
    const parsed = new URL(rawUrl);
    return {
      cloudName: parsed.hostname || '',
      apiKey: decodeURIComponent(parsed.username || ''),
      apiSecret: decodeURIComponent(parsed.password || '')
    };
  } catch {
    return null;
  }
}

export function getCloudinaryServerConfig(env = process.env) {
  const fromUrl = parseCloudinaryUrl(env.CLOUDINARY_URL);
  const cloudName = (env.CLOUDINARY_CLOUD_NAME || fromUrl?.cloudName || '').trim();
  const apiKey = (env.CLOUDINARY_API_KEY || fromUrl?.apiKey || '').trim();
  const apiSecret = (env.CLOUDINARY_API_SECRET || fromUrl?.apiSecret || '').trim();
  const baseFolder = (env.CLOUDINARY_BASE_FOLDER || env.VITE_CLOUDINARY_BASE_FOLDER || 'aspire').trim().replace(/^\/+|\/+$/g, '');

  return {
    cloudName,
    apiKey,
    apiSecret,
    baseFolder: baseFolder || 'aspire'
  };
}

export function configureCloudinary(env = process.env) {
  const cfg = getCloudinaryServerConfig(env);
  if (!cfg.cloudName || !cfg.apiKey || !cfg.apiSecret) {
    throw new Error('Missing Cloudinary credentials. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
  }

  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true
  });

  return { cloudinary, config: cfg };
}

/**
 * Create a signed upload payload for direct browser -> Cloudinary upload.
 * Keeps api_secret strictly on the server.
 */
export function signCloudinaryUpload(payload = {}, env = process.env) {
  const { config } = configureCloudinary(env);
  const timestamp = Math.floor(Date.now() / 1000);
  const rawFolder = String(payload.folder || 'uploads').replace(/[^a-zA-Z0-9/_-]/g, '-').replace(/^\/+|\/+$/g, '');
  const folder = rawFolder.startsWith(config.baseFolder) ? rawFolder : `${config.baseFolder}/${rawFolder}`;
  const resourceType = ['image', 'video', 'raw', 'auto'].includes(payload.resourceType)
    ? payload.resourceType
    : 'auto';

  const paramsToSign = {
    folder,
    timestamp
  };

  if (payload.publicId) {
    paramsToSign.public_id = String(payload.publicId).replace(/[^a-zA-Z0-9._/-]/g, '-');
  }

  const signature = cloudinary.utils.api_sign_request(paramsToSign, config.apiSecret);

  return {
    signature,
    timestamp,
    apiKey: config.apiKey,
    cloudName: config.cloudName,
    folder,
    publicId: paramsToSign.public_id || null,
    resourceType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/upload`
  };
}

/**
 * Delete an asset from Cloudinary by publicId.
 */
export async function deleteCloudinaryAsset(payload = {}, env = process.env) {
  configureCloudinary(env);
  const publicId = String(payload.publicId || '').trim();
  if (!publicId) {
    throw new Error('publicId is required to delete a Cloudinary asset.');
  }

  const requestedType = ['image', 'video', 'raw'].includes(payload.resourceType)
    ? payload.resourceType
    : null;

  const typesToTry = requestedType ? [requestedType] : ['image', 'raw', 'video'];
  let lastRes = null;

  for (const rType of typesToTry) {
    const res = await cloudinary.uploader.destroy(publicId, {
      resource_type: rType,
      invalidate: true
    });
    lastRes = res;
    if (res?.result === 'ok') {
      return { deleted: true, result: res.result, publicId, resourceType: rType };
    }
  }

  return { deleted: false, result: lastRes?.result || 'not_found', publicId };
}

/**
 * List assets stored under the Aspire Cloudinary folder.
 */
export async function listCloudinaryAssets(query = {}, env = process.env) {
  const { config } = configureCloudinary(env);
  const prefix = String(query.prefix || `${config.baseFolder}/`).trim();
  const resourceType = ['image', 'video', 'raw'].includes(query.resourceType) ? query.resourceType : 'image';
  const maxResults = Math.min(100, Math.max(1, Number(query.maxResults) || 50));

  const res = await cloudinary.api.resources({
    type: 'upload',
    prefix,
    resource_type: resourceType,
    max_results: maxResults
  });

  return {
    resources: (res?.resources || []).map((r) => ({
      publicId: r.public_id,
      url: r.secure_url || r.url,
      format: r.format,
      resourceType: r.resource_type,
      bytes: r.bytes,
      createdAt: r.created_at
    }))
  };
}

/**
 * Save JSON state snapshot as a raw JSON document in Cloudinary.
 */
export async function saveDatabaseSnapshot(snapshotData, env = process.env) {
  const { config } = configureCloudinary(env);
  const publicId = `${config.baseFolder}/db/institute-state.json`;
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    data: snapshotData || {}
  };

  const base64Json = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  const dataUri = `data:application/json;base64,${base64Json}`;

  const uploaded = await cloudinary.uploader.upload(dataUri, {
    public_id: publicId,
    resource_type: 'raw',
    type: 'upload',
    overwrite: true,
    invalidate: true
  });

  return {
    saved: true,
    publicId: uploaded.public_id,
    url: uploaded.secure_url || uploaded.url,
    updatedAt: payload.updatedAt,
    bytes: uploaded.bytes
  };
}

/**
 * Load JSON state snapshot from Cloudinary raw storage.
 */
export async function loadDatabaseSnapshot(env = process.env) {
  const { config } = configureCloudinary(env);
  const publicId = `${config.baseFolder}/db/institute-state.json`;

  try {
    const meta = await cloudinary.api.resource(publicId, {
      resource_type: 'raw',
      type: 'upload'
    });

    const url = meta?.secure_url || meta?.url;
    if (!url) {
      return { exists: false, data: null };
    }

    const fetchUrl = `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const res = await fetch(fetchUrl);
    if (!res.ok) {
      return { exists: false, data: null };
    }

    const parsed = await res.json();
    return {
      exists: true,
      url,
      updatedAt: parsed?.updatedAt || meta.created_at,
      data: parsed?.data || {}
    };
  } catch (err) {
    if (err?.error?.http_code === 404 || err?.http_code === 404) {
      return { exists: false, data: null };
    }
    throw err;
  }
}
