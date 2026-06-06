import express from 'express';
import cors from 'cors';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import projectsRouter from './routes/projects.js';
import sessionsRouter from './routes/sessions.js';
import treeRouter from './routes/tree.js';
import forkRouter from './routes/fork.js';
import searchRouter from './routes/search.js';
import exportRouter from './routes/export.js';
import convertRouter from './routes/convert.js';
import { startWatcher } from './watcher.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3388;

const app = express();
app.use(cors());
app.use(express.json());

// API routes
app.use('/api/projects', projectsRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/tree', treeRouter);
app.use('/api/fork', forkRouter);
app.use('/api/search', searchRouter);
app.use('/api/export', exportRouter);
app.use('/api/convert', convertRouter);

// Serve static frontend in production
// Priority: env override (Electron) → pkg exe dir → relative to source
const staticDir = process.env.CHATFORK_STATIC_DIR
  || ((process as any).pkg ? join(dirname(process.execPath), 'web') : null)
  || join(__dirname, '..', 'web', 'dist');
if (existsSync(staticDir)) {
  app.use(express.static(staticDir));
  app.get('*', (_req, res) => {
    res.sendFile(join(staticDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`chatfork server running at http://localhost:${PORT}`);
  startWatcher();
});

export { app, PORT };
