import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * A small in-memory stand-in for the part of the Supabase client that the post
 * code uses on the `blogs` table: select, insert, update and delete with `eq`,
 * `neq`, `is`, `not` and `ilike` filters, `order`, `limit`, `single` and `maybeSingle`.
 *
 * It behaves like the database where the post code depends on it:
 * - a filter is applied to the rows, so a write with a stale `updated_at` really
 *   changes nothing;
 * - timestamps come back in the database's own format, with microseconds and
 *   `+00:00`, and are compared as instants at microsecond precision, so a value
 *   that went through `Date` (milliseconds) no longer matches;
 * - the slug is unique (error code 23505);
 * - the table policy: with `admin: false` the reader only sees published rows
 *   and every write changes zero rows, with no error, as RLS does;
 * - a column in `missing` is one the database has not got yet: a select that
 *   names it (or filters or sorts on it) fails with 42703, a write that sends it
 *   with PGRST204, and `*` leaves it out.
 */

export type FakeRow = Record<string, unknown>;
export type FakeFilter = { column: string; op: "eq" | "neq" | "is" | "not" | "ilike"; value: unknown };
export type FakeCall = {
  op: "select" | "insert" | "update" | "delete";
  payload?: FakeRow;
  filters: FakeFilter[];
};
export type FakeError = { message: string; code?: string };

export type FakeBlogs = {
  client: SupabaseClient;
  rows: FakeRow[];
  calls: FakeCall[];
  /** Adds a row. Fields that are left out get the values a new draft has. */
  seed(row?: FakeRow): FakeRow;
  /** The stored row, as the next reader would see it. */
  get(id: string): FakeRow | undefined;
  /** The next insert, update or delete fails with this error and changes nothing. */
  failNextWrite(error: FakeError): void;
  /** The next plain read (not the rows an insert or update returns) fails with this error. */
  failNextRead(error: FakeError): void;
};

const TIMESTAMP =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|\+00(?::?00)?)$/;
const TIMESTAMP_COLUMNS = new Set(["created_at", "updated_at", "deleted_at"]);

/** The database's own format: `2026-10-20T03:28:47.586552+00:00`. */
export function dbTimestamp(value: string): string {
  const m = TIMESTAMP.exec(value);
  return m ? `${m[1]}T${m[2]}.${(m[3] ?? "").padEnd(6, "0")}+00:00` : value;
}

/** The instant at microsecond precision, so two spellings of one instant compare equal. */
function instant(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const m = TIMESTAMP.exec(value);
  return m ? `${m[1]}T${m[2]}.${(m[3] ?? "").padEnd(6, "0")}` : value;
}

function matches(row: FakeRow, filter: FakeFilter): boolean {
  const have = row[filter.column];
  const timestamp = TIMESTAMP_COLUMNS.has(filter.column);
  const same = (a: unknown, b: unknown) => (timestamp ? instant(a) === instant(b) : a === b);
  if (filter.op === "is") return (have ?? null) === filter.value;
  // Only `not ... is` is used by the post code, so that is all `not` means here.
  if (filter.op === "not") return (have ?? null) !== filter.value;
  if (filter.op === "ilike") {
    if (typeof have !== "string") return false;
    const source = String(filter.value)
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/%/g, ".*")
      .replace(/_/g, ".");
    return new RegExp(`^${source}$`, "is").test(have);
  }
  if (filter.op === "neq") return !same(have, filter.value);
  return same(have, filter.value);
}

type Mode = "select" | "insert" | "update" | "delete";
type Shape = "many" | "single" | "maybe";
type Result = { data: unknown; error: FakeError | null };

export function createFakeBlogs({
  admin = true,
  missing = [],
}: { admin?: boolean; missing?: string[] } = {}): FakeBlogs {
  const rows: FakeRow[] = [];
  const calls: FakeCall[] = [];
  let nextId = 1;
  let pendingFailure: FakeError | null = null;
  let pendingReadFailure: FakeError | null = null;

  const drop = (row: FakeRow): FakeRow => {
    for (const column of missing) delete row[column];
    return row;
  };
  const unknownColumn = (column: string): FakeError => ({
    code: "42703",
    message: `column blogs.${column} does not exist`,
  });

  const slugTaken = (slug: unknown, exceptId: unknown) =>
    rows.some((r) => r.slug === slug && r.id !== exceptId);
  const duplicate: FakeError = {
    code: "23505",
    message: 'duplicate key value violates unique constraint "blogs_slug_key"',
  };

  const draft = (): FakeRow => {
    const now = dbTimestamp(new Date().toISOString());
    return {
      id: `post-${nextId++}`,
      slug: `slug-${nextId}`,
      title: "Untitled",
      description: null,
      content: "",
      is_published: false,
      type: "article",
      format: "normal",
      tags: null,
      guide_section: null,
      guide_order: null,
      author_id: null,
      views: 0,
      likes: 0,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
  };

  const normalise = (payload: FakeRow): FakeRow => {
    const out: FakeRow = { ...payload };
    for (const column of TIMESTAMP_COLUMNS) {
      if (typeof out[column] === "string") out[column] = dbTimestamp(out[column] as string);
    }
    return out;
  };

  class Query implements PromiseLike<Result> {
    private mode: Mode = "select";
    private payload: FakeRow | undefined;
    private filters: FakeFilter[] = [];
    private returning = false;
    private columns: string | undefined;
    private shape: Shape = "many";
    private sort: { column: string; ascending: boolean } | undefined;
    private max: number | undefined;

    select(columns?: string) {
      if (this.mode !== "select") this.returning = true;
      this.columns = columns;
      return this;
    }
    insert(payload: FakeRow) {
      this.mode = "insert";
      this.payload = payload;
      return this;
    }
    update(payload: FakeRow) {
      this.mode = "update";
      this.payload = payload;
      return this;
    }
    delete() {
      this.mode = "delete";
      return this;
    }
    eq(column: string, value: unknown) {
      this.filters.push({ column, op: "eq", value });
      return this;
    }
    neq(column: string, value: unknown) {
      this.filters.push({ column, op: "neq", value });
      return this;
    }
    is(column: string, value: unknown) {
      this.filters.push({ column, op: "is", value });
      return this;
    }
    not(column: string, op: "is", value: unknown) {
      this.filters.push({ column, op: "not", value });
      return this;
    }
    ilike(column: string, pattern: string) {
      this.filters.push({ column, op: "ilike", value: pattern });
      return this;
    }
    order(column: string, options?: { ascending?: boolean }) {
      this.sort = { column, ascending: options?.ascending ?? true };
      return this;
    }
    limit(count: number) {
      this.max = count;
      return this;
    }
    single() {
      this.shape = "single";
      return this;
    }
    maybeSingle() {
      this.shape = "maybe";
      return this;
    }

    then<A = Result, B = never>(
      onfulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
      onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
    ): PromiseLike<A | B> {
      return Promise.resolve(this.run()).then(onfulfilled, onrejected);
    }

    private project(row: FakeRow): FakeRow {
      if (!this.columns || this.columns.trim() === "*") return { ...row };
      const out: FakeRow = {};
      for (const column of this.columns.split(",").map((c) => c.trim())) out[column] = row[column];
      return out;
    }

    private shaped(found: FakeRow[]): Result {
      const list = found.map((row) => this.project(row));
      if (this.shape === "many") return { data: list, error: null };
      if (list.length === 1) return { data: list[0], error: null };
      if (list.length === 0 && this.shape === "maybe") return { data: null, error: null };
      return {
        data: null,
        error: {
          code: "PGRST116",
          message: "JSON object requested, multiple (or no) rows returned",
        },
      };
    }

    private run(): Result {
      calls.push({
        op: this.mode,
        ...(this.payload ? { payload: { ...this.payload } } : {}),
        filters: [...this.filters],
      });

      // A column the database has not got fails the whole statement, before any row.
      const named = [
        ...(this.columns && this.columns.trim() !== "*"
          ? this.columns.split(",").map((c) => c.trim())
          : []),
        ...this.filters.map((f) => f.column),
        ...(this.sort ? [this.sort.column] : []),
      ];
      const unknown = named.find((column) => missing.includes(column));
      if (unknown) return { data: null, error: unknownColumn(unknown) };
      const sent = Object.keys(this.payload ?? {}).find((column) => missing.includes(column));
      if (sent) {
        return {
          data: null,
          error: {
            code: "PGRST204",
            message: `Could not find the '${sent}' column of 'blogs' in the schema cache`,
          },
        };
      }

      const visible = (row: FakeRow) => admin || row.is_published === true;
      const selected = rows.filter(
        (row) => visible(row) && this.filters.every((f) => matches(row, f)),
      );

      if (this.mode === "select") {
        if (pendingReadFailure) {
          const error = pendingReadFailure;
          pendingReadFailure = null;
          return { data: null, error };
        }
        if (this.sort) {
          const { column, ascending } = this.sort;
          selected.sort((a, b) => {
            const x = String(a[column] ?? "");
            const y = String(b[column] ?? "");
            return ascending ? x.localeCompare(y) : y.localeCompare(x);
          });
        }
        return this.shaped(this.max === undefined ? selected : selected.slice(0, this.max));
      }

      if (pendingFailure) {
        const error = pendingFailure;
        pendingFailure = null;
        return { data: null, error };
      }

      if (this.mode === "insert") {
        const row = drop({ ...draft(), ...normalise(this.payload ?? {}) });
        if (!admin) return { data: this.returning ? [] : null, error: null };
        if (slugTaken(row.slug, row.id)) return { data: null, error: duplicate };
        rows.push(row);
        return this.returning ? this.shaped([row]) : { data: null, error: null };
      }

      // Policy: a write the policy hides finds no row, so it changes zero rows.
      const writable = admin ? selected : [];

      if (this.mode === "update") {
        const patch = normalise(this.payload ?? {});
        if ("slug" in patch && writable.some((row) => slugTaken(patch.slug, row.id))) {
          return { data: null, error: duplicate };
        }
        for (const row of writable) Object.assign(row, patch);
        return this.returning ? this.shaped(writable) : { data: null, error: null };
      }

      for (const row of writable) rows.splice(rows.indexOf(row), 1);
      return this.returning ? this.shaped(writable) : { data: null, error: null };
    }
  }

  const client = {
    from(table: string) {
      if (table !== "blogs") throw new Error(`fake-blogs: unexpected table ${table}`);
      return new Query();
    },
  } as unknown as SupabaseClient;

  return {
    client,
    rows,
    calls,
    seed(row = {}) {
      const stored = drop({ ...draft(), ...normalise(row) });
      rows.push(stored);
      return stored;
    },
    get(id) {
      return rows.find((row) => row.id === id);
    },
    failNextWrite(error) {
      pendingFailure = error;
    },
    failNextRead(error) {
      pendingReadFailure = error;
    },
  };
}
