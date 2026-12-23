import { blogMetadata } from "@/lib/sitemap-entries";

export const metadata = blogMetadata;

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return children;
}
