import { loadAppDatabaseSnapshot, saveAppDatabaseSnapshot } from '../../server/supabaseNode.js';
import { applyVercelCors, parseVercelBody } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;

  try {
    if (req.method === 'GET') {
      const result = await loadAppDatabaseSnapshot(process.env);
      return res.status(200).json(result);
    }
    if (req.method === 'POST') {
      const body = parseVercelBody(req);
      const result = await saveAppDatabaseSnapshot(body?.data ?? body, process.env);
      return res.status(200).json(result);
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Supabase database sync failed' });
  }
}
