import express from 'express';
import { prisma } from './db/client.js';

const app = express();

app.disable('x-powered-by');
app.use(express.json());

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

export default app;
