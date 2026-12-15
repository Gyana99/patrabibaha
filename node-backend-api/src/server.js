'use strict';

/** Process entry point: validates config, checks the database, starts HTTP + optional cron jobs. */
const config = require('./config/environment');
const logger = require('./utils/logger');
const db = require('./config/database');
const { createApp } = require('./app');
const jobs = require('./jobs/scheduler');

async function start() {
  config.assertConfig();
  try {
    await db.ping();
    logger.info(`Connected to MySQL database "${config.db.database}" on ${config.db.host}:${config.db.port}`);
  } catch (err) {
    logger.error(`Database connection failed: ${err.code || err.message}. The API will start and retry on each request.`);
  }

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    logger.info(`API listening on http://localhost:${config.port}${config.basePath || ''} (${config.env})`);
  });
  server.keepAliveTimeout = 65000;
  jobs.start();

  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    jobs.stop();
    server.close(async () => {
      await db.close().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error(`Unhandled rejection: ${reason && reason.message ? reason.message : reason}`));
}

start().catch((err) => {
  logger.error(`Startup failed: ${err.message}`);
  process.exit(1);
});
