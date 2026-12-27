import NextLink from "next/link"
import type { ComponentProps } from "react"

/**
 * next/link without preloading. The archive is served through the main TrueScout
 * site, where Next.js preload requests come back as 404; clicks are not affected.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />
}
