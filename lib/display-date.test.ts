import { describe, expect, it } from "vitest";
import { displayDate } from "@/lib/display-date";

// Setting TZ in a test proves nothing (worker threads ignore it), so these
// cases pin the behaviour with values whose UTC day differs from their local one.
describe("displayDate", () => {
  it("reads an ISO timestamp in UTC", () => {
    expect(displayDate("2026-10-20T09:00:00Z")).toBe("20 Oct 2026");
    expect(displayDate("2026-12-01T23:30:00+00:00")).toBe("1 Dec 2026");
    expect(displayDate("2026-01-01T00:30:00+07:00")).toBe("31 Dec 2025");
  });

  it("reads the microsecond timestamps the table returns", () => {
    expect(displayDate("2026-10-20T03:28:47.586552+00:00")).toBe("20 Oct 2026");
  });

  it("takes a time with no zone as UTC", () => {
    expect(displayDate("2026-10-20T23:59:00")).toBe("20 Oct 2026");
  });

  it("reads a bare date from its digits", () => {
    expect(displayDate("2025-05-31")).toBe("31 May 2025");
    expect(displayDate("2025-01-01")).toBe("1 Jan 2025");
  });

  it("reads the legacy day-month-year date from its digits", () => {
    expect(displayDate("31-05-2025")).toBe("31 May 2025");
  });

  it("gives back what it cannot read", () => {
    expect(displayDate("not a date")).toBe("not a date");
    expect(displayDate("2025-13-40")).toBe("2025-13-40");
  });
});
