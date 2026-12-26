import type { MetadataRoute } from "next"
import { getNationSlugs } from "@/lib/server-data"
import { readFileSync } from "fs"
import path from "path"
import type { PlayerResponse } from "@/lib/api"
import { SITE_URL as BASE } from "@/lib/basePath"


export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE,               priority: 1.0, changeFrequency: "yearly" },
    { url: `${BASE}/findings`, priority: 0.9, changeFrequency: "yearly" },
    { url: `${BASE}/bracket`,  priority: 0.9, changeFrequency: "yearly" },
    { url: `${BASE}/matchups`, priority: 0.9, changeFrequency: "yearly" },
    { url: `${BASE}/nations`,  priority: 0.8, changeFrequency: "yearly" },
    { url: `${BASE}/players`,  priority: 0.8, changeFrequency: "yearly" },
    { url: `${BASE}/compare`,  priority: 0.6, changeFrequency: "yearly" },
    { url: `${BASE}/brier`,    priority: 0.6, changeFrequency: "yearly" },
  ]

  const nationSlugs = await getNationSlugs().catch(() => [] as string[])
  const nationRoutes: MetadataRoute.Sitemap = nationSlugs.map((slug) => ({
    url: `${BASE}/nations/${slug}`,
    priority: 0.7,
    changeFrequency: "yearly",
  }))

  let playerRoutes: MetadataRoute.Sitemap = []
  try {
    const players = JSON.parse(
      readFileSync(path.join(process.cwd(), "public", "data", "players_lite.json"), "utf-8")
    ) as PlayerResponse[]
    playerRoutes = players
      .filter((p) => (p.wc_minutes ?? 0) > 0)
      .map((p) => ({
        url: `${BASE}/players/${p.reep_id}`,
        priority: 0.5,
        changeFrequency: "yearly" as const,
      }))
  } catch { /* players data may not exist during build */ }

  return [...staticRoutes, ...nationRoutes, ...playerRoutes]
}
