import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { authRouter, requireAuthMiddleware } from './auth.js';
import { closeDb, getDb } from './db.js';
import { PROJECT_ROOT } from './paths.js';
import { channelsRouter } from './routes/channels.js';
import { importsRouter } from './routes/imports.js';
import { mediaRouter } from './routes/media.js';
import { systemRouter } from './routes/system.js';
import { tracksRouter } from './routes/tracks.js';
import { videosRouter } from './routes/videos.js';
import { jobQueue } from './services/jobs.js';

export function startServer(port = Number(process.env.PORT) || 3001) {
  const db = getDb();
  jobQueue.attachDb(db);

  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.use('/api', authRouter);
  app.use('/api', requireAuthMiddleware);

  app.use('/api', channelsRouter);
  app.use('/api', importsRouter);
  app.use('/api', tracksRouter);
  app.use('/api', mediaRouter);
  app.use('/api', videosRouter);
  app.use('/api', systemRouter);

  // Serve built React frontend when available
  const webDist = path.join(PROJECT_ROOT, 'web', 'dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*splat', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`[Nocturne Studio] API + Dashboard rodando em http://0.0.0.0:${port}`);
  });

  server.on('close', () => {
    closeDb();
  });

  return server;
}

// Only auto-start when executed directly as main entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase().includes('index');
if (isMain) {
  startServer();
}
