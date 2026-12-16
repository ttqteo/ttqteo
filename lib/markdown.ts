import { promises as fs } from "fs";
import matter from "gray-matter";
import { compileMDX } from "next-mdx-remote/rsc";
import path from "path";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeCodeTitles from "rehype-code-titles";
import rehypePrism from "rehype-prism-plus";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { readMinutesOfMdx } from "./read-time";
import { tocFromMarkdown } from "./toc";
import { visit } from "unist-util-visit";
import { page_routes, ROUTES } from "./routes-config";

// custom components imports
import Files from "@/components/markdown/files";
import Image from "@/components/markdown/image";
import Link from "@/components/markdown/link";
import Note from "@/components/markdown/note";
import Outlet from "@/components/markdown/outlet";
import Pre from "@/components/markdown/pre";
import { Stepper, StepperItem } from "@/components/markdown/stepper";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getIconName, hasSupportedExtension } from "./utils";

// add custom components
const components = {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  pre: Pre,
  Note,
  Stepper,
  StepperItem,
  img: Image,
  a: Link,
  Outlet,
  Files,
  table: Table,
  thead: TableHeader,
  th: TableHead,
  tr: TableRow,
  tbody: TableBody,
  t: TableCell,
};

// can be used for other pages like blogs, Guides etc
async function parseMdx<Frontmatter>(rawMdx: string) {
  return await compileMDX<Frontmatter>({
    source: rawMdx,
    options: {
      parseFrontmatter: true,
      mdxOptions: {
        rehypePlugins: [
          preProcess,
          rehypeCodeTitles,
          rehypeCodeTitlesWithLogo,
          rehypePrism,
          rehypeSlug,
          rehypeAutolinkHeadings,
          postProcess,
        ],
        remarkPlugins: [remarkGfm],
      },
    },
    components,
  });
}

// logic for docs

export type BaseMdxFrontmatter = {
  title: string;
  description: string;
};

export async function getDocsForSlug(slug: string) {
  try {
    const contentPath = getDocsContentPath(slug);
    const rawMdx = await fs.readFile(contentPath, "utf-8");
    return await parseMdx<BaseMdxFrontmatter>(rawMdx);
  } catch (err) {
    console.log(err);
  }
}

export async function getDocsTocs(slug: string) {
  const contentPath = getDocsContentPath(slug);
  const rawMdx = await fs.readFile(contentPath, "utf-8");
  // captures between ## - #### can modify accordingly
  const headingsRegex = /^(#{2,4})\s(.+)$/gm;
  let match;
  const extractedHeadings = [];
  while ((match = headingsRegex.exec(rawMdx)) !== null) {
    const headingLevel = match[1].length;
    const headingText = match[2].trim();
    const slug = sluggify(headingText);
    extractedHeadings.push({
      level: headingLevel,
      text: headingText,
      href: `#${slug}`,
    });
  }
  return extractedHeadings;
}

export function getPreviousNext(path: string) {
  const index = page_routes.findIndex(({ href }) => href == `/${path}`);
  return {
    prev: page_routes[index - 1],
    next: page_routes[index + 1],
  };
}

function sluggify(text: string) {
  const slug = text.toLowerCase().replace(/\s+/g, "-");
  return slug.replace(/[^a-z0-9-]/g, "");
}

function getDocsContentPath(slug: string) {
  return path.join(process.cwd(), "/contents/docs/", `${slug}/index.mdx`);
}

function justGetFrontmatterFromMD<Frontmatter>(rawMd: string): Frontmatter {
  return matter(rawMd).data as Frontmatter;
}

export async function getAllChilds(pathString: string) {
  const items = pathString.split("/").filter((it) => it != "");
  let page_routes_copy = ROUTES;

  let prevHref = "";
  for (const it of items) {
    const found = page_routes_copy.find((innerIt) => innerIt.href == `/${it}`);
    if (!found) break;
    prevHref += found.href;
    page_routes_copy = found.items ?? [];
  }
  if (!prevHref) return [];

  return await Promise.all(
    page_routes_copy.map(async (it) => {
      const totalPath = path.join(
        process.cwd(),
        "/contents/docs/",
        prevHref,
        it.href,
        "index.mdx"
      );
      const raw = await fs.readFile(totalPath, "utf-8");
      return {
        ...justGetFrontmatterFromMD<BaseMdxFrontmatter>(raw),
        href: `/docs${prevHref}${it.href}`,
      };
    })
  );
}

// for copying the code in pre
const preProcess = () => (tree: any) => {
  visit(tree, (node) => {
    if (node?.type === "element" && node?.tagName === "pre") {
      const [codeEl] = node.children;
      if (codeEl.tagName !== "code") return;
      node.raw = codeEl.children?.[0].value;
    }
  });
};

const postProcess = () => (tree: any) => {
  visit(tree, "element", (node) => {
    if (node?.type === "element" && node?.tagName === "pre") {
      node.properties["raw"] = node.raw;
    }
  });
};

export type Author = {
  avatar?: string;
  handle: string;
  username: string;
  handleUrl: string;
};

export type BlogMdxFrontmatter = BaseMdxFrontmatter & {
  date: string;
  /**
   * Optional, and deliberately manual: the git commit date can't tell a real
   * revision from a reformat, so a post counts as updated only when it says so.
   */
  updated?: string;
  authors: Author[];
  cover: string;
  isPublished: boolean;
  tags: string;
  /** Legacy values still in existing frontmatter; all read back as `article`. */
  type?: "article" | "guide" | "post" | "reading" | "paper" | "note";
};

export async function getAllBlogStaticPaths() {
  try {
    const blogs = await getAllBlogs();
    return blogs?.map((blog) => blog.slug);
  } catch (err) {
    console.log(err);
  }
}
const ALLOWED_BLOG_TYPES = ["post", "reading", "paper"] as const;

async function walkMdxFiles(dir: string, base: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await walkMdxFiles(abs, base)));
    } else if (
      e.isFile() &&
      e.name.endsWith(".mdx") &&
      !e.name.startsWith("_")
    ) {
      const rel = path.relative(base, abs).replace(/\\/g, "/");
      out.push(rel);
    }
  }
  return out;
}

export async function getAllBlogs() {
  const blogFolder = path.join(process.cwd(), "/contents/blogs/");
  const relFiles = await walkMdxFiles(blogFolder, blogFolder);
  const uncheckedRes = await Promise.all(
    relFiles.map(async (relFile) => {
      const filepath = path.join(blogFolder, relFile);
      const rawMdx = await fs.readFile(filepath, "utf-8");
      const frontmatter = justGetFrontmatterFromMD<BlogMdxFrontmatter>(rawMdx);
      const rawType = (frontmatter as any).type;
      const type: "post" | "reading" | "paper" = ALLOWED_BLOG_TYPES.includes(rawType)
        ? rawType
        : "post";
      return {
        ...frontmatter,
        type,
        slug: relFile.replace(/\.mdx$/, ""),
      };
    })
  );
  if (process.env.NODE_ENV == "production") {
    return uncheckedRes.filter(
      (it) => !!it && it.isPublished
    ) as (BlogMdxFrontmatter & {
      slug: string;
    })[];
  }
  return uncheckedRes.filter((it) => !!it) as (BlogMdxFrontmatter & {
    slug: string;
  })[];
}

export async function getBlogTocs(slug: string) {
  const blogFile = path.join(process.cwd(), "/contents/blogs/", `${slug}.mdx`);
  try {
    return tocFromMarkdown(await fs.readFile(blogFile, "utf-8"));
  } catch {
    return [];
  }
}

function blogMdxPath(slug: string): string {
  return path.join(process.cwd(), "/contents/blogs/", `${slug}.mdx`);
}

/**
 * Minutes to read the MDX file of a blog post, or `null` when there is no such
 * file (the post then lives in the database and the page counts its HTML).
 */
export async function getBlogReadMinutes(slug: string): Promise<number | null> {
  let raw: string;
  try {
    raw = await fs.readFile(blogMdxPath(slug), "utf-8");
  } catch {
    return null;
  }
  return readMinutesOfMdx(raw);
}

export async function getBlogForSlug(slug: string) {
  const blogFile = blogMdxPath(slug);

  let rawMdx: string;
  try {
    rawMdx = await fs.readFile(blogFile, "utf-8");
  } catch {
    // No MDX file for this slug; the caller falls back to the DB.
    return undefined;
  }

  try {
    return await parseMdx<BlogMdxFrontmatter>(rawMdx);
  } catch (err) {
    // A compile error here used to be indistinguishable from "no such post",
    // so a malformed .mdx file 404'd silently. Keep the 404 but make it loud.
    console.error(`[markdown] failed to compile ${slug}.mdx:`, err);
    return undefined;
  }
}

function rehypeCodeTitlesWithLogo() {
  return (tree: any) => {
    visit(tree, "element", (node) => {
      if (
        node?.tagName === "div" &&
        node?.properties?.className?.includes("rehype-code-title")
      ) {
        const titleTextNode = node.children.find(
          (child: any) => child.type === "text"
        );
        if (!titleTextNode) return;

        // Extract filename and language
        const titleText = titleTextNode.value;
        const match = hasSupportedExtension(titleText);
        if (!match) return;

        const splittedNames = titleText.split(".");
        const ext = splittedNames[splittedNames.length - 1];
        const iconClass = `devicon-${getIconName(ext)}-plain text-[17px]`;

        // Insert icon before title text
        if (iconClass) {
          node.children.unshift({
            type: "element",
            tagName: "i",
            properties: { className: [iconClass, "code-icon"] },
            children: [],
          });
        }
      }
    });
  };
}
