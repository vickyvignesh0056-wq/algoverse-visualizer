import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { detectEntryPoints } from './shared/entryPointDetector';
import { detectLanguageFromCode, detectProgramInputs } from './shared/inputDetector';
import {
  parseClientWsMessage,
  SourceFileSchema,
  SupportedLanguageSchema,
} from './shared/schema';
import { detectRuntimeAvailability, ExecutionSessionManager } from './backend/sessionManager';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const AnalyzeBodySchema = z.object({
  files: z.array(SourceFileSchema).min(1).max(20),
  language: SupportedLanguageSchema.optional(),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const sessionManager = new ExecutionSessionManager();

  // Health & runtime availability
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtimes: detectRuntimeAvailability(),
    });
  });

  // Static code analysis (language, entry points, input requirements)
  app.post('/api/analyze', (req, res) => {
    const parsed = AnalyzeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request payload', details: parsed.error.flatten() });
      return;
    }

    const { files } = parsed.data;
    const primary = files[0];
    const language = parsed.data.language ?? detectLanguageFromCode(primary.content, primary.name);
    const entryPoints = detectEntryPoints(files, language);
    const detectedInputs = detectProgramInputs(files, language);

    res.json({
      language,
      entryPoints,
      detectedInputs,
    });
  });

  const server = http.createServer(app);

  // Real-time WebSocket execution & non-blocking STDIN server on /ws/execute
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/execute') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      // Let Vite handle other upgrade paths or close cleanly
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const ownedSessions = new Set<string>();

    ws.on('message', async (raw) => {
      try {
        const parsed = parseClientWsMessage(raw);
        if (!parsed.ok) {
          const rawPreview = (
            Buffer.isBuffer(raw)
              ? raw.toString('utf-8')
              : Array.isArray(raw)
                ? Buffer.concat(raw).toString('utf-8')
                : raw instanceof ArrayBuffer
                  ? Buffer.from(raw).toString('utf-8')
                  : String(raw)
          ).slice(0, 400);
          console.error('[WS /ws/execute] Rejected client message:', {
            reason: parsed.reason,
            message: parsed.message,
            issues: parsed.issues,
            rawPreview,
          });
          if (ws.readyState === ws.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ERROR',
                errorCategory: 'protocol',
                message: parsed.message,
                details: parsed.issues,
              })
            );
          }
          return;
        }

        const msg = parsed.data;
        if (msg.type === 'START_EXECUTION') {
          // Stop any existing running session on this socket before starting a new one
          if (ownedSessions.size > 0) {
            for (const oldId of ownedSessions) {
              sessionManager.stopSession(oldId);
            }
            ownedSessions.clear();
          }
          const sid = await sessionManager.startSession(ws, msg);
          ownedSessions.add(sid);
        } else if (msg.type === 'STDIN_RESPONSE') {
          sessionManager.submitStdin(ws, msg.sessionId, msg.value, msg.requestId);
        } else if (msg.type === 'STDIN_CANCEL') {
          sessionManager.cancelStdin(msg.sessionId);
        } else if (msg.type === 'STOP_EXECUTION') {
          sessionManager.stopSession(msg.sessionId);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to process WebSocket message';
        console.error('[WS /ws/execute] Unhandled message error:', err);
        if (ws.readyState === ws.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'ERROR',
              errorCategory: 'server',
              message,
            })
          );
        }
      }
    });

    ws.on('close', () => {
      sessionManager.handleDisconnect(ownedSessions);
      ownedSessions.clear();
    });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AlgoVerse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AlgoVerse server:', err);
  process.exit(1);
});
