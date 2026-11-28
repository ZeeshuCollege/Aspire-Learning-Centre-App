import { loadDatabaseSnapshot, saveDatabaseSnapshot } from '../../server/cloudinaryNode.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });

  try {
    if (request.method === 'GET') {
      const result = await loadDatabaseSnapshot(process.env);
      return Response.json(result, { status: 200 });
    }
    if (request.method === 'POST') {
      const body = await request.json();
      const result = await saveDatabaseSnapshot(body?.data ?? body, process.env);
      return Response.json(result, { status: 200 });
    }
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  } catch (err) {
    return Response.json({ error: err?.message || 'Cloudinary database sync failed' }, { status: 500 });
  }
}
