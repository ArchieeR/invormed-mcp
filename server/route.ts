// =============================================================================
// Next.js App Router — MCP endpoint (Streamable HTTP transport)
// =============================================================================
//
// Place this file at: src/app/api/mcp/route.ts
//
// This is the actual route handler used at invormed.com/api/mcp.
// It creates a fresh MCP server per request (stateless) and resolves
// the authenticated user via Firebase ID token or MCP_UID fallback.
// =============================================================================

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function resolveUid(request: Request): Promise<string | null> {
  // Dev mode bypass
  const devUid = process.env.DEV_UID;
  if (devUid) return devUid;

  // Firebase ID token auth
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      // Replace with your own Firebase Admin import
      const { adminAuth } = await import('@/lib/firebase/admin');
      const decoded = await adminAuth.verifyIdToken(token);
      return decoded.uid;
    } catch {
      // Fall through to MCP_UID
    }
  }

  // Default user for unauthenticated MCP clients (e.g. Claude.ai connector)
  return process.env.MCP_UID ?? null;
}

async function handleMcpRequest(request: Request) {
  const uid = await resolveUid(request);
  if (!uid) {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' }, id: null },
      { status: 401 },
    );
  }

  try {
    const { WebStandardStreamableHTTPServerTransport } = await import(
      '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
    );
    const { createServer } = await import('./server');

    const server = createServer(uid);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, // Stateless — no session tracking
    });

    await server.connect(transport);
    return await transport.handleRequest(request);
  } catch (err) {
    console.error('MCP request error:', err);
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null },
      { status: 500 },
    );
  }
}

export const POST = handleMcpRequest;
export const GET = handleMcpRequest;
export const DELETE = handleMcpRequest;
