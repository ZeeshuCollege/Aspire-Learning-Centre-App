import { getFcmStatus } from '../../server/fcmNode.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405 });

  try {
    const result = await getFcmStatus(process.env);
    return Response.json(result, { status: 200 });
  } catch (err) {
    return Response.json({ error: err?.message || 'Failed to check FCM status' }, { status: 500 });
  }
}
