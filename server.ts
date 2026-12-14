import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { db } from './server/db/store.ts';
import { apiRouter } from './server/routes/api.ts';

function parseAllowedOrigins(): string[] {
  const configured = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (appUrl && /^https?:\/\//i.test(appUrl) && !configured.includes(appUrl)) {
    configured.push(appUrl);
  }
  return configured;
}

async function startServer() {
  await db.init();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  const allowedOrigins = parseAllowedOrigins();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers appropriate for iframe preview & production
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // CORS support for separated frontend/backend deployments (e.g. Netlify + Render/Railway)
  app.use('/api', (req, res, next) => {
    const requestOrigin = req.headers.origin?.replace(/\/+$/, '');
    if (allowedOrigins.includes('*')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (allowedOrigins.length > 0) {
      if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Vary', 'Origin');
      }
    } else if (requestOrigin) {
      // When CORS_ORIGIN / APP_URL is not restricted, allow Bearer-token API callers
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,Accept');

    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Mount REST API routes
  app.use('/api', apiRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[ClinicCore Server Error]', err.message);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          service: 'ClinicCore API',
          status: 'ok',
          database: db.getEngine(),
          health: '/api/health',
        });
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ClinicCore] Server listening on http://0.0.0.0:${PORT} (DB: ${db.getEngine()})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ClinicCore server:', err);
  process.exit(1);
});
