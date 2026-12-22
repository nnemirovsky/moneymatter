import { isSelfHost } from '@config/is-self-host';
import { logger } from '@js/utils/logger';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express, { type Request, type Response } from 'express';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { authenticateBridgeRequest, jsonRpcError } from './bridge-auth';
import { getBridgeRunToolkit } from './bridge-runs';
import { createChatMcpServer } from './chat-mcp-server';

const LOOPBACK = '127.0.0.1';
const BRIDGE_PATH = '/mcp';

interface RunningListener {
  server: HttpServer;
  port: number;
  url: string;
}

let listener: Promise<RunningListener> | null = null;

const handleBridgeError = ({ error, req, res }: { error: unknown; req: Request; res: Response }): void => {
  logger.error(`Chat bridge ${req.method} handler error`, { error: (error as Error).message });
  if (!res.headersSent) res.status(500).json(jsonRpcError({ code: -32603, message: 'Internal server error' }));
};

/**
 * Stateless, like the public `/mcp` route: each request gets its own server and transport over the
 * toolkit of the run its token names. What a run accumulates (limits, refs, the recorder) lives in
 * that toolkit, so nothing is lost between requests.
 */
const handlePost = async (req: Request, res: Response): Promise<void> => {
  try {
    const authInfo = await authenticateBridgeRequest({ req, res });
    if (!authInfo) return;

    const runId = authInfo.extra.chat?.runId;
    const toolkit = runId ? getBridgeRunToolkit({ runId }) : undefined;
    // A run executes in the process that accepted it; a token that reaches another one finds no toolkit.
    if (!toolkit) {
      res.status(503).json(jsonRpcError({ code: -32000, message: 'This chat run is not served here' }));
      return;
    }

    const server = createChatMcpServer({ toolkit });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      server.close().catch((error: unknown) => {
        logger.error({ message: 'Chat bridge server close failed', error: error as Error });
      });
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    handleBridgeError({ error, req, res });
  }
};

/** There is no stream to open and no session to end, but an unauthenticated caller still gets its 401. */
const methodNotAllowed = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!(await authenticateBridgeRequest({ req, res }))) return;

    res
      .status(405)
      .set('Allow', 'POST')
      .json(jsonRpcError({ code: -32000, message: 'Method not allowed: this server keeps no sessions or streams.' }));
  } catch (error) {
    handleBridgeError({ error, req, res });
  }
};

function createBridgeApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers -- handler has internal try/catch for all async operations
  app.post(BRIDGE_PATH, handlePost);
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers -- handler has internal try/catch for all async operations
  app.get(BRIDGE_PATH, methodNotAllowed);
  // oxlint-disable-next-line oxc/no-async-endpoint-handlers -- handler has internal try/catch for all async operations
  app.delete(BRIDGE_PATH, methodNotAllowed);
  return app;
}

const startListener = (): Promise<RunningListener> =>
  new Promise((resolve, reject) => {
    const server = createBridgeApp().listen(0, LOOPBACK);
    server.once('error', reject);
    server.once('listening', () => {
      // Closing is explicit (`closeBridgeListener`); an idle listener must not keep the process alive.
      server.unref();
      const { port } = server.address() as AddressInfo;
      resolve({ server, port, url: `http://${LOOPBACK}:${port}${BRIDGE_PATH}` });
    });
  });

/**
 * The loopback endpoint the CLI dials: `http://127.0.0.1:<port>/mcp`, no TLS, no Cloudflare Access in
 * the way and no public exposure. Started on first use, and only on a self-hosted instance, because
 * only there does the server run the user's CLI.
 */
export async function ensureBridgeListener(): Promise<{ port: number; url: string }> {
  if (!isSelfHost()) throw new Error('The chat bridge runs on self-hosted instances only');

  listener ??= startListener().catch((error: unknown) => {
    listener = null;
    throw error;
  });
  const { port, url } = await listener;
  return { port, url };
}

export async function closeBridgeListener(): Promise<void> {
  if (!listener) return;

  const running = await listener.catch(() => null);
  listener = null;
  if (!running) return;

  await new Promise<void>((resolve) => {
    running.server.close(() => resolve());
    running.server.closeAllConnections();
  });
}
