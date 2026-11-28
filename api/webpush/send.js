import { sendTargetedWebPushNotifications } from '../../server/webPushNode.js';
import { applyVercelCors, parseVercelBody } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const result = await sendTargetedWebPushNotifications(parseVercelBody(req), process.env);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to dispatch Web Push notification' });
  }
}
