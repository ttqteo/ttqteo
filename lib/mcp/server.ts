import { McpServer } from "@modelcontextprotocol/server";
import type { SupabaseClient } from "@supabase/supabase-js";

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
 * outlives the call. The post tools are registered here (Task 8).
 */
export function createPostServer(context: PostToolContext): McpServer {
  // The tools that read the context are added next. Until then it is unused.
  void context;
  return new McpServer(
    { name: "ttqteo-posts", version: "1.0.0" },
    {
      instructions: "Write, edit and publish the posts of ttqteo.dev. A new post is always a draft.",
    },
  );
}
