import { loadDatabaseSnapshot, saveDatabaseSnapshot } from '../../server/cloudinaryNode.js';
import { applyVercelCors, parseVercelBody } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;

  try {
    if (req.method === 'GET') {
      const result = await loadDatabaseSnapshot(process.env);
      return res.status(200).json(result);
    }
    if (req.method === 'POST') {
      const body = parseVercelBody(req);
      const result = await saveDatabaseSnapshot(body?.data ?? body, process.env);
      return res.status(200).json(result);
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Cloudinary database sync failed' });
  }
}
