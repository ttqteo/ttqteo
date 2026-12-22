import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { ShareCardImage } from "@/components/share-card-image";
import { paperSlugs } from "@/data/papers";
import { shareCardFor } from "@/lib/share-card";
import { SHARE_IMAGE_SIZE } from "@/lib/share-metadata";

/**
 * The share image of the page at the same path: /og/blog/x is the picture of
 * /blog/x. One route instead of `opengraph-image` files, which cannot sit under
 * the catch-all segments that posts and chapters use.
 */
export const dynamic = "force-static";
export const revalidate = 3600;

export function generateStaticParams() {
  return [{ path: [] }, ...paperSlugs.map((slug) => ({ path: ["research", slug] }))];
}

export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const card = await shareCardFor(path.map(decodeURIComponent));
  if (!card) return new Response("Not found", { status: 404 });

  const [serif, mono, avatar] = await Promise.all([
    readFile(join(process.cwd(), "assets/fonts/Newsreader-Display-Light.ttf")),
    readFile(join(process.cwd(), "assets/fonts/JetBrainsMono-Regular.ttf")),
    readFile(join(process.cwd(), "public/images/avatar.png"), "base64"),
  ]);

  return new ImageResponse(<ShareCardImage card={card} avatar={`data:image/png;base64,${avatar}`} />, {
    ...SHARE_IMAGE_SIZE,
    fonts: [
      { name: "Newsreader", data: serif, weight: 400, style: "normal" },
      { name: "JetBrains Mono", data: mono, weight: 400, style: "normal" },
    ],
  });
}
