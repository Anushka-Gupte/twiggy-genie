import type { IncomingMessage } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/error-handler.js';
import { createTwiggyMcpServer, type McpServiceDeps } from './twiggy-mcp-server.js';

/**
 * Stateless per-request Streamable HTTP MCP router mounted at /mcp.
 * Requires Bearer token authentication (via requireAuth middleware) so every
 * MCP call is strictly isolated to the authenticated user.
 */
export function createMcpRouter(services: McpServiceDeps): Router {
  const router = Router();

  router.post('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Bearer token authentication is required for /mcp.');
      }

      const mcpServer = createTwiggyMcpServer(req.auth, services);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      res.on('close', () => {
        void transport.close();
        void mcpServer.close();
      });

      await mcpServer.connect(transport);
      await transport.handleRequest(req as unknown as IncomingMessage, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        next(err);
      } else {
        console.error('Error after /mcp headers sent:', err);
      }
    }
  });

  router.get('/', (_req, res) => {
    res
      .status(405)
      .setHeader('Allow', 'POST')
      .json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Method not allowed. This stateless Streamable HTTP MCP server accepts POST /mcp.',
        },
        id: null,
      });
  });

  router.delete('/', (_req, res) => {
    res
      .status(405)
      .setHeader('Allow', 'POST')
      .json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Method not allowed. Stateless MCP sessions do not require explicit deletion.',
        },
        id: null,
      });
  });

  return router;
}
