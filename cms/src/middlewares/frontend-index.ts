import fs from 'node:fs/promises'
import path from 'node:path'

const SPA_ENTRY = 'index.html'
const STATIC_FILE_PATTERN = /\.[a-z0-9]+$/i
const RESERVED_PREFIXES = [
  '/admin',
  '/api',
  '/email',
  '/upload',
  '/uploads',
  '/users-permissions',
  '/content-manager',
  '/content-type-builder',
  '/i18n'
]

const PAGES = ['', 'product-center', 'factory-strength', 'oem', 'downloads', 'about', 'contact', 'privacy']

const renderSitemap = async (ctx: any) => {
  const origin = (String(strapi.config.get('server.url') || '') || `${ctx.protocol}://${ctx.host}`).replace(/\/$/, '')
  const products = (await strapi.documents('api::product.product').findMany({ status: 'draft', limit: 1000 })) as any[]
  const paths = [...PAGES, ...products.filter((item) => item.slug).map((item) => `product-center/${encodeURIComponent(item.slug)}`)]
  const urls = paths.map((item) => `<url><loc>${origin}/${item}</loc></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`
}

const shouldServeFrontendEntry = (urlPath: string) => {
  if (!urlPath || urlPath === '/') return true
  if (STATIC_FILE_PATTERN.test(urlPath)) return false
  return !RESERVED_PREFIXES.some((prefix) => urlPath === prefix || urlPath.startsWith(`${prefix}/`))
}

export default () => {
  return async (ctx: any, next: () => Promise<void>) => {
    if (ctx.method !== 'GET' && ctx.method !== 'HEAD') {
      await next()
      return
    }

    if (ctx.path === '/sitemap.xml') {
      ctx.type = 'application/xml; charset=utf-8'
      ctx.body = await renderSitemap(ctx)
      return
    }

    if (!shouldServeFrontendEntry(ctx.path)) {
      await next()
      return
    }

    const entryPath = path.join(strapi.dirs.static.public, SPA_ENTRY)

    try {
      const html = await fs.readFile(entryPath, 'utf8')
      // Always revalidate the entry so visitors get the new hashed assets right after a release.
      ctx.set('Cache-Control', 'no-cache')
      ctx.type = 'text/html; charset=utf-8'
      ctx.body = ctx.method === 'HEAD' ? '' : html
      return
    } catch {
      await next()
    }
  }
}
