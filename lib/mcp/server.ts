import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { registerPostTools } from "@/lib/mcp/post-tools";

/**
 * What a tool may use. It is built by lib/mcp/auth.ts for one request, after
 * Supabase has accepted the caller's token and the caller is the admin.
 *
 * - `supabase`: the public key and the caller's token on every call, so the
 *   table policy judges each query as the caller. Made for this request only.
 * - `userId`: the id of the user that Supabase returned for the token.
 * - `origin`: the address of this site as the request reached it, for links.
 */
export type PostToolContext = {
  supabase: SupabaseClient;
  userId: string;
  origin: string;
};

/**
 * One MCP server for one request: the endpoint is stateless, so nothing here
 * outlives the call. The post tools are in lib/mcp/post-tools.ts.
 */
export function createPostServer(context: PostToolContext): McpServer {
  const server = new McpServer(
    { name: "ttqteo-posts", version: "1.0.0" },
    {
      instructions:
        "Write, edit and publish the posts of ttqteo.dev. A new post is always a draft. A post is either a normal post, written from Markdown, or an HTML post, a whole page with its own CSS and JavaScript.",
    },
  );
  registerPostTools(server, context);
  return server;
}
