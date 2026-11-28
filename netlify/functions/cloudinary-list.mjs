import { listCloudinaryAssets } from '../../server/cloudinaryNode.js';
import { jsonResponse, preflightResponse } from '../../server/cors.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return preflightResponse();
  if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    const url = new URL(request.url);
    const result = await listCloudinaryAssets({
      prefix: url.searchParams.get('prefix') || undefined,
      resourceType: url.searchParams.get('resourceType') || undefined,
      maxResults: url.searchParams.get('maxResults') || undefined
    }, process.env);
    return jsonResponse(result, 200);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Failed to list Cloudinary assets' }, 500);
  }
}
