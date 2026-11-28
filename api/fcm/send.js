import { sendTargetedFcmNotifications } from '../../server/fcmNode.js';
import { sendTargetedWebPushNotifications } from '../../server/webPushNode.js';
import { applyVercelCors, parseVercelBody } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = parseVercelBody(req);
    const isWebPush = req.query?.channel === 'webpush' || String(req.url || '').includes('webpush');
    const result = isWebPush
      ? await sendTargetedWebPushNotifications(body, process.env)
      : await sendTargetedFcmNotifications(body, process.env);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to dispatch push notification' });
  }
}
