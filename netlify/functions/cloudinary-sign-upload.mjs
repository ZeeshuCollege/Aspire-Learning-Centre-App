import { signCloudinaryUpload } from '../../server/cloudinaryNode.js';

export default async function handler(request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });

  try {
    const body = await request.json();
    const result = signCloudinaryUpload(body, process.env);
    return Response.json(result, { status: 200 });
  } catch (err) {
    return Response.json({ error: err?.message || 'Failed to sign Cloudinary upload' }, { status: 500 });
  }
}
