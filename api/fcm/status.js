import { getFcmStatus } from '../../server/fcmNode.js';
import { getWebPushStatus } from '../../server/webPushNode.js';
import { applyVercelCors } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const isWebPush = req.query?.channel === 'webpush' || String(req.url || '').includes('webpush');
    const result = isWebPush
      ? await getWebPushStatus(process.env)
      : await getFcmStatus(process.env);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to check push status' });
  }
}
