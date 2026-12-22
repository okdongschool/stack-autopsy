import type { MetadataRoute } from "next";
import { getAllCategories, getAllTools } from "@/lib/data";

export const dynamic = "force-static";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://stack-autopsy.linda1476.workers.dev";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const base: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_URL}/findings`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/stack`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
  ];
  const cats: MetadataRoute.Sitemap = getAllCategories().map((c) => ({
    url: `${SITE_URL}/categories/${c.key}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.85,
  }));
  const tools: MetadataRoute.Sitemap = getAllTools().map((t) => ({
    url: `${SITE_URL}/tools/${t.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));
  return [...base, ...cats, ...tools];
}
