import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export const runtime = 'nodejs';
export const maxDuration = 30;

const API_BASE_URL =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const MCP_SERVER_URL = process.env.MCP_SERVER_URL || `${API_BASE_URL}/mcp`;

function extractToolPayload(result: Awaited<ReturnType<Client['callTool']>>): unknown {
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const content = result.content as Array<{ type: string; text?: string }>;
  const text = content.find((c) => c.type === 'text')?.text;
  if (!text) return result;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text, isError: Boolean(result.isError) };
  }
}

export async function POST(req: Request): Promise<Response> {
  let body: { token?: string; probeTool?: 'list_only' | 'view_cart' | 'search_restaurants' };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const bearerToken = body.token?.trim();
  if (!bearerToken) {
    return Response.json(
      { ok: false, error: 'A valid Bearer token is required to test /mcp.' },
      { status: 400 },
    );
  }

  const probeTool = body.probeTool ?? 'view_cart';
  const startedAt = Date.now();

  const client = new Client(
    { name: 'twiggy-mcp-playground', version: '0.1.0' },
    { capabilities: {} },
  );

  const transport = new StreamableHTTPClientTransport(new URL(MCP_SERVER_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    },
  });

  try {
    await client.connect(transport);
    const listed = await client.listTools();

    const tools = listed.tools.map((t) => {
      const schema = t.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
      return {
        name: t.name,
        description: t.description ?? '',
        parameters: Object.keys(schema?.properties ?? {}),
        required: schema?.required ?? [],
      };
    });

    let sampleCall: { toolName: string; isError: boolean; output: unknown } | null = null;
    if (probeTool === 'view_cart') {
      const res = await client.callTool({ name: 'view_cart', arguments: {} });
      sampleCall = {
        toolName: 'view_cart',
        isError: Boolean(res.isError),
        output: extractToolPayload(res),
      };
    } else if (probeTool === 'search_restaurants') {
      const res = await client.callTool({
        name: 'search_restaurants',
        arguments: { open_only: true, limit: 3 },
      });
      sampleCall = {
        toolName: 'search_restaurants',
        isError: Boolean(res.isError),
        output: extractToolPayload(res),
      };
    }

    const latencyMs = Date.now() - startedAt;
    const serverInfo = client.getServerVersion();

    return Response.json({
      ok: true,
      endpoint: MCP_SERVER_URL,
      latencyMs,
      serverInfo: serverInfo ?? { name: 'twiggy-mcp', version: '0.1.0' },
      tools,
      sampleCall,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const msg = err instanceof Error ? err.message : 'Failed to connect to Twiggy MCP server.';
    return Response.json(
      {
        ok: false,
        endpoint: MCP_SERVER_URL,
        latencyMs,
        error: msg,
      },
      { status: 502 },
    );
  } finally {
    await transport.close().catch(() => {});
  }
}
