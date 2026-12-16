import type { PostToolContext } from "@/lib/mcp/server";
import { isAdminUser } from "@/lib/supabase-server";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

/**
 * The only scope the endpoint and its metadata ask for. MCP clients take the
 * scope from here, so Claude Code has no reason to ask for `openid`, and the
 * project keeps its HS256 signing key.
 */
export const MCP_SCOPE = "email";

const MCP_PATH = "/api/mcp";
const METADATA_PATH = "/.well-known/oauth-protected-resource";

/** How long Supabase Auth gets to answer before the caller is told to try again. */
const AUTH_TIMEOUT_MS = 8000;

/** The address of this site as the request reached it. */
export function requestOrigin(request: Request): string {
  return new URL(request.url).origin;
}

/** Where a client finds out which login server protects `/api/mcp` (RFC 9728). */
export function resourceMetadataUrl(origin: string): string {
  return `${origin}${METADATA_PATH}${MCP_PATH}`;
}

/** The login server of the project, or null when the site has no Supabase address. */
function supabaseAuthServer(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/auth/v1` : null;
}

/**
 * The protected resource metadata: this endpoint is the resource and Supabase
 * Auth is the login server. Null when the site has no Supabase address.
 */
export function protectedResourceMetadata(origin: string): Record<string, unknown> | null {
  const authorizationServer = supabaseAuthServer();
  if (!authorizationServer) return null;
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [authorizationServer],
    scopes_supported: [MCP_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "ttqteo posts",
  };
}

export type McpLogin =
  | { ok: true; context: PostToolContext }
  | { ok: false; response: Response };

function reply(
  status: number,
  error: string,
  description: string,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { error, error_description: description },
    { status, headers: { "cache-control": "no-store", ...headers } },
  );
}

/**
 * 401 with the address of the metadata, so the client can start a login. The
 * `error` part is only for a request that did bring a token (RFC 6750).
 */
function unauthorized(origin: string, description: string, tokenWasSent: boolean): Response {
  const parts = [
    ...(tokenWasSent ? ['error="invalid_token"'] : []),
    `resource_metadata="${resourceMetadataUrl(origin)}"`,
    `scope="${MCP_SCOPE}"`,
  ];
  return reply(401, tokenWasSent ? "invalid_token" : "unauthorized", description, {
    "www-authenticate": `Bearer ${parts.join(", ")}`,
  });
}

function bearerToken(request: Request): string | null {
  const match = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

/**
 * Whether the token itself carries `app_metadata.admin = true`. The table
 * policy reads this copy and not the one in the database, which is what
 * `getUser` returns, so a claim set a minute ago does not count until the next
 * token. Only call it for a token that Supabase has accepted: the payload is
 * read here, never verified.
 */
function tokenHasAdminClaim(token: string): boolean {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
    return payload?.app_metadata?.admin === true;
  } catch {
    return false;
  }
}

type Lookup = { kind: "user"; user: User } | { kind: "rejected" } | { kind: "unavailable" };

/** Whether a failed answer from Supabase Auth says "try again" rather than "no". */
function isTryAgain(error: { status?: number }): boolean {
  const { status } = error;
  return typeof status !== "number" || status === 0 || status === 429 || status >= 500;
}

/** Asks Supabase Auth who the token belongs to. It is the only judge of the token. */
async function lookUpUser(supabase: SupabaseClient, token: string): Promise<Lookup> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), AUTH_TIMEOUT_MS);
  });
  try {
    const answer = await Promise.race([supabase.auth.getUser(token), timeout]);
    if (answer === "timeout") {
      console.error("[mcp] Supabase Auth did not answer in time");
      return { kind: "unavailable" };
    }
    if (answer.error) {
      if (isTryAgain(answer.error)) {
        // The status only: the message of an error can echo what was sent.
        console.error("[mcp] Supabase Auth is not available, status", answer.error.status ?? 0);
        return { kind: "unavailable" };
      }
      return { kind: "rejected" };
    }
    return answer.data.user ? { kind: "user", user: answer.data.user } : { kind: "rejected" };
  } catch {
    console.error("[mcp] Supabase Auth could not be reached");
    return { kind: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The login check of the endpoint. It runs before the MCP SDK sees a request,
 * whatever its method, and answers every case that is not "the admin, with a
 * token that carries the admin claim":
 *
 * - no token, a bad one or an expired one: 401 with the metadata address;
 * - someone else, or `ADMIN_EMAIL` not set: 403;
 * - the admin, but the token has no `app_metadata.admin`: 403 that says so;
 * - Supabase Auth cannot be reached: 503, and not 401, so Claude Code does
 *   not start a new login for nothing.
 *
 * Nothing here uses a service role key. The client it returns carries the
 * public key and the caller's token, for this request only.
 */
export async function checkMcpLogin(request: Request): Promise<McpLogin> {
  const origin = requestOrigin(request);
  const token = bearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: unauthorized(origin, "Log in to use this endpoint.", Boolean(request.headers.get("authorization"))),
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    console.error("[mcp] NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is not set");
    return { ok: false, response: reply(500, "server_error", "The site is not set up for Supabase.") };
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const found = await lookUpUser(supabase, token);
  if (found.kind === "unavailable") {
    return {
      ok: false,
      response: reply(503, "temporarily_unavailable", "Supabase Auth could not be reached. Try again in a few seconds.", {
        "retry-after": "5",
      }),
    };
  }
  if (found.kind === "rejected") {
    return { ok: false, response: unauthorized(origin, "The token is not valid. Log in again.", true) };
  }

  if (!isAdminUser(found.user)) {
    return {
      ok: false,
      response: reply(403, "forbidden", "This account is not the admin of this site."),
    };
  }
  if (!tokenHasAdminClaim(token)) {
    return {
      ok: false,
      response: reply(
        403,
        "forbidden",
        "This is the admin account, but its login token has no app_metadata.admin claim, so the posts table would refuse every write. Set the claim in Supabase, then log in again. See docs/claude-post-mcp.md.",
      ),
    };
  }

  return { ok: true, context: { supabase, userId: found.user.id, origin } };
}
