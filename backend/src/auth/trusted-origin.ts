import type { RequestHandler } from 'express';

export const requireTrustedOrigin: RequestHandler = (request, response, next) => {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  const expectedOrigin = process.env.APP_ORIGIN ?? 'http://127.0.0.1:5173';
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
