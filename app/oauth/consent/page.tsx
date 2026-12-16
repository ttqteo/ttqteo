import { LoginButton } from "@/app/admin/login-button";
import { Button } from "@/components/ui/button";
import {
  CONSENT_MESSAGES,
  consentPath,
  isAuthorizationId,
  refusalForAuthError,
  type ConsentRefusal,
} from "@/lib/oauth-consent";
import { httpUrl } from "@/lib/site-path";
import { createSupabaseServerClient, getUser, isAdminUser } from "@/lib/supabase-server";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ConsentForm } from "./consent-form";

// A page for one person and one request: search engines have no business with it.
export const metadata: Metadata = {
  title: "Cho phép truy cập",
  robots: { index: false, follow: false },
};

// Reading the details of a request can approve it (see below), so the page is
// never cached and never built ahead. Nothing links here either: the only way
// in is the browser that Claude Code opens, so nothing prefetches it.
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ConsentPage({ searchParams }: PageProps) {
  const { authorization_id: authorizationId } = await searchParams;

  // The order of the checks is the point of this page. Each one stops before
  // the next, so a malformed id or a visitor who is not the admin never causes
  // a call to the OAuth endpoints: those tie a request to whoever reads it.
  if (!isAuthorizationId(authorizationId)) return <Problem reason="request" />;

  const user = await getUser();
  if (!user) {
    return (
      <Shell>
        <p className="text-muted-foreground max-w-sm">
          Một ứng dụng xin đăng nhập vào ttqteo. Đăng nhập bằng Google để xem và quyết định.
        </p>
        <LoginButton next={consentPath(authorizationId)} />
      </Shell>
    );
  }

  if (!isAdminUser(user)) {
    return (
      <Problem reason="not-admin">
        <p className="font-mono text-xs text-muted-foreground break-all">{user.email}</p>
      </Problem>
    );
  }

  // One page view reads the details once, and only here. For an app that this
  // admin allowed before, this read approves the request by itself and answers
  // with the address to go back to. That is why nothing else may read it: not a
  // metadata function, not a second component, not a retry.
  const supabase = await createSupabaseServerClient();
  let details;
  try {
    details = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  } catch (error) {
    console.error("[oauth-consent] details threw:", error instanceof Error ? error.name : "unknown");
    return <Problem reason="unavailable" />;
  }
  if (details.error || !details.data) {
    console.error("[oauth-consent] details failed:", details.error?.status, details.error?.code);
    return <Problem reason={details.error ? refusalForAuthError(details.error) : "unavailable"} />;
  }
  const data = details.data;

  // The app was allowed before and Supabase has approved this request already.
  // The page does not send the browser on by itself: a press is still needed.
  if (!("authorization_id" in data)) {
    const redirectUrl = httpUrl(data.redirect_url);
    if (!redirectUrl) return <Problem reason="bad-redirect" />;
    // The address holds the code. It goes to the link and is not printed.
    const target = new URL(redirectUrl);
    return (
      <Shell>
        <Heading>Đã cho phép từ trước</Heading>
        <p className="text-muted-foreground max-w-sm">
          Bạn đã cho phép ứng dụng này trước đây, nên không cần hỏi lại. Bấm Tiếp tục để quay về:
        </p>
        <p className="font-mono text-sm break-all" data-testid="redirect-target">
          {target.origin}
          {target.pathname}
        </p>
        <Button asChild size="lg" className="w-full max-w-sm">
          <a href={redirectUrl} rel="noreferrer">
            Tiếp tục
          </a>
        </Button>
      </Shell>
    );
  }

  const address = httpUrl(data.redirect_uri);
  if (!address) return <Problem reason="bad-redirect" />;
  const target = new URL(address);

  return (
    <Shell>
      <Heading>Cho phép truy cập?</Heading>
      <section className="w-full max-w-md space-y-5 text-left">
        <div className="rounded-lg border p-4 space-y-4">
          <div className="space-y-1">
            <p className="font-mono text-xs text-muted-foreground tracking-widest uppercase">
              Ứng dụng
            </p>
            <p className="text-lg font-medium break-words" data-testid="client-name">
              {data.client.name}
            </p>
            <p className="text-xs text-muted-foreground">
              Tên này do ứng dụng tự đặt, ttqteo không kiểm tra.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-mono text-xs text-muted-foreground tracking-widest uppercase">
              Sau khi quyết định, trình duyệt quay về
            </p>
            <p className="font-mono text-sm break-all" data-testid="redirect-uri">
              {target.host}
            </p>
            <p className="font-mono text-xs text-muted-foreground break-all">{target.href}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Nếu cho phép, ứng dụng này có thể đọc và sửa bài viết trên ttqteo.dev bằng tài khoản{" "}
          <span className="font-mono break-all">{data.user.email}</span>.
        </p>
        <ConsentForm authorizationId={authorizationId} />
      </section>
    </Shell>
  );
}

/** The frame of the /admin login screen: the name, then what the page says. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-[720px] mx-auto px-4">
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-8 text-center">
        <div>
          <h1 className="font-serif text-4xl">ttqteo</h1>
          <p className="font-mono text-xs text-muted-foreground mt-3 tracking-widest uppercase">
            private area
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 className="font-serif text-2xl">{children}</h2>;
}

/** A stop, in one short sentence. No button on it can approve anything. */
function Problem({ reason, children }: { reason: ConsentRefusal; children?: ReactNode }) {
  return (
    <Shell>
      <p role="alert" className="max-w-sm text-sm text-destructive">
        {CONSENT_MESSAGES[reason]}
      </p>
      {children}
    </Shell>
  );
}
