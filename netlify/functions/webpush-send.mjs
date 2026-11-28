import { sendTargetedWebPushNotifications } from '../../server/webPushNode.js';
import { jsonResponse, preflightResponse } from '../../server/cors.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return preflightResponse();
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    const body = await request.json();
    const result = await sendTargetedWebPushNotifications(body, process.env);
    return jsonResponse(result, 200);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Failed to dispatch Web Push notification' }, 500);
  }
}
