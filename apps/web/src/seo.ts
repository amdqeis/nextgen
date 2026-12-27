export interface RouteSeo {
  title: string
  description: string
  canonicalPath: string
  robots: string
}

const DEFAULT_SITE_URL = 'https://nextgen.cipamokolan.id'

function resolveSiteUrl(): string {
  const configured = import.meta.env.VITE_SITE_URL
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '')
  }
  return DEFAULT_SITE_URL
}

function upsertMeta(name: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.name = name
    document.head.appendChild(element)
  }
  element.content = content
}

function upsertCanonical(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!element) {
    element = document.createElement('link')
    element.rel = 'canonical'
    document.head.appendChild(element)
  }
  element.href = href
}

export function applyRouteSeo({ title, description, canonicalPath, robots }: RouteSeo): void {
  const normalizedPath = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`
  document.title = title
  upsertMeta('description', description)
  upsertMeta('robots', robots)
  upsertCanonical(`${resolveSiteUrl()}${normalizedPath}`)
}
