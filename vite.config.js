import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import {
  signCloudinaryUpload,
  deleteCloudinaryAsset,
  listCloudinaryAssets,
  saveDatabaseSnapshot,
  loadDatabaseSnapshot
} from './server/cloudinaryNode.js';
import {
  getFcmStatus,
  registerDeviceToken,
  sendTargetedFcmNotifications
} from './server/fcmNode.js';
import {
  getWebPushStatus,
  registerWebPushSubscription,
  sendTargetedWebPushNotifications
} from './server/webPushNode.js';
import {
  getSupabaseStatus,
  loadAppDatabaseSnapshot,
  saveAppDatabaseSnapshot,
  registerUserInSupabase,
  authenticateUserInSupabase
} from './server/supabaseNode.js';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function registerCloudinaryMiddlewares(middlewares, getEnv) {
  middlewares.use('/api/cloudinary/sign-upload', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      sendJson(res, 200, signCloudinaryUpload(body, getEnv()));
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to sign Cloudinary upload' });
    }
  });

  middlewares.use('/api/cloudinary/delete', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await deleteCloudinaryAsset(body, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to delete Cloudinary asset' });
    }
  });

  middlewares.use('/api/cloudinary/list', async (req, res, next) => {
    if (req.method !== 'GET') return next();
    try {
      const url = new URL(req.url, 'http://localhost');
      const result = await listCloudinaryAssets({
        prefix: url.searchParams.get('prefix') || undefined,
        resourceType: url.searchParams.get('resourceType') || undefined,
        maxResults: url.searchParams.get('maxResults') || undefined
      }, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to list Cloudinary assets' });
    }
  });

  middlewares.use('/api/cloudinary/db', async (req, res, next) => {
    try {
      if (req.method === 'GET') {
        const result = await loadDatabaseSnapshot(getEnv());
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await saveDatabaseSnapshot(body?.data ?? body, getEnv());
        return sendJson(res, 200, result);
      }
      return next();
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Cloudinary database sync failed' });
    }
  });

  middlewares.use('/api/fcm/status', async (req, res, next) => {
    if (req.method !== 'GET') return next();
    try {
      const result = await getFcmStatus(getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to check FCM status' });
    }
  });

  middlewares.use('/api/fcm/register', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await registerDeviceToken(body, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to register FCM token' });
    }
  });

  middlewares.use('/api/fcm/send', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await sendTargetedFcmNotifications(body, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to send FCM push notification' });
    }
  });

  middlewares.use('/api/webpush/status', async (req, res, next) => {
    if (req.method !== 'GET') return next();
    try {
      const result = await getWebPushStatus(getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to check Web Push status' });
    }
  });

  middlewares.use('/api/webpush/register', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await registerWebPushSubscription(body, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to register Web Push subscription' });
    }
  });

  middlewares.use('/api/webpush/send', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await sendTargetedWebPushNotifications(body, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to send Web Push notification' });
    }
  });

  middlewares.use('/api/supabase/status', async (req, res, next) => {
    if (req.method !== 'GET') return next();
    try {
      const result = await getSupabaseStatus(getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to check Supabase status' });
    }
  });

  middlewares.use('/api/supabase/db', async (req, res, next) => {
    try {
      if (req.method === 'GET') {
        const result = await loadAppDatabaseSnapshot(getEnv());
        return sendJson(res, 200, result);
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await saveAppDatabaseSnapshot(body?.data ?? body, getEnv());
        return sendJson(res, 200, result);
      }
      return next();
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Supabase database sync failed' });
    }
  });

  middlewares.use('/api/supabase/register-user', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await registerUserInSupabase(body?.user ?? body, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Failed to register user in Supabase' });
    }
  });

  middlewares.use('/api/supabase/login', async (req, res, next) => {
    if (req.method !== 'POST') return next();
    try {
      const body = await readJsonBody(req);
      const result = await authenticateUserInSupabase(body?.email, body?.password, getEnv());
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { error: err?.message || 'Supabase login verification failed' });
    }
  });
}

function cloudinaryApiPlugin() {
  let loadedEnv = {};
  return {
    name: 'cloudinary-api-plugin',
    configResolved(config) {
      loadedEnv = loadEnv(config.mode, config.root, '');
    },
    configureServer(server) {
      registerCloudinaryMiddlewares(server.middlewares, () => loadedEnv);
    },
    configurePreviewServer(server) {
      registerCloudinaryMiddlewares(server.middlewares, () => loadedEnv);
    }
  };
}

export default defineConfig({
  plugins: [react(), cloudinaryApiPlugin()],
  server: {
    port: 5173,
    host: true
  }
});
