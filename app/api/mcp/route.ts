import { createMcpHandler } from "@modelcontextprotocol/server";
import { checkMcpLogin } from "@/lib/mcp/auth";
import { createPostServer } from "@/lib/mcp/server";

// Streamable HTTP, stateless: every request gets its own server and nothing is
// kept between calls. Each request needs the caller's token, so none of it can
// be cached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Reads the whole body before the response goes back to Next.js. For a
 * 2025-era client the SDK returns the Response first and runs the tool while
 * the body is read, and Next.js collects the `revalidatePath` calls of a route
 * when the route returns, so a call made later could be lost. Reading it here
 * means the tool has finished inside the request. The status and the headers
 * stay as the SDK made them.
 */
async function settled(response: Response): Promise<Response> {
  const body = await response.arrayBuffer();
  return new Response(body.byteLength > 0 ? body : null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/**
 * The login check comes first, for every method, so the SDK never sees a
 * request that is not the admin's.
 */
async function handle(request: Request): Promise<Response> {
  const login = await checkMcpLogin(request);
  if (!login.ok) return login.response;

  const handler = createMcpHandler(() => createPostServer(login.context), {
    // No subscription may keep a response open: the body is read to its end.
    maxSubscriptions: 0,
    onerror: (error) => console.error("[mcp]", error.message),
  });
  try {
    return await settled(await handler.fetch(request));
  } finally {
    await handler.close();
  }
}

export { handle as GET, handle as POST, handle as DELETE };
