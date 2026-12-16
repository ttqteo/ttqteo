"use client";

import { Button } from "@/components/ui/button";
import { CONSENT_MESSAGES } from "@/lib/oauth-consent";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { decideAuthorization } from "./actions";

type Decision = "approve" | "deny";

/** The two buttons. Nothing is decided until one of them is pressed. */
export function ConsentForm({ authorizationId }: { authorizationId: string }) {
  // Set while a press is in flight, and kept set after a good one so that the
  // second press of a double click cannot decide the request again.
  const [pending, setPending] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: Decision) => {
    if (pending) return;
    setPending(decision);
    setError(null);
    try {
      const result = await decideAuthorization(authorizationId, decision);
      if (result.ok) {
        window.location.assign(result.redirectUrl);
        return;
      }
      setError(CONSENT_MESSAGES[result.reason]);
    } catch {
      setError(CONSENT_MESSAGES.unavailable);
    }
    setPending(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <Button
          type="button"
          size="lg"
          className="flex-1"
          disabled={pending !== null}
          onClick={() => decide("approve")}
        >
          {pending === "approve" && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Cho phép
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="flex-1"
          disabled={pending !== null}
          onClick={() => decide("deny")}
        >
          {pending === "deny" && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          Từ chối
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
