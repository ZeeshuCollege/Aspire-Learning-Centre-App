import { authenticateUserInSupabase } from '../../server/supabaseNode.js';
import { applyVercelCors, parseVercelBody } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = parseVercelBody(req);
    const result = await authenticateUserInSupabase(body?.email, body?.password, process.env);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Supabase login verification failed' });
  }
}
