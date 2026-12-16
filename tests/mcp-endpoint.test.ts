// @vitest-environment node
// Node, not happy-dom: with a `window` auth-js thinks it runs in a browser and
// takes another path than it does on the server.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as metadataRoute } from "@/app/.well-known/oauth-protected-resource/[[...path]]/route";
import { DELETE, GET, POST } from "@/app/api/mcp/route";
import { createPostServer } from "@/lib/mcp/server";

// The real server is used, wrapped so a test can see what it was given and
// add a probe tool to the one request it is testing.
vi.mock("@/lib/mcp/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mcp/server")>();
  return { ...actual, createPostServer: vi.fn(actual.createPostServer) };
});

const SUPABASE = "https://abcd.supabase.co";
const ANON_KEY = "anon-key-for-tests";
const ADMIN = "owner@example.com";
const ORIGIN = "http://localhost:3000";
const METADATA_URL = `${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`;

// ---- a fake Supabase: only the network is faked ----

type Behavior =
  | { user: Record<string, unknown> } // 200 with this user
  | { status: number; body?: unknown } // an error answer
  | "network" // the connection fails
  | "hang"; // never answers

/** What Supabase Auth says for each token, by token. */
const authAnswers = new Map<string, Behavior>();
/** The calls that reached the PostgREST side, with the headers that matter. */
const restCalls: { url: string; authorization: string | null; apikey: string | null }[] = [];
/** Every token this run made, so the console can be searched for them. */
const issued: string[] = [];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  if (url.pathname === "/auth/v1/user") {
    const token = headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    const behavior = authAnswers.get(token) ?? {
      status: 401,
      body: { code: 401, error_code: "bad_jwt", msg: "invalid JWT: unable to parse or verify signature" },
    };
    if (behavior === "network") throw new TypeError("fetch failed");
    if (behavior === "hang") return new Promise<Response>(() => {});
    if ("user" in behavior) return json(200, behavior.user);
    return json(behavior.status, behavior.body ?? { msg: "error" });
  }
  if (url.pathname.startsWith("/rest/v1/")) {
    restCalls.push({
      url: url.toString(),
      authorization: headers.get("authorization"),
      apikey: headers.get("apikey"),
    });
    return json(200, []);
  }
  return json(404, { msg: "not faked" });
});

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
let tokenCount = 0;

/** A token in the shape of a Supabase access token. Supabase, not the test, says if it is good. */
function makeToken(payload: Record<string, unknown>): string {
  tokenCount += 1;
  const token = [
    b64({ alg: "HS256", typ: "JWT" }),
    b64({ aud: "authenticated", ...payload }),
    `signature-${tokenCount}-SECRET`,
  ].join(".");
  issued.push(token);
  return token;
}

function userRecord(id: string, email: string, appMetadata: Record<string, unknown>) {
  return {
    id,
    aud: "authenticated",
    role: "authenticated",
    email,
    app_metadata: appMetadata,
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
}

/** The admin as Supabase knows them, with a token that has the claim. */
function adminToken(): string {
  const token = makeToken({ sub: "sub-in-token", app_metadata: { admin: true } });
  authAnswers.set(token, { user: userRecord("id-from-supabase", ADMIN, { admin: true }) });
  return token;
}

// ---- requests ----

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "claude-code", version: "2.0.0" },
  },
};

function mcpRequest(
  token: string | null,
  { method = "POST", body }: { method?: string; body?: unknown } = {},
): Request {
  return new Request(`${ORIGIN}/api/mcp`, {
    method,
    headers: {
      accept: "application/json, text/event-stream",
      ...(method === "POST" ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: method === "POST" ? JSON.stringify(body ?? INITIALIZE) : undefined,
  });
}

/** A request of the 2026-07-28 revision: it names its version, client and method in headers and in `_meta`. */
function modernRequest(
  token: string,
  method: string,
  { id, name, params }: { id: number; name?: string; params: Record<string, unknown> },
): Request {
  return new Request(`${ORIGIN}/api/mcp`, {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(name ? { "mcp-name": name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientInfo": { name: "test-client", version: "1" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

/** The one JSON-RPC message in a response, whether it came as JSON or as an event stream. */
async function messageOf(response: Response): Promise<Record<string, any>> {
  const text = await response.text();
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    const data = text.split("\n").find((line) => line.startsWith("data:"));
    return JSON.parse(data!.slice("data:".length));
  }
  return JSON.parse(text);
}

// ---- the console ----

const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((name) =>
  vi.spyOn(console, name),
);

function printed(): string {
  return consoleSpies
    .flatMap((spy) => spy.mock.calls)
    .flat()
    .map((arg) => (arg instanceof Error ? `${arg.message}\n${arg.stack}` : typeof arg === "string" ? arg : JSON.stringify(arg)))
    .join("\n");
}

/** The three parts of every token made, each searched for on its own. */
function tokenParts(): string[] {
  return issued.flatMap((token) => [token, ...token.split(".")]);
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ANON_KEY);
  vi.stubEnv("ADMIN_EMAIL", ADMIN);
  vi.stubGlobal("fetch", fakeFetch);
  for (const spy of consoleSpies) spy.mockImplementation(() => {});
  vi.mocked(createPostServer).mockClear();
});

afterEach(() => {
  // No test run may print a token, so every test is held to it, not one test.
  const output = printed();
  for (const part of tokenParts()) expect(output).not.toContain(part);

  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fakeFetch.mockClear();
  authAnswers.clear();
  restCalls.length = 0;
  issued.length = 0;
  for (const spy of consoleSpies) spy.mockClear();
});

/**
 * Gives the server of the next request a tool that finishes after a short
 * wait, so a test can see whether the tool is done when the handler returns.
 */
async function addProbeToolToNextServer(): Promise<{ finished: () => boolean }> {
  const { createPostServer: real } = await vi.importActual<typeof import("@/lib/mcp/server")>("@/lib/mcp/server");
  let finished = false;
  vi.mocked(createPostServer).mockImplementationOnce((context) => {
    const server = real(context);
    server.registerTool("probe", { description: "Finishes after a short wait." }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      finished = true;
      return { content: [{ type: "text" as const, text: "done" }] };
    });
    return server;
  });
  return { finished: () => finished };
}

/** The proof that a refusal never reached the MCP server. */
async function expectNoMcpAnswer(response: Response) {
  expect(createPostServer).not.toHaveBeenCalled();
  const text = await response.text();
  expect(text).not.toContain("jsonrpc");
}

// ---- tests ----

describe("401: no valid login", () => {
  it.each(["POST", "GET", "DELETE"])(
    "%s without a token gets 401 with the metadata address and the email scope, and Supabase is not asked",
    async (method) => {
      const handler = { POST, GET, DELETE }[method as "POST" | "GET" | "DELETE"];
      const response = await handler(mcpRequest(null, { method }));
      expect(response.status).toBe(401);
      const challenge = response.headers.get("www-authenticate") ?? "";
      expect(challenge).toMatch(/^Bearer /);
      expect(challenge).toContain(`resource_metadata="${METADATA_URL}"`);
      expect(challenge).toContain('scope="email"');
      expect(challenge).not.toContain("error=");
      expect(fakeFetch).not.toHaveBeenCalled();
      await expectNoMcpAnswer(response);
    },
  );

  it("a token Supabase does not know gets 401 with the same challenge, plus invalid_token", async () => {
    const token = makeToken({ sub: "nobody", app_metadata: { admin: true } });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain('error="invalid_token"');
    expect(challenge).toContain(`resource_metadata="${METADATA_URL}"`);
    expect(challenge).toContain('scope="email"');
    await expectNoMcpAnswer(response);
  });

  it.each([
    ["an expired token", 403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT: token is expired" }],
    ["a session that was ended", 403, { code: 403, error_code: "session_not_found", msg: "Session not found" }],
    ["a malformed token", 400, { code: 400, error_code: "validation_failed", msg: "bad" }],
  ])("%s gets 401, whatever status Supabase used", async (_name, status, body) => {
    const token = makeToken({ sub: "u", app_metadata: { admin: true } });
    authAnswers.set(token, { status, body });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(`resource_metadata="${METADATA_URL}"`);
    await expectNoMcpAnswer(response);
  });

  it("another scheme than Bearer gets 401", async () => {
    const request = new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: { authorization: "Basic dXNlcjpwYXNz", "content-type": "application/json" },
      body: JSON.stringify(INITIALIZE),
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('scope="email"');
    await expectNoMcpAnswer(response);
  });
});

describe("403: a valid login that may not use the endpoint", () => {
  it("another user, even with the admin claim in the token, gets 403", async () => {
    const token = makeToken({ sub: "other", app_metadata: { admin: true } });
    authAnswers.set(token, { user: userRecord("other-id", "someone@example.com", { admin: true }) });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBeNull();
    const body = await response.clone().json();
    expect(body.error_description).not.toContain("app_metadata");
    await expectNoMcpAnswer(response);
  });

  it("an unset ADMIN_EMAIL turns everyone away, the admin too", async () => {
    vi.stubEnv("ADMIN_EMAIL", undefined);
    const response = await POST(mcpRequest(adminToken()));
    expect(response.status).toBe(403);
    await expectNoMcpAnswer(response);
  });

  it("an empty ADMIN_EMAIL turns everyone away", async () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    const token = makeToken({ sub: "x", app_metadata: { admin: true } });
    authAnswers.set(token, { user: userRecord("no-email", "", { admin: true }) });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(403);
    await expectNoMcpAnswer(response);
  });

  it("the admin whose token lacks the claim gets 403 with a message of its own", async () => {
    const token = makeToken({ sub: "admin", app_metadata: {} });
    authAnswers.set(token, { user: userRecord("id", ADMIN, {}) });
    const other = makeToken({ sub: "other", app_metadata: { admin: true } });
    authAnswers.set(other, { user: userRecord("o", "someone@example.com", { admin: true }) });

    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(403);
    const message = (await response.clone().json()).error_description as string;
    expect(message).toContain("app_metadata.admin");
    expect(message).toContain("docs/claude-post-mcp.md");
    // Not the message of the user who is not the admin.
    const otherMessage = (await (await POST(mcpRequest(other))).json()).error_description as string;
    expect(message).not.toBe(otherMessage);
    await expectNoMcpAnswer(response);
  });

  it("a claim in the database but not in the token is still 403", async () => {
    // getUser answers with the database copy of app_metadata; the table policy
    // reads the token, so the token is what counts.
    const token = makeToken({ sub: "admin", app_metadata: {} });
    authAnswers.set(token, { user: userRecord("id", ADMIN, { admin: true }) });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(403);
    expect((await response.clone().json()).error_description).toContain("app_metadata.admin");
    await expectNoMcpAnswer(response);
  });

  it.each([
    ["the string true", "true"],
    ["a one", 1],
    ["the claim in user_metadata only", undefined],
  ])("a claim that is not the boolean true (%s) is 403", async (_name, value) => {
    const payload =
      value === undefined
        ? { sub: "a", app_metadata: {}, user_metadata: { admin: true } }
        : { sub: "a", app_metadata: { admin: value } };
    const token = makeToken(payload);
    authAnswers.set(token, { user: userRecord("id", ADMIN, { admin: true }) });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(403);
    await expectNoMcpAnswer(response);
  });

  it("a token that is not a three-part JWT but is accepted by Supabase has no claim, so 403", async () => {
    const token = "opaque-token-without-parts";
    issued.push(token);
    authAnswers.set(token, { user: userRecord("id", ADMIN, { admin: true }) });
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(403);
    await expectNoMcpAnswer(response);
  });
});

describe("503: Supabase cannot be reached", () => {
  it.each([
    ["the connection fails", "network" as const],
    ["Supabase answers 502", { status: 502, body: "<html>bad gateway</html>" }],
    ["Supabase answers 500", { status: 500, body: { msg: "boom" } }],
    ["Supabase answers 429", { status: 429, body: { msg: "slow down" } }],
  ])("%s: 503, no new login, no MCP answer", async (_name, behavior) => {
    const token = makeToken({ sub: "admin", app_metadata: { admin: true } });
    authAnswers.set(token, behavior);
    const response = await POST(mcpRequest(token));
    expect(response.status).toBe(503);
    expect(response.headers.get("www-authenticate")).toBeNull();
    expect(response.headers.get("retry-after")).toBeTruthy();
    await expectNoMcpAnswer(response);
  });

  it("Supabase that never answers gives 503 after the wait", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const token = makeToken({ sub: "admin", app_metadata: { admin: true } });
    authAnswers.set(token, "hang");
    const pending = POST(mcpRequest(token));
    await vi.advanceTimersByTimeAsync(8000);
    const response = await pending;
    expect(response.status).toBe(503);
    await expectNoMcpAnswer(response);
  });
});

describe("500: the site itself is not set up", () => {
  it("answers 500, not a login, when the Supabase address is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const response = await POST(mcpRequest(adminToken()));
    expect(response.status).toBe(500);
    expect(fakeFetch).not.toHaveBeenCalled();
    await expectNoMcpAnswer(response);
  });
});

describe("the admin", () => {
  it("can initialize with a 2025-era client message", async () => {
    const response = await POST(mcpRequest(adminToken()));
    expect(response.status).toBe(200);
    const message = await messageOf(response);
    expect(message).toMatchObject({ jsonrpc: "2.0", id: 1 });
    expect(message.result.serverInfo.name).toBe("ttqteo-posts");
    expect(typeof message.result.protocolVersion).toBe("string");
    expect(createPostServer).toHaveBeenCalledTimes(1);
  });

  it("gets the MCP server only after Supabase has said who the token belongs to", async () => {
    await POST(mcpRequest(adminToken()));
    const calls = fakeFetch.mock.calls.map(([input]) => new URL(String(input)).pathname);
    expect(calls).toEqual(["/auth/v1/user"]);
  });

  it("gives the server the id Supabase returned for the token, not one read from the token", async () => {
    // The token says `sub-in-token`; Supabase says `id-from-supabase`.
    const token = adminToken();
    expect(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub).toBe("sub-in-token");

    await POST(mcpRequest(token));
    expect(createPostServer).toHaveBeenCalledTimes(1);
    const context = vi.mocked(createPostServer).mock.calls[0][0];
    expect(context.userId).toBe("id-from-supabase");
    expect(context.origin).toBe(ORIGIN);
  });

  it("gives the server a client with the public key and the caller's token, made for this request only", async () => {
    const token = adminToken();
    await POST(mcpRequest(token));
    await POST(mcpRequest(token));
    expect(createPostServer).toHaveBeenCalledTimes(2);
    const [first, second] = vi.mocked(createPostServer).mock.calls.map(([context]) => context.supabase);
    expect(first).not.toBe(second);

    await first.from("blogs").select("id");
    expect(restCalls).toHaveLength(1);
    expect(restCalls[0].authorization).toBe(`Bearer ${token}`);
    expect(restCalls[0].apikey).toBe(ANON_KEY);
  });

  it("has the response complete when the handler returns, so a tool has finished inside the request", async () => {
    // A 2025-era client gets the Response first and the SDK runs the tool
    // while the body is read. Next.js collects revalidatePath when the route
    // returns, so the tool must be done by then.
    const probe = await addProbeToolToNextServer();

    const response = await POST(
      mcpRequest(adminToken(), {
        body: { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "probe", arguments: {} } },
      }),
    );
    expect(probe.finished()).toBe(true);
    const message = await messageOf(response);
    expect(message.result.content[0].text).toBe("done");
  });

  it("keeps the status and the headers the SDK chose", async () => {
    // A stateless server has no stream to open and nothing to delete.
    for (const [handler, method] of [[GET, "GET"], [DELETE, "DELETE"]] as const) {
      const response = await handler(mcpRequest(adminToken(), { method }));
      expect(response.status).toBe(405);
      await response.text();
    }
    const initialized = await POST(mcpRequest(adminToken()));
    expect(initialized.headers.get("content-type")).toMatch(/application\/json|text\/event-stream/);
  });

  it("is refused a subscription, so no response can stay open", async () => {
    // With the SDK's default limit this opens an event stream, a subscription,
    // instead of answering.
    const response = await POST(
      modernRequest(adminToken(), "subscriptions/listen", {
        id: 9,
        params: { notifications: { toolsListChanged: true } },
      }),
    );
    expect(response.headers.get("content-type")).toContain("application/json");
    const message = await messageOf(response);
    expect(message.error).toMatchObject({ code: -32603, message: "Subscription limit reached" });
  });

  it("serves a 2026-era client too, and the tool has finished when the handler returns", async () => {
    const probe = await addProbeToolToNextServer();

    const response = await POST(
      modernRequest(adminToken(), "tools/call", { id: 11, name: "probe", params: { name: "probe", arguments: {} } }),
    );
    expect(response.status).toBe(200);
    expect(probe.finished()).toBe(true);
    expect((await messageOf(response)).result.content[0].text).toBe("done");
  });
});

describe("the metadata", () => {
  const ask = (path?: string[], origin = ORIGIN) =>
    metadataRoute(new Request(`${origin}/.well-known/oauth-protected-resource`), {
      params: Promise.resolve({ path }),
    });

  it.each([
    ["the root", undefined],
    ["api/mcp", ["api", "mcp"]],
  ])("answers for %s and names the endpoint and the login server", async (_name, path) => {
    const response = await ask(path);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resource).toBe(`${ORIGIN}/api/mcp`);
    expect(body.authorization_servers).toEqual([`${SUPABASE}/auth/v1`]);
    expect(body.scopes_supported).toEqual(["email"]);
  });

  it("names the origin the request came to", async () => {
    const response = await ask(["api", "mcp"], "https://ttqteo.dev");
    expect((await response.json()).resource).toBe("https://ttqteo.dev/api/mcp");
  });

  it("does not double the slash when the Supabase address ends with one", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", `${SUPABASE}/`);
    const body = await (await ask()).json();
    expect(body.authorization_servers).toEqual([`${SUPABASE}/auth/v1`]);
  });

  it.each([["api"], ["mcp"], ["api", "mcp", "extra"], ["api", "posts"], ["other"]])(
    "answers 404 for the path %j",
    async (...path) => {
      const response = await ask(path);
      expect(response.status).toBe(404);
    },
  );

  it("answers 500 when the site has no Supabase address", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect((await ask()).status).toBe(500);
  });
});

describe("the console", () => {
  it("the check that no token is printed does find one that is", () => {
    const token = makeToken({ sub: "leak" });
    console.error("failed for", token);
    expect(printed()).toContain(token);
    // Clear it, or the check after each test would fail this test for it.
    for (const spy of consoleSpies) spy.mockClear();
  });
});
