import { registerUserInSupabase } from '../../server/supabaseNode.js';
import { jsonResponse, preflightResponse } from '../../server/cors.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return preflightResponse();
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    const body = await request.json();
    const result = await registerUserInSupabase(body?.user ?? body, process.env);
    return jsonResponse(result, 200);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Failed to register user in Supabase' }, 500);
  }
}
