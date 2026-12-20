import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { config, type AppConfig } from './config.js';
import { requestLogger } from './middleware/logger.js';
import { errorHandler, AppError } from './middleware/errorHandler.js';
import { createRateLimiter, requireAdminAuth } from './middleware/security.js';
import { healthRouter } from './routes/health.router.js';
import { repositoriesRouter } from './routes/repositories.router.js';
import { analysisRouter } from './routes/analysis.router.js';
import { githubAccountRouter } from './routes/github.account.router.js';
import { monitoringRouter } from './routes/monitoring.router.js';
import { aiRouter } from './routes/ai.router.js';
import { awsRouter } from './routes/aws.router.js';
import { demoRouter } from './routes/demo.router.js';
import { settingsRouter } from './routes/settings.router.js';
import { codeStudioRouter } from './modules/code-studio/code-studio.router.js';

export function createApp(customConfig?: Partial<AppConfig>): express.Application {
  const activeConfig: AppConfig = { ...config, ...customConfig };
  const app = express();
  app.set('trust proxy', 1);

  // Security headers with production CSP
  app.use(helmet({
    contentSecurityPolicy: activeConfig.nodeEnv === 'production' ? {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'],
        workerSrc: ["'self'", 'blob:'],
        imgSrc: ["'self'", 'data:', 'https://github.com', 'https://avatars.githubusercontent.com'],
        connectSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        frameSrc: ["'self'", 'https://www.linkedin.com']
      }
    } : false
  }));

  // CORS
  app.use(cors({
    origin: activeConfig.corsOrigin,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Releascope-Admin-Key']
  }));

  // Request parsing
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Request logger
  app.use(requestLogger);

  // Public health check (unauthenticated, before rate limiting)
  app.use('/api', healthRouter);

  // Global API rate limiting + targeted mutation/admin protection
  const publicRateLimiter = createRateLimiter({ windowMs: 60_000, max: 120, name: 'api-public' });
  const mutationRateLimiter = createRateLimiter({ windowMs: 60_000, max: 20, name: 'api-mutation' });
  const adminAuth = requireAdminAuth(() => activeConfig.adminApiKey);

  app.use('/api', publicRateLimiter);
  app.post('/api/demo/winter-relief', mutationRateLimiter);
  app.use('/api/settings', adminAuth);
  app.use('/api/aws', adminAuth);
  app.use('/api/code-studio', adminAuth);
  app.use('/api/github', adminAuth);
  app.patch('/api/monitoring/*', adminAuth);
  app.post('/api/monitoring/sync', mutationRateLimiter, adminAuth);
  app.post('/api/repos/:owner/:repo/runs/:runId/analyze', mutationRateLimiter, adminAuth);
  app.post('/api/repos/:owner/:repo/runs/:runId/jobs/:jobId/analyze', mutationRateLimiter, adminAuth);
  app.post('/api/ai/commits/:owner/:repo/:sha/analyze', mutationRateLimiter, adminAuth);
  app.post('/api/ai/analyses/:analysisId/retry', mutationRateLimiter, adminAuth);

  // Mount remaining API routers
  app.use('/api', repositoriesRouter);
  app.use('/api', analysisRouter);
  app.use('/api', githubAccountRouter);
  app.use('/api', monitoringRouter);
  app.use('/api', aiRouter);
  app.use('/api', awsRouter);
  app.use('/api', demoRouter);
  app.use('/api', settingsRouter);
  app.use('/api/code-studio', codeStudioRouter);

  // Serve static frontend files in production if dist directory exists
  const frontendDist = activeConfig.frontendDistPath;
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));

    // Client-side SPA fallback (excluding /api routes)
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        return next();
      }
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  // Handle 404 for unhandled API endpoints or missing resources
  app.use((_req, _res, next) => {
    next(new AppError('The requested endpoint was not found.', 404, 'NOT_FOUND'));
  });

  // Centralized error handler
  app.use(errorHandler);

  return app;
}

export const app = createApp();
