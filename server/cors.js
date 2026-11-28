export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

export function preflightResponse() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function jsonResponse(data, status = 200) {
  return Response.json(data, { status, headers: CORS_HEADERS });
}

/**
 * Apply CORS headers on Vercel Node.js (req, res) handlers and handle OPTIONS preflight.
 * Returns true if the request was a preflight OPTIONS request and has been ended.
 */
export function applyVercelCors(req, res) {
  Object.entries(CORS_HEADERS).forEach(([key, val]) => {
    res.setHeader(key, val);
  });
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function parseVercelBody(req) {
  if (!req?.body) return {};
  if (typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(String(req.body));
  } catch {
    return {};
  }
}
