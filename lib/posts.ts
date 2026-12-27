import { toPostFormat, type PostFormat } from "@/lib/html-post";
import { getAllBlogs } from "@/lib/markdown";
import { normalizeType, toUnifiedMdxPost } from "@/lib/post-mapping";
import { extractPrivateNotes, PRIVATE_NOTE_ATTR, stripPrivateNotes } from "@/lib/private-note";
import { supabasePublic } from "@/lib/supabase-public";
import { createSupabaseServerClient } from "@/lib/supabase-server";

export type PostSource = "mdx" | "supabase";
/**
 * Two kinds, because only two behave differently: an article stands alone,
 * a guide belongs to a series and carries its section and order.
 *
 * `post`, `reading` and `paper` used to be separate values, but nothing ever
 * branched on the difference between reading and paper, and all three are
 * still read back as `article` — see `normalizeType`.
 */
export type PostType = "article" | "guide";

export type UnifiedPost = {
  id: string;
  slug: string;
  title: string;
  description?: string;
  type: PostType;
  isPublished: boolean;
  source: PostSource;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  tags?: string;
  guideSection?: string;
  guideOrder?: number;
  /** Left out means normal. */
  format?: PostFormat;
};

export type PostsView = "active" | "trash";

export type GetAllPostsOptions = {
  view?: PostsView;
  includeMdx?: boolean;
};

const BASE_COLUMNS = "id, slug, title, description, is_published, created_at, updated_at, deleted_at";

type PostRowQuery = (
  columns: string
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Columns a database may not have got yet, each with the error message that says so. */
const OPTIONAL_COLUMNS = [
  { columns: ["type"], missing: /'?type'? column|column .*type.* does not exist/i },
  { columns: ["tags"], missing: /tags/i },
  { columns: ["guide_section", "guide_order"], missing: /guide_(section|order)/i },
  { columns: ["format"], missing: /format/i },
];

/**
 * Runs `runQuery` with progressively fewer optional columns, so the site keeps
 * working against a DB that predates any of the migrations. The database names
 * one missing column at a time, in any order, so this goes on until none is left.
 */
async function selectPostRows(runQuery: PostRowQuery): Promise<UnifiedPost[]> {
  let optional = OPTIONAL_COLUMNS;
  const select = () =>
    runQuery([BASE_COLUMNS, ...optional.flatMap((group) => group.columns)].join(", "));

  let { data, error } = await select();
  while (error) {
    const { message } = error;
    const absent = optional.find((group) => group.missing.test(message));
    if (!absent) break;
    optional = optional.filter((group) => group !== absent);
    ({ data, error } = await select());
  }
  if (error) {
    console.error("[posts] supabase error:", error.message);
    return [];
  }

  const rows = (data || []) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    title: (r.title as string) || "Untitled",
    description: (r.description as string | null) ?? undefined,
    // A column that was left out reads as absent, and these are its defaults.
    type: normalizeType(r.type),
    isPublished: !!r.is_published,
    source: "supabase" as const,
    createdAt: (r.created_at as string) || (r.updated_at as string) || new Date().toISOString(),
    updatedAt: (r.updated_at as string) || (r.created_at as string) || new Date().toISOString(),
    deletedAt: (r.deleted_at as string | null) ?? null,
    tags: (r.tags as string | null) ?? undefined,
    guideSection: (r.guide_section as string | null) ?? undefined,
    // numeric column: PostgREST tra ve string, luon boc Number()
    guideOrder: r.guide_order != null ? Number(r.guide_order) : undefined,
    format: toPostFormat(r.format),
  }));
}

export async function getSupabasePosts(view: PostsView = "active"): Promise<UnifiedPost[]> {
  const supabase = await createSupabaseServerClient();

  return selectPostRows((columns) => {
    const q = supabase
      .from("blogs")
      .select(columns)
      .order("updated_at", { ascending: false });
    return view === "trash" ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  });
}

/**
 * Published posts read through the cookie-free client, so pages using it stay
 * statically renderable. Admin views must keep using `getSupabasePosts()`.
 */
export async function getPublishedSupabasePosts(): Promise<UnifiedPost[]> {
  return selectPostRows((columns) =>
    supabasePublic
      .from("blogs")
      .select(columns)
      .eq("is_published", true)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
  );
}

export type SupabasePostFull = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  content: string;
  isPublished: boolean;
  type: PostType;
  createdAt: string;
  updatedAt: string;
  tags: string | null;
  guideSection: string | null;
  guideOrder: number | null;
  format: PostFormat;
};

export async function getSupabasePostBySlug(slug: string): Promise<SupabasePostFull | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("blogs")
    .select("*")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  return mapPostRow(data, error);
}

/**
 * Published-only lookup through the cookie-free client. Public pages should try
 * this first and only fall back to `getSupabasePostBySlug()` (which reads
 * cookies, forcing a dynamic render) when previewing an unpublished draft.
 */
export async function getPublishedSupabasePostBySlug(
  slug: string
): Promise<SupabasePostFull | null> {
  const { data, error } = await supabasePublic
    .from("blogs")
    .select("*")
    .eq("slug", slug)
    .eq("is_published", true)
    .is("deleted_at", null)
    .maybeSingle();

  const post = mapPostRow(data, error);
  // Ghi chú riêng của người viết bị cắt ngay tại đây, nên không trang công khai
  // nào nhận được nó: không thân bài, không mục lục (tính từ chính chuỗi này),
  // không payload RSC gửi xuống trình duyệt.
  // An HTML post is the author's own page and is served exactly as stored.
  if (!post || post.format === "html") return post;
  return { ...post, content: stripPrivateNotes(post.content) };
}

/**
 * The HTML of a live HTML post, exactly as stored, through the cookie-free
 * client. `null` for anything else, a database that has no `format` column
 * included. A failure throws, so it is never cached as "not there".
 */
export async function getPublishedHtmlContent(slug: string): Promise<string | null> {
  const { data, error } = await supabasePublic
    .from("blogs")
    .select("*")
    .eq("slug", slug)
    .eq("is_published", true)
    .is("deleted_at", null)
    .maybeSingle();

  if (error) throw new Error(`[posts] supabase error: ${error.message}`);
  if (!data || toPostFormat(data.format) !== "html") return null;
  return (data.content as string | null) ?? "";
}

export type PostWithNotes = {
  id: string;
  slug: string;
  title: string;
  isPublished: boolean;
  updatedAt: string;
  notes: string[];
};

/**
 * Every post outside the trash that carries private notes, with each note's
 * inner HTML, for /admin/notes. Notes live inside `content`, so there is no
 * table to read them from: `ilike` narrows the rows so the page does not pull
 * every post body, and `extractPrivateNotes` does the real parsing. A post that
 * only mentions the attribute in its text passes the filter, parses to no
 * notes, and is dropped here.
 *
 * Cookie client on purpose: RLS only lets the admin read drafts.
 */
export async function getPostsWithPrivateNotes(): Promise<PostWithNotes[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("blogs")
    // Not a list of columns, so a database with no `format` column still answers.
    .select("*")
    .is("deleted_at", null)
    .ilike("content", `%${PRIVATE_NOTE_ATTR}%`)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("[posts] supabase error:", error.message);
    return [];
  }

  return ((data || []) as Record<string, unknown>[]).flatMap((r) => {
    // An HTML post has no private notes: its text is the author's own page.
    if (toPostFormat(r.format) === "html") return [];
    const notes = extractPrivateNotes((r.content as string) || "");
    if (notes.length === 0) return [];
    return [
      {
        id: String(r.id),
        slug: String(r.slug),
        title: (r.title as string) || "Untitled",
        isPublished: !!r.is_published,
        updatedAt: (r.updated_at as string) || (r.created_at as string) || new Date().toISOString(),
        notes,
      },
    ];
  });
}

function mapPostRow(
  data: unknown,
  error: { message: string } | null
): SupabasePostFull | null {
  if (error || !data) return null;

  const r = data as Record<string, unknown>;
  return {
    id: String(r.id),
    slug: String(r.slug),
    title: (r.title as string) || "Untitled",
    description: (r.description as string | null) ?? null,
    content: (r.content as string) || "",
    isPublished: !!r.is_published,
    type: normalizeType(r.type),
    createdAt: (r.created_at as string) || (r.updated_at as string) || new Date().toISOString(),
    updatedAt: (r.updated_at as string) || (r.created_at as string) || new Date().toISOString(),
    tags: (r.tags as string | null) ?? null,
    guideSection: (r.guide_section as string | null) ?? null,
    guideOrder: r.guide_order != null ? Number(r.guide_order) : null,
    format: toPostFormat(r.format),
  };
}

export async function getMdxPosts(): Promise<UnifiedPost[]> {
  const blogs = await getAllBlogs();
  return blogs.map(toUnifiedMdxPost);
}

export async function getAllPosts(opts: GetAllPostsOptions = {}): Promise<UnifiedPost[]> {
  const { view = "active", includeMdx = true } = opts;
  const dbPosts = await getSupabasePosts(view);
  const mdxPosts = view === "trash" || !includeMdx ? [] : await getMdxPosts();

  // MDX is source of truth: if a slug exists in both, drop the DB copy.
  const mdxSlugs = new Set(mdxPosts.map((p) => p.slug));
  const dedupedDb = dbPosts.filter((p) => !mdxSlugs.has(p.slug));

  return [...dedupedDb, ...mdxPosts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Published DB posts + published MDX posts, without touching `cookies()`.
 * This is what public listing pages (`/`, `/blog`) should use.
 */
export async function getPublishedPosts(): Promise<UnifiedPost[]> {
  const [dbPosts, mdxPosts] = await Promise.all([
    getPublishedSupabasePosts(),
    getMdxPosts(),
  ]);

  const publishedMdx = mdxPosts.filter((p) => p.isPublished);

  // MDX is source of truth: if a slug exists in both, drop the DB copy.
  const mdxSlugs = new Set(publishedMdx.map((p) => p.slug));
  const dedupedDb = dbPosts.filter((p) => !mdxSlugs.has(p.slug));

  return [...dedupedDb, ...publishedMdx].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
