import { describe, expect, it } from "vitest";
import { bareDateParts, displayDate } from "@/lib/display-date";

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

  it("does not hand a day-month-year date with a bad month to Date", () => {
    // `new Date("01-13-2025")` is 13 January, so a fall-through would read it.
    expect(displayDate("01-13-2025")).toBe("01-13-2025");
    expect(displayDate("32-01-2025")).toBe("32-01-2025");
  });
});

describe("bareDateParts", () => {
  it("splits a bare year-month-day date", () => {
    expect(bareDateParts("2025-05-31")).toEqual({ year: 2025, month: 5, day: 31 });
    expect(bareDateParts("2025-01-01")).toEqual({ year: 2025, month: 1, day: 1 });
  });

  it("splits the legacy day-month-year date", () => {
    expect(bareDateParts("31-05-2025")).toEqual({ year: 2025, month: 5, day: 31 });
    expect(bareDateParts("04-01-2026")).toEqual({ year: 2026, month: 1, day: 4 });
  });

  it("ignores the whitespace around it", () => {
    expect(bareDateParts("  2025-05-31 ")).toEqual({ year: 2025, month: 5, day: 31 });
  });

  it("gives null for a month or day out of range", () => {
    expect(bareDateParts("2025-13-40")).toBeNull();
    expect(bareDateParts("2025-00-10")).toBeNull();
    expect(bareDateParts("2025-05-00")).toBeNull();
    expect(bareDateParts("32-01-2025")).toBeNull();
  });

  it("gives null for a value that is not a bare date", () => {
    expect(bareDateParts("2026-10-20T09:00:00Z")).toBeNull();
    expect(bareDateParts("2026-10-20 09:00")).toBeNull();
    expect(bareDateParts("not a date")).toBeNull();
    expect(bareDateParts("")).toBeNull();
  });
});
