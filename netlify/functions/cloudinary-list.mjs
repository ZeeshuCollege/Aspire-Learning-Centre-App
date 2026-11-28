import { listCloudinaryAssets } from '../../server/cloudinaryNode.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405 });

  try {
    const url = new URL(request.url);
    const result = await listCloudinaryAssets({
      prefix: url.searchParams.get('prefix') || undefined,
      resourceType: url.searchParams.get('resourceType') || undefined,
      maxResults: url.searchParams.get('maxResults') || undefined
    }, process.env);
    return Response.json(result, { status: 200 });
  } catch (err) {
    return Response.json({ error: err?.message || 'Failed to list Cloudinary assets' }, { status: 500 });
  }
}
