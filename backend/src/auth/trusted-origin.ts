import type { RequestHandler } from 'express';

export function trustedOrigin() {
  const configured = process.env.APP_ORIGIN ?? process.env.RENDER_EXTERNAL_URL;
  if (process.env.NODE_ENV !== 'production') return configured ?? 'http://127.0.0.1:5173';
  if (!configured) throw new Error('Set APP_ORIGIN to the public HTTPS origin.');
  const url = new URL(configured);
  if (url.protocol !== 'https:' || configured !== url.origin) {
    throw new Error('APP_ORIGIN must be an HTTPS origin without a path or trailing slash.');
  }
  return configured;
}

export const requireTrustedOrigin: RequestHandler = (request, response, next) => {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  const expectedOrigin = trustedOrigin();
  const origin = request.get('Origin');
  const localOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173'];
  const allowedOrigins = process.env.NODE_ENV !== 'production' && localOrigins.includes(expectedOrigin)
    ? localOrigins
    : [expectedOrigin];

  if (!safeMethods.includes(request.method) && (
    (origin && !allowedOrigins.includes(origin)) || request.get('Sec-Fetch-Site') === 'cross-site'
  )) {
    response.status(403).json({ error: 'Request origin is not allowed.' });
    return;
  }

  next();
};
