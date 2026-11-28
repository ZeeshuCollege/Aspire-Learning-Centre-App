import { loadDatabaseSnapshot, saveDatabaseSnapshot } from '../../server/cloudinaryNode.js';
import { jsonResponse, preflightResponse } from '../../server/cors.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return preflightResponse();

  try {
    if (request.method === 'GET') {
      const result = await loadDatabaseSnapshot(process.env);
      return jsonResponse(result, 200);
    }
    if (request.method === 'POST') {
      const body = await request.json();
      const result = await saveDatabaseSnapshot(body?.data ?? body, process.env);
      return jsonResponse(result, 200);
    }
    return jsonResponse({ error: 'Method not allowed' }, 405);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Cloudinary database sync failed' }, 500);
  }
}
