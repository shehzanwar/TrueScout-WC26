/**
 * Single source of truth for where this app is mounted.
 *
 * next.config.ts uses BASE_PATH as `basePath`. <Link>, the router and file-based
 * metadata get the prefix automatically; raw fetch() calls and plain <a href>
 * attributes must go through withBase().
 */
export const BASE_PATH = "/world-cup-2026"
export const SITE_URL = `https://truescout.vercel.app${BASE_PATH}`

export function withBase(path: `/${string}`): string {
  return `${BASE_PATH}${path}`
}
