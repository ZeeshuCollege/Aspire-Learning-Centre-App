import { loadAppDatabaseSnapshot, saveAppDatabaseSnapshot } from '../../server/supabaseNode.js';
import { jsonResponse, preflightResponse } from '../../server/cors.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return preflightResponse();

  try {
    if (request.method === 'GET') {
      const result = await loadAppDatabaseSnapshot(process.env);
      return jsonResponse(result, 200);
    }
    if (request.method === 'POST') {
      const body = await request.json();
      const result = await saveAppDatabaseSnapshot(body?.data ?? body, process.env);
      return jsonResponse(result, 200);
    }
    return jsonResponse({ error: 'Method not allowed' }, 405);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Supabase database sync failed' }, 500);
  }
}
