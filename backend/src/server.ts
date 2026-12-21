import 'dotenv/config';
import app from './app.js';
import { trustedOrigin } from './auth/trusted-origin.js';

const host = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
trustedOrigin();
const port = Number(process.env.PORT ?? 3001);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const server = app.listen(port, host, () => {
  console.log(`Project Change Desk API listening on http://${host}:${port}`);
});

server.on('error', (error) => {
  console.error('Failed to start the API:', error.message);
  process.exitCode = 1;
});
