import { listCloudinaryAssets } from '../../server/cloudinaryNode.js';
import { applyVercelCors } from '../../server/cors.js';

export default async function handler(req, res) {
  if (applyVercelCors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const url = new URL(req.url || '/api/cloudinary/list', 'https://localhost');
    const result = await listCloudinaryAssets({
      prefix: req.query?.prefix || url.searchParams.get('prefix') || undefined,
      resourceType: req.query?.resourceType || url.searchParams.get('resourceType') || undefined,
      maxResults: req.query?.maxResults || url.searchParams.get('maxResults') || undefined
    }, process.env);
    return res.status(200).json(result);
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to list Cloudinary assets' });
  }
}
