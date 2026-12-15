import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { NextResponse } from 'next/server';
import {
  COHORTSCOPE_MCP_MANIFEST,
  createCohortScopeMcpServer,
} from '@/lib/mcp/server';

export const dynamic = 'force-dynamic';

const MCP_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version',
  'Cache-Control': 'no-store',
};

async function normalizeMcpPostRequest(req: Request): Promise<Request> {
  const accept = req.headers.get('accept') ?? '';
  const hasBothAccepts =
    accept.includes('application/json') &&
    accept.includes('text/event-stream');

  if (hasBothAccepts) {
    return req;
  }

  const headers = new Headers(req.headers);
  headers.set('accept', 'application/json, text/event-stream');
  const bodyText = await req.text();

  return new Request(req.url, {
    method: req.method,
    headers,
    body: bodyText,
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: MCP_CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(COHORTSCOPE_MCP_MANIFEST, {
    status: 200,
    headers: MCP_CORS_HEADERS,
  });
}

export async function POST(req: Request) {
  const server = createCohortScopeMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const normalizedReq = await normalizeMcpPostRequest(req);
    const response = await transport.handleRequest(normalizedReq);

    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(MCP_CORS_HEADERS)) {
      headers.set(key, value);
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } finally {
    await transport.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }
}
