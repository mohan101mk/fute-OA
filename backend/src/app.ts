import express, { type ErrorRequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { prisma } from './db/client.js';
import { requireTrustedOrigin } from './auth/trusted-origin.js';
import authRoutes from './routes/auth.js';
import projectRoutes from './routes/projects.js';
import { DocumentInputError } from './documents/document-text.js';
import { ComparisonInputError } from './ai/comparisons.js';
import { ReviewInputError } from './reviews/changes.js';

const app = express();

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());
app.use('/api', (_request, response, next) => {
  response.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', requireTrustedOrigin);

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', service: 'project-change-desk' });
});

app.get('/api/health/db', async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.json({ status: 'ok', database: 'postgresql' });
  } catch {
    response.status(503).json({ status: 'unavailable', database: 'postgresql' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);

app.use('/api', (_request, response) => {
  response.status(404).json({ error: 'Endpoint not found.' });
});

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);

  if (error instanceof DocumentInputError || error instanceof ComparisonInputError || error instanceof ReviewInputError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    response.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'The file exceeds the 5 MB upload limit.' : 'Upload one TXT or PDF file at a time.' });
    return;
  }

  if (error.type === 'entity.parse.failed') {
    response.status(400).json({ error: 'Invalid JSON request.' });
    return;
  }
  if (error.type === 'entity.too.large') {
    response.status(413).json({ error: 'Request is too large.' });
    return;
  }

  console.error('API request failed:', error instanceof Error ? error.name : 'Unknown error');
  response.status(500).json({ error: 'Something went wrong. Please try again.' });
};
app.use(handleError);

export default app;
