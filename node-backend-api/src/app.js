'use strict';

/** Express application (no listening here, so tests can mount it with Supertest). */
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const config = require('./config/environment');
const logger = require('./utils/logger');
const cors = require('./middleware/cors');
const { requestBody } = require('./middleware/requestBody');
const { apiLimiter } = require('./middleware/rateLimiters');
const { jwtAuth } = require('./middleware/jwtAuth');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { buildRouter } = require('./routes');
const { send } = require('./utils/response');
const db = require('./config/database');

function storageRouter() {
  const router = express.Router();
  const privateFolders = new Set(config.uploads.privateFolders.map((f) => f.toLowerCase()));
  // ID proofs, payment slips and horoscopes require a valid JWT (they were world-readable before).
  router.use((req, res, next) => {
    const first = decodeURIComponent(req.path).split('/').filter(Boolean)[0] || '';
    if (privateFolders.has(first.toLowerCase())) return jwtAuth(req, res, next);
    return next();
  });
  router.use(express.static(config.uploads.path, { dotfiles: 'deny', index: false, fallthrough: true, maxAge: '1h' }));
  return router;
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('case sensitive routing', true);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // images / PDFs are loaded by the Angular apps
      contentSecurityPolicy: false, // JSON API; Swagger UI needs inline assets
    })
  );
  app.use(compression());
  app.use(cors);
  app.use(cookieParser());

  const base = config.basePath || '';
  app.get(`${base}/health`, async (req, res) => {
    let database = 'down';
    try {
      database = (await db.ping()) ? 'up' : 'down';
    } catch (e) {
      database = 'down';
    }
    return send(res, { status: database === 'up' ? 'ok' : 'degraded', database, uptime: Math.round(process.uptime()) }, database === 'up' ? 200 : 503);
  });

  if (config.uploads.serveStatic) app.use(`${base}/storage`, storageRouter());

  if (!config.isProduction || process.env.ENABLE_API_DOCS === 'true') {
    try {
      // eslint-disable-next-line global-require
      const swaggerUi = require('swagger-ui-express');
      // eslint-disable-next-line global-require, import/no-dynamic-require
      const spec = require(path.join(config.rootDir, 'docs', 'openapi.json'));
      app.use(`${base}/api-docs`, swaggerUi.serve, swaggerUi.setup(spec));
    } catch (e) {
      logger.debug('OpenAPI spec not found; /api-docs disabled (run npm run docs:openapi)');
    }
  }

  app.use(apiLimiter);
  app.use(requestBody);
  app.use(base || '/', buildRouter());
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
