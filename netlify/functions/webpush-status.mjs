import { getWebPushStatus } from '../../server/webPushNode.js';
import { jsonResponse, preflightResponse } from '../../server/cors.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return preflightResponse();
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    const result = await getWebPushStatus(process.env);
    return jsonResponse(result, 200);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Failed to check Web Push status' }, 500);
  }
}
