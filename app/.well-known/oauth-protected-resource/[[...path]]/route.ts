import { protectedResourceMetadata, requestOrigin } from "@/lib/mcp/auth";

export const dynamic = "force-dynamic";

type RouteParams = {
  params: Promise<{ path?: string[] }>;
};

const json = (body: unknown, status: number) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", "access-control-allow-origin": "*" },
  });

/**
 * RFC 9728 metadata of the MCP endpoint. It answers at the root and at
 * `api/mcp`, the place a client asks for a resource at `/api/mcp`, and 404 for
 * any other path.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { path } = await params;
  const rest = (path ?? []).join("/");
  if (rest !== "" && rest !== "api/mcp") return json({ error: "not_found" }, 404);

  const metadata = protectedResourceMetadata(requestOrigin(request));
  if (!metadata) {
    console.error("[mcp] NEXT_PUBLIC_SUPABASE_URL is not set");
    return json({ error: "server_error" }, 500);
  }
  return json(metadata, 200);
}
