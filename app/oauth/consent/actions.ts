"use server";

import {
  isAuthorizationId,
  refusalForAuthError,
  type ConsentRefusal,
} from "@/lib/oauth-consent";
import { httpUrl } from "@/lib/site-path";
import { createSupabaseServerClient, getUser, isAdminUser } from "@/lib/supabase-server";

export type DecideResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; reason: ConsentRefusal };

const refuse = (reason: ConsentRefusal): DecideResult => ({ ok: false, reason });

/**
 * The press on Allow or Deny. A Server Action is a public endpoint that any
 * POST can reach, so it checks everything again and does not trust that the
 * page showed the buttons only to the admin.
 *
 * The order is the page's: the shape of the id, then the login, then the admin,
 * and only then Supabase. A malformed id or a non-admin must cause no call to
 * the OAuth endpoints, because those tie the request to whoever calls them.
 *
 * Both calls go from this server with `skipBrowserRedirect`, and the address
 * they return is followed only when it is http or https, so a `javascript:`
 * address from an odd registration never reaches the browser's location.
 */
export async function decideAuthorization(
  authorizationId: string,
  decision: "approve" | "deny",
): Promise<DecideResult> {
  if (!isAuthorizationId(authorizationId)) return refuse("request");
  if (decision !== "approve" && decision !== "deny") return refuse("request");

  const user = await getUser();
  if (!user) return refuse("logged-out");
  if (!isAdminUser(user)) return refuse("not-admin");

  const supabase = await createSupabaseServerClient();
  try {
    const { data, error } =
      decision === "approve"
        ? await supabase.auth.oauth.approveAuthorization(authorizationId, {
            skipBrowserRedirect: true,
          })
        : await supabase.auth.oauth.denyAuthorization(authorizationId, {
            skipBrowserRedirect: true,
          });
    if (error || !data) {
      console.error("[oauth-consent] decision failed:", error?.status, error?.code);
      return refuse(error ? refusalForAuthError(error) : "unavailable");
    }
    const redirectUrl = httpUrl(data.redirect_url);
    return redirectUrl ? { ok: true, redirectUrl } : refuse("bad-redirect");
  } catch (error) {
    // auth-js returns its own errors; this is a lost connection or a bug.
    console.error("[oauth-consent] decision threw:", error instanceof Error ? error.name : "unknown");
    return refuse("unavailable");
  }
}
