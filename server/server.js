import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeDb } from './db/connection.js';
import { logger } from './middleware/logger.js';
import { seedIfNeeded } from './db/seed.js';

async function main() {
  await seedIfNeeded();
  const app = await createApp();
  const server = app.listen(env.port, '0.0.0.0', () => {
    logger.info(
      { port: env.port, env: env.nodeEnv, origin: env.appOrigin, db: env.libsqlUrl ? 'libsql' : 'sqlite' },
      'Wateen server started',
    );
  });

  const shutdown = (signal) => {
    logger.info({ signal }, 'shutting down');
    server.close(async () => {
      await closeDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'failed to start server');
  process.exit(1);
});
