import 'dotenv/config';
import { createApp } from './app.js';
import { disconnectPrisma, getPrisma } from './config/db.js';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';

const env = getEnv();
const prisma = getPrisma();
const app = createApp({ env, prisma });

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info('Twiggy Genie API listening', {
    host: '0.0.0.0',
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
  });
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Graceful shutdown initiated', { signal });

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error('Error closing HTTP server', { error: closeErr });
    }
    try {
      await disconnectPrisma(prisma);
      logger.info('Database connection closed');
      process.exit(closeErr ? 1 : 0);
    } catch (dbErr) {
      logger.error('Error disconnecting Prisma client', { error: dbErr });
      process.exit(1);
    }
  });

  // Safety timeout in case keep-alive sockets linger.
  setTimeout(() => {
    logger.warn('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
