import { getSupabaseStatus } from '../../server/supabaseNode.js';
import { applyVercelCors } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const result = await getSupabaseStatus(process.env);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to check Supabase status' });
  }
}
