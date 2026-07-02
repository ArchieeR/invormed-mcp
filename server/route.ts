// =============================================================================
// Next.js App Router — MCP endpoint (Streamable HTTP transport)
// =============================================================================
//
// Place this file at: src/app/api/mcp/route.ts
//
// This is the actual route handler used at invormed.com/api/mcp.
// It creates a fresh MCP server per request (stateless) and resolves
// the authenticated user via API key, Firebase ID token, or DEV_UID fallback.
//
// Auth priority:
//   1. ?key=inv_... query param → look up uid from Firestore apiKeys collection
//   2. Authorization: Bearer <firebase-id-token> → verify with Firebase Admin
//   3. DEV_UID env var → dev-only bypass
// =============================================================================

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function resolveUid(request: Request): Promise<string | null> {
  // 1. API key auth (query param)
  const url = new URL(request.url);
  const apiKey = url.searchParams.get('key');
  if (apiKey) {
    try {
      const { adminDb } = await import('@/lib/firebase/admin');
      const { createHash } = await import('node:crypto');
      const keyHash = createHash('sha256').update(apiKey).digest('hex');
      const snap = await adminDb.collection('apiKeys').where('keyHash', '==', keyHash).limit(1).get();
      if (!snap.empty) {
        const doc = snap.docs[0].data();
        if (doc.active !== false) return doc.uid;
      }
    } catch {
      // Fall through to other auth methods
    }
    return null; // Invalid API key — don't fall through
  }

  // 2. Firebase ID token auth
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      const { adminAuth } = await import('@/lib/firebase/admin');
      const decoded = await adminAuth.verifyIdToken(token);
      return decoded.uid;
    } catch {
      // Fall through
    }
  }

  // 3. Dev mode bypass
  const devUid = process.env.DEV_UID;
  if (devUid) return devUid;

  return null;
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
