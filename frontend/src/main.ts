import './style.css'
import {
  loadSiteFromCms,
  submitInquiryToCms,
  type CaseItem,
  type Download,
  type InquiryPayload,
  type LocalizedText,
  type Picture,
  type Point,
  type Product,
  type ProductCategory,
  type SiteData,
  type Testimonial,
  type TextBlock
} from './api/cms'
import { copy } from './copy'
import { bindMotion } from './motion'
import { parseVideo } from './video'

type Page = 'home' | 'product-center' | 'factory-strength' | 'oem' | 'downloads' | 'about' | 'contact' | 'privacy'
type Route = { page: Page | 'product' | 'not-found'; slug?: string }
type Locale = 'en' | 'cn'

const PAGES: Page[] = ['home', 'product-center', 'factory-strength', 'oem', 'downloads', 'about', 'contact', 'privacy']
const NAV_PAGES: Page[] = ['home', 'product-center', 'factory-strength', 'oem', 'about', 'downloads', 'contact']
const LOCAL_VIDEO = '/site-assets/joesky-promo.mp4'

const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('App root not found')
const app = root

const state = {
  locale: initialLocale(),
  site: null as SiteData | null,
  selectedCategoryId: '',
  search: ''
}
let pageScope = new AbortController()

// ---------------------------------------------------------------- helpers

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem('locale')
    if (saved === 'en' || saved === 'cn') return saved
  } catch {
    // Storage can be blocked; fall back to the browser language.
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'cn' : 'en'
}

const t = () => copy[state.locale]
/** Short inline translation. */
const tr = (cn: string, en: string) => (state.locale === 'cn' ? cn : en)

function textOf(value?: LocalizedText) {
  return value ? value[state.locale] || value.en || value.cn || '' : ''
}

function esc(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** CMS text as escaped paragraphs. */
function paragraphs(value: string) {
  return value
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${esc(part).replaceAll('\n', '<br>')}</p>`)
    .join('')
}

function pathOf(page: Page) {
  return page === 'home' ? '/' : `/${page}`
}

function pageLabel(page: Page) {
  const nav = t().nav
  const labels: Record<Page, string> = {
    home: nav.home,
    'product-center': nav.productCenter,
    'factory-strength': nav.factoryStrength,
    oem: nav.oem,
    downloads: tr('资料下载', 'Downloads'),
    about: nav.about,
    contact: nav.contact,
    privacy: nav.privacy
  }
  return labels[page]
}

function readRoute(): Route {
  const segments = location.pathname.split('/').filter(Boolean)
  const [first, second] = segments
  if (!first || first === 'index.html' || first === 'home') return { page: 'home' }
  if (first === 'product-center' && second && segments.length === 2) {
    try {
      return { page: 'product', slug: decodeURIComponent(second) }
    } catch {
      return { page: 'not-found' }
    }
  }
  if (segments.length === 1 && PAGES.includes(first as Page)) return { page: first as Page }
  return { page: 'not-found' }
}

/** Links from the previous hash based version keep working. */
function upgradeLegacyHash() {
  const match = location.hash.match(/^#\/([\w-]*)/)
  if (match) history.replaceState(null, '', pathOf(PAGES.includes(match[1] as Page) ? (match[1] as Page) : 'home'))
}

function brand() {
  const value = textOf(state.site?.brand)
  return value || tr('乔天', 'JoeSky')
}

function contactInfo() {
  const contact = state.site?.contact
  return { email: contact?.email || '', phone: contact?.phone || '', address: textOf(contact?.address) }
}

function img(src: string, alt: string, attributes = 'loading="lazy"') {
  return `<img src="${esc(src)}" alt="${esc(alt)}" decoding="async" ${attributes} />`
}

const arrow = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
const chevron = (direction: 'left' | 'right') =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${direction === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`

// ---------------------------------------------------------------- products

const bundledProductImages: Record<string, string> = {
  '3d-tempered-glass-film': '/site-assets/product-3d-glass.png',
  'tablet-film': '/site-assets/product-tablet-film.png',
  'phone-case': '/site-assets/product-phone-case.png',
  'lens-protection-film': '/site-assets/product-lens-film.jpg'
}

function getProducts(): Product[] {
  return (state.site?.products || []).map((product) => ({
    ...product,
    image: product.image || product.gallery?.[0] || bundledProductImages[product.slug || ''] || ''
  }))
}

function productPath(product: Product) {
  return `/product-center/${encodeURIComponent(product.slug || product.id)}`
}

function productPicture(product: Product, attributes?: string) {
  return product.image
    ? img(product.image, textOf(product.name), attributes)
    : `<span class="image-placeholder">${img('/site-assets/logo-joesky.svg', '', 'loading="lazy"')}</span>`
}

function getCategories(): ProductCategory[] {
  return (state.site?.categories || []).filter((item) => item.status !== 'disabled').sort((a, b) => (a.sort || 0) - (b.sort || 0))
}

function productCategoryName(product: Product) {
  const category = (state.site?.categories || []).find((item) => item.id === product.categoryId || (item.slug && item.slug === product.categorySlug))
  return textOf(category?.name) || tr('3C 配件', '3C Accessories')
}

function descendantIds(categories: ProductCategory[], id: string) {
  const ids = new Set([id])
  for (let grown = true; grown; ) {
    grown = false
    categories.forEach((item) => {
      if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) {
        ids.add(item.id)
        grown = true
      }
    })
  }
  return ids
}

function renderProductCard(product: Product) {
  return `
    <article class="product-card">
      <a class="product-card__image" href="${productPath(product)}" tabindex="-1" aria-hidden="true">${productPicture(product)}</a>
      <div class="product-card__body">
        <span class="tag">${esc(productCategoryName(product))}</span>
        <h3><a href="${productPath(product)}">${esc(textOf(product.name))}</a></h3>
        <p>${esc(textOf(product.summary))}</p>
        <div class="pills">${(product.tags || []).slice(0, 3).map((tag) => `<span>${esc(tag)}</span>`).join('')}</div>
        <a class="text-link" href="${productPath(product)}">${t().details}${arrow}</a>
      </div>
    </article>`
}

// ---------------------------------------------------------------- shared blocks

function sectionHead(eyebrow: string, title: string, body = '') {
  return `
    <div class="section-head">
      <span class="eyebrow">${esc(eyebrow)}</span>
      <h2>${esc(title)}</h2>
      ${body ? `<p>${esc(body)}</p>` : ''}
    </div>`
}

function logo(variant: 'dark' | 'light') {
  const src = state.site?.logo?.[variant] || (variant === 'dark' ? '/site-assets/logo-joesky.svg' : '/site-assets/logo-joesky-light.svg')
  return `<img class="site-logo" src="${esc(src)}" alt="JoeSky" />`
}

function renderHeader(active: Route['page']) {
  const current = active === 'product' ? 'product-center' : active
  const links = NAV_PAGES.map(
    (page) => `<a href="${pathOf(page)}" ${page === current ? 'class="is-active" aria-current="page"' : ''}>${esc(pageLabel(page))}</a>`
  ).join('')
  return `
    <a class="skip-link" href="#main">${tr('跳到正文', 'Skip to content')}</a>
    <div class="scroll-progress" aria-hidden="true"></div>
    <header class="site-header">
      <div class="shell site-header__inner">
        <a class="site-brand" href="/" aria-label="JoeSky ${tr('首页', 'home')}">${logo('dark')}</a>
        <nav class="site-nav" id="site-nav" aria-label="${tr('主导航', 'Primary')}">${links}</nav>
        <div class="site-header__actions">
          <button class="site-lang" data-action="language" type="button" lang="${state.locale === 'cn' ? 'en' : 'zh-CN'}">${t().langToggle}</button>
          <a class="button button--accent button--small site-header__cta" href="/contact">${t().requestPrice}</a>
          <button class="menu-toggle" data-action="menu" type="button" aria-expanded="false" aria-controls="site-nav" aria-label="${tr('菜单', 'Menu')}"><span></span><span></span><span></span></button>
        </div>
      </div>
    </header>`
}

function renderQr(kind: 'whatsapp' | 'wechat') {
  const social = state.site?.social
  const image = kind === 'whatsapp' ? social?.whatsappQr : social?.wechatQr
  const account = kind === 'whatsapp' ? social?.whatsappNumber : social?.wechatId
  const name = kind === 'whatsapp' ? 'WhatsApp' : tr('微信', 'WeChat')
  return `
    <figure class="qr">
      <div class="qr__frame ${image ? '' : 'qr__frame--empty'}">
        ${image ? img(image, `${name} QR`, 'loading="lazy" data-zoom') : `<span>${tr('二维码<br>即将上线', 'QR code<br>coming soon')}</span>`}
      </div>
      <figcaption><strong>${name}</strong>${account ? `<span>${esc(account)}</span>` : image ? `<span>${tr('扫码添加', 'Scan to chat')}</span>` : ''}</figcaption>
    </figure>`
}

function whatsappLink() {
  const digits = (state.site?.social?.whatsappNumber || '').replace(/\D/g, '')
  return digits.length >= 7 ? `https://wa.me/${digits}` : ''
}

/** A contact field may hold several values, e.g. "a@x.com / b@x.com"; each gets its own line. */
function splitContacts(value: string) {
  return value.split(/\s*(?:[\/,;，；、|]|\n)\s*/).map((item) => item.trim()).filter(Boolean)
}

function footerContact(icon: string, label: string, value: string, href: string) {
  return `<li class="footer-contact"><span class="footer-contact__icon" aria-hidden="true"><svg viewBox="0 0 24 24">${icon}</svg></span><span class="footer-contact__text"><small>${esc(label)}</small>${href ? `<a href="${esc(href)}">${esc(value)}</a>` : `<span>${esc(value)}</span>`}</span></li>`
}

function renderFooter() {
  const { email, phone, address } = contactInfo()
  const mailIcon = '<path d="M4 6h16v12H4zM4 7l8 6 8-6"/>'
  const phoneIcon = '<path d="M6.6 3.5 9.4 4.4 10 8.4 8 9.9a12 12 0 0 0 6.1 6.1l1.5-2 4 .6.9 2.8c-.2 1.6-1.6 2.7-3.2 2.6C10.6 19.4 4.6 13.4 4 6.7c-.1-1.6 1-3 2.6-3.2Z"/>'
  const pinIcon = '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>'
  const contacts = [
    ...splitContacts(email).map((value) => footerContact(mailIcon, tr('邮箱', 'Email'), value, `mailto:${value}`)),
    ...splitContacts(phone).map((value) => footerContact(phoneIcon, tr('电话', 'Phone'), value, `tel:${value.replace(/[^\d+]/g, '')}`)),
    ...(address ? [footerContact(pinIcon, tr('地址', 'Address'), address, '')] : [])
  ]
  const whatsapp = whatsappLink()
  const capabilityPages: Page[] = ['oem', 'factory-strength', 'factory-strength', 'contact']
  return `
    <footer class="site-footer">
      <div class="shell site-footer__inner">
        <div class="site-footer__about">
          ${logo('light')}
          <p>${t().footerBody}</p>
        </div>
        <nav class="site-footer__column" aria-label="${t().footerNavTitle}">
          <h3>${t().footerNavTitle}</h3>
          ${NAV_PAGES.map((page) => `<a href="${pathOf(page)}">${esc(pageLabel(page))}</a>`).join('')}
        </nav>
        <div class="site-footer__column">
          <h3>${t().footerCapabilityTitle}</h3>
          ${t().footerCapabilityLinks.map((item, index) => `<a href="${pathOf(capabilityPages[index])}">${item}</a>`).join('')}
        </div>
        <div class="site-footer__column site-footer__contact">
          <h3>${t().footerContactTitle}</h3>
          <ul class="footer-contacts">${contacts.join('')}</ul>
        </div>
        <div class="site-footer__qr">
          <h3>${tr('扫码咨询', 'Chat With Us')}</h3>
          <div class="qr-row">${renderQr('whatsapp')}${renderQr('wechat')}</div>
        </div>
      </div>
      <div class="shell site-footer__bottom">
        <span>© ${new Date().getFullYear()} ${t().footerRights}</span>
        <a href="/privacy">${t().nav.privacy}</a>
      </div>
    </footer>
    <div class="float-actions">
      ${whatsapp ? `<a class="float-actions__chat" href="${whatsapp}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.8-2.8-1.2-4.6-4.100-4.700-4.300-.1-.2-1.100-1.500-1.100-2.900s.7-2 1-2.300c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.200.1.3 0 .5l-.8 1c-.1.2-.3.3-.1.600.2.300.7 1.200 1.600 1.900 1.100 1 2 1.300 2.300 1.400.3.100.4.100.6-.1l.8-1c.2-.3.4-.2.7-.1l1.900.9c.3.1.500.200.5.3.1.2.1.700-.1 1.500Z"/></svg></a>` : ''}
      <button class="to-top" data-action="top" type="button" aria-label="${tr('回到顶部', 'Back to top')}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>
    </div>`
}

function pageHero(options: { eyebrow: string; title: string; body: string; image?: string; crumbs?: Array<[string, string]> }) {
  const crumbs: Array<[string, string]> = [[t().nav.home, '/'], ...(options.crumbs || [])]
  return `
    <section class="page-hero">
      ${options.image ? `<div class="page-hero__media" data-parallax>${img(options.image, '', 'fetchpriority="high"')}</div>` : ''}
      <div class="page-hero__veil" aria-hidden="true"></div>
      <div class="shell page-hero__stack">
        <nav class="crumbs" aria-label="${tr('面包屑', 'Breadcrumb')}">${crumbs.map(([label, href]) => `<a href="${esc(href)}">${esc(label)}</a>`).join('<i>/</i>')}</nav>
        <span class="eyebrow">${esc(options.eyebrow)}</span>
        <h1>${esc(options.title)}</h1>
        ${options.body ? `<p>${esc(options.body)}</p>` : ''}
      </div>
    </section>`
}

function ctaBanner(eyebrow: string, title: string, body: string, href = '/contact') {
  return `
    <section class="section section--navy section--compact">
      <div class="shell cta-banner">
        <div><span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2><p>${esc(body)}</p></div>
        <a class="button button--accent" href="${esc(href)}">${t().heroSecondary}${arrow}</a>
      </div>
    </section>`
}

function valueCards(items: ReadonlyArray<{ title: string; body: string }>) {
  return `<div class="card-grid">${items
    .map((item, index) => `<article class="value-card"><span class="value-card__index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span><h3>${esc(item.title)}</h3><p>${esc(item.body)}</p></article>`)
    .join('')}</div>`
}

const plainBlocks = (items: TextBlock[] = []) => items.map((item) => ({ title: textOf(item.title), body: textOf(item.body) })).filter((item) => item.title || item.body)
const plainPoints = (items: Point[] = []) => items.map((item) => ({ title: textOf(item.label), body: textOf(item.value) })).filter((item) => item.title || item.body)

type GalleryItem = Picture & { title: string; body: string }

/** Every picture from the CMS, each paired with the capability text in the same position. */
function factoryGallery(): { items: GalleryItem[]; extra: Array<{ title: string; body: string }> } {
  const factory = state.site?.factory
  const configured = (factory?.gallery || []).filter((item) => item.url)
  const points = plainPoints(factory?.capabilities)
  const captions = points.length ? points : t().galleryCaptions.map((item) => ({ ...item }))
  const pictures: Picture[] = configured.length
    ? configured
    : [
        { url: '/site-assets/factory-cleanroom.jpg', width: 1636, height: 919 },
        { url: '/site-assets/office-2.jpg', width: 1920, height: 1099 },
        { url: '/site-assets/office-1.jpg', width: 1920, height: 1090 }
      ]
  const items = pictures.map((picture, index) => ({
    ...picture,
    title: captions[index]?.title || picture.caption || '',
    body: captions[index]?.body || ''
  }))
  return { items, extra: points.slice(pictures.length) }
}

/** Splits pictures into rows of two or three; the widths inside a row follow each picture's own ratio. */
function naturalGallery(items: GalleryItem[]) {
  const rows: GalleryItem[][] = []
  let rest = items
  while (rest.length) {
    const size = rest.length === 3 || rest.length > 4 ? 3 : 2
    rows.push(rest.slice(0, size))
    rest = rest.slice(size)
  }
  return `<div class="natural-gallery">${rows
    .map(
      (row) => `<div class="natural-row ${row.length === 1 ? 'natural-row--single' : ''}">${row
        .map((item) => {
          const ratio = item.width && item.height ? item.width / item.height : 1.5
          const size = item.width && item.height ? `width="${item.width}" height="${item.height}"` : ''
          return `
            <figure class="natural-item" data-natural style="--ratio:${ratio.toFixed(4)}">
              <div class="natural-item__frame">${img(item.url, item.title || tr('工厂实景', 'Factory'), `loading="lazy" data-zoom ${size}`)}</div>
              ${item.title || item.body ? `<figcaption>${item.title ? `<h3>${esc(item.title)}</h3>` : ''}${item.body ? `<p>${esc(item.body)}</p>` : ''}</figcaption>` : ''}
            </figure>`
        })
        .join('')}</div>`
    )
    .join('')}</div>`
}

function downloadGrid(items: Download[]) {
  return `<div class="card-grid card-grid--two">${items
    .map((item) => {
      const extension = item.file.split(/[?#]/)[0].split('.').pop() || ''
      return `
        <a class="download-card" href="${esc(item.file)}" download>
          <span class="download-card__icon">${esc(/^\w{1,5}$/.test(extension) ? extension.toUpperCase() : 'FILE')}</span>
          <span class="download-card__text"><strong>${esc(textOf(item.title))}</strong><span>${esc(textOf(item.body))}</span></span>
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>
        </a>`
    })
    .join('')}</div>`
}

function certificateSection() {
  const bundled = (title: string) => (/9001/.test(title) ? '/site-assets/cert-iso9001.jpg' : /14001/.test(title) ? '/site-assets/cert-iso14001.jpg' : '')
  const certificates = (state.site?.certificates || []).map((item) => ({ ...item, image: item.image || bundled(`${item.title?.en} ${item.title?.cn}`) }))
  if (!certificates.length) return ''
  return `
    <section class="section section--tint">
      <div class="shell">
        ${sectionHead(t().certificateEyebrow, t().certificateTitle, t().certificateBody)}
        <div class="certificate-grid">${certificates
          .map(
            (item) => `
              <figure class="certificate-card">
                ${item.image ? `<div class="certificate-card__image">${img(item.image, textOf(item.title), 'loading="lazy" data-zoom')}</div>` : ''}
                <figcaption><h3>${esc(textOf(item.title))}</h3>${item.issuer ? `<p>${esc(item.issuer)}</p>` : ''}</figcaption>
              </figure>`
          )
          .join('')}</div>
      </div>
    </section>`
}

// ---------------------------------------------------------------- home

function heroSlides() {
  const site = state.site
  const fallback = { title: textOf(site?.hero?.title) || t().heroTitle, body: textOf(site?.hero?.body) || t().heroBody }
  const photos = [site?.images?.homeHero || '/site-assets/factory-cleanroom.jpg', '/site-assets/office-2.jpg', '/site-assets/office-1.jpg']
  const configured = (site?.heroSlides || []).map((item, index) => ({
    // A slide saved without a picture borrows the photo that used to sit in its position.
    image: item.image || photos[index % photos.length],
    title: textOf(item.title) || fallback.title,
    body: textOf(item.body) || fallback.body
  }))
  if (configured.length) return configured
  // Until slides are added in the CMS the configured banner leads, followed by the company's own photos.
  return [
    { image: photos[0], ...fallback },
    {
      image: '/site-assets/office-2.jpg',
      title: tr('严谨品控，始终如一', 'Consistent quality, batch after batch'),
      body: t().qualityCards[1].body as string
    },
    {
      image: '/site-assets/office-1.jpg',
      title: tr('一站式 OEM / ODM 服务', 'OEM / ODM, handled as one program'),
      body: t().factoryPoints[1].body as string
    }
  ]
}

function renderHero() {
  const slides = heroSlides()
  const stats = (state.site?.stats || []).filter((item) => item.value && textOf(item.label)).map((item) => ({ value: item.value, label: textOf(item.label) }))
  const metrics = stats.length ? stats : t().metrics
  return `
    <section class="hero" data-slider data-interval="6000" aria-roledescription="carousel" aria-label="${tr('首页横幅', 'Highlights')}">
      <div class="hero__viewport" aria-hidden="true"><div class="hero__track" data-slider-track>${slides
        .map((slide, index) => `<div class="hero__slide">${img(slide.image, '', index ? 'loading="eager" fetchpriority="low"' : 'fetchpriority="high"')}</div>`)
        .join('')}</div></div>
      <div class="hero__veil" aria-hidden="true"></div>
      <div class="shell hero__content">
        <div class="hero__copy">
          <span class="eyebrow">${t().heroEyebrow}</span>
          <div class="hero__panels">${slides
            .map((slide, index) => `<div class="hero__panel ${index ? '' : 'is-current'}" data-slider-panel><${index ? 'h2' : 'h1'} class="hero__title">${esc(slide.title)}</${index ? 'h2' : 'h1'}><p>${esc(slide.body)}</p></div>`)
            .join('')}</div>
          <div class="hero__actions">
            <a class="button button--accent" href="/product-center">${t().heroPrimary}${arrow}</a>
            <a class="button button--ghost" href="/contact">${t().heroSecondary}</a>
          </div>
        </div>
        ${slides.length > 1 ? `
          <div class="slider-controls hero__controls">
            <button type="button" data-slider-prev aria-label="${tr('上一张', 'Previous')}">${chevron('left')}</button>
            <div class="slider-dots">${slides.map((_, index) => `<button type="button" data-slider-dot aria-label="${index + 1}"></button>`).join('')}</div>
            <button type="button" data-slider-next aria-label="${tr('下一张', 'Next')}">${chevron('right')}</button>
          </div>` : ''}
      </div>
    </section>
    <section class="metrics" aria-label="${tr('企业数据', 'Key facts')}">
      <div class="shell metrics__inner">${metrics.slice(0, 4).map((item) => `<div><strong data-count-value="${esc(item.value)}">${esc(item.value)}</strong><span>${esc(item.label)}</span></div>`).join('')}</div>
    </section>`
}

function renderVideoSection() {
  const video = state.site?.home?.video
  const source = parseVideo(video?.url) || { kind: 'file' as const, src: LOCAL_VIDEO }
  const title = textOf(video?.title) || tr('走进乔天制造现场', 'Inside JoeSky Manufacturing')
  const poster = video?.poster || (source.kind === 'embed' && source.thumbnail) || '/site-assets/video-poster.jpg'
  return `
    <section class="section section--navy" id="video">
      <div class="shell video-layout">
        <div class="video-frame" data-video>
          ${img(poster, title, 'loading="lazy" data-fallback="/site-assets/video-poster.jpg"')}
          <button class="video-frame__play" data-action="play-video" type="button" aria-label="${tr('播放视频', 'Play video')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button>
        </div>
        <div class="video-copy">
          <span class="eyebrow">${tr('企业视频', 'Company Video')}</span>
          <h2>${esc(title)}</h2>
          <p>${esc(textOf(video?.body))}</p>
          ${source.kind === 'embed' ? `
            <p class="video-copy__help">${tr('视频无法加载？', 'Video not loading?')}
              <button class="link-button" data-action="play-local-video" type="button">${tr('播放本站视频', 'Play the version hosted here')}</button>
              <a class="link-button" href="${esc(source.watchUrl)}" target="_blank" rel="noopener">${tr('打开原视频', 'Open the original')}</a>
            </p>` : ''}
        </div>
      </div>
    </section>`
}

function renderCases(cases: CaseItem[]) {
  if (!cases.length) return ''
  const many = cases.length > 1
  return `
    <section class="section">
      <div class="shell">
        ${sectionHead(tr('案例展示', 'Case Studies'), tr('为不同市场交付可复制的方案', 'Repeatable programs for different markets'), tr('从品牌定制到零售包装，覆盖海外采购常见场景。', 'From private label to retail packaging, built around common overseas sourcing needs.'))}
        <div class="case-slider" data-slider data-interval="7000" aria-roledescription="carousel" aria-label="${tr('案例展示', 'Case studies')}">
          ${many ? `<div class="case-tabs">${cases.map((item) => `<button type="button" data-slider-dot>${esc(textOf(item.title))}</button>`).join('')}</div>` : ''}
          <div class="case-viewport"><div class="case-track" data-slider-track>${cases
            .map(
              (item) => `
                <article class="case-slide">
                  <div class="case-slide__image">${item.image ? img(item.image, textOf(item.title), 'loading="lazy" data-zoom') : `<span class="image-placeholder">${img('/site-assets/logo-joesky.svg', '')}</span>`}</div>
                  <div class="case-slide__body"><h3>${esc(textOf(item.title))}</h3>${paragraphs(textOf(item.body))}<a class="text-link" href="/contact">${t().heroSecondary}${arrow}</a></div>
                </article>`
            )
            .join('')}</div></div>
          ${many ? `
            <div class="slider-controls slider-controls--dark">
              <button type="button" data-slider-prev aria-label="${tr('上一个案例', 'Previous case')}">${chevron('left')}</button>
              <button type="button" data-slider-next aria-label="${tr('下一个案例', 'Next case')}">${chevron('right')}</button>
            </div>` : ''}
        </div>
      </div>
    </section>`
}

function renderTestimonials(items: Testimonial[]) {
  if (!items.length) return ''
  return `
    <section class="section section--tint">
      <div class="shell">
        ${sectionHead(tr('客户评价', 'Customer Voice'), tr('长期合作来自稳定的每一个细节', 'Long-term partnerships are built on consistent details'))}
        <div class="card-grid card-grid--two">${items
          .map((item) => {
            const rating = Math.min(5, Math.max(1, item.rating || 5))
            const author = textOf(item.author)
            return `
              <blockquote class="testimonial-card">
                <div class="testimonial-card__rating" role="img" aria-label="${rating} / 5">${'★'.repeat(rating)}</div>
                <p>${esc(textOf(item.quote))}</p>
                <footer>${item.avatar ? img(item.avatar, '') : `<span class="avatar" aria-hidden="true">${esc(author.slice(0, 1))}</span>`}<span><strong>${esc(author)}</strong><small>${esc([item.company, item.location].filter(Boolean).join(' · '))}</small></span></footer>
              </blockquote>`
          })
          .join('')}</div>
      </div>
    </section>`
}

function renderHome() {
  const site = state.site
  const home = site?.home
  const products = getProducts().slice(0, 6)
  const gallery = factoryGallery()
  const advantages = plainBlocks(home?.advantages)
  const customization = plainBlocks(home?.customization)
  const downloads = (home?.downloads || []).filter((item) => item.file)
  const faq = (home?.faq || []).filter((item) => textOf(item.question))
  const teamImage = site?.images?.homeTeam || '/site-assets/team-1.jpg'
  const photos: GalleryItem[] = [{ url: teamImage, title: tr('乔天团队', 'The JoeSky team'), body: '' }]
  if (site?.images?.homeCustomer) photos.push({ url: site.images.homeCustomer, title: tr('海外客户合作现场', 'Overseas customer collaboration'), body: '' })
  else photos.push({ url: '/site-assets/team-3.jpg', width: 1600, height: 1199, title: tr('项目协作会议', 'Project review meeting'), body: '' })

  return `
    ${renderHero()}
    ${products.length ? `
      <section class="section" id="products">
        <div class="shell">
          ${sectionHead(t().featureEyebrow, t().featureTitle, t().featureBody)}
          <div class="card-grid ${products.length === 4 ? 'card-grid--four' : ''}">${products.map(renderProductCard).join('')}</div>
          <div class="section-more"><a class="button button--outline" href="/product-center">${tr('查看全部产品', 'View all products')}${arrow}</a></div>
        </div>
      </section>` : ''}
    ${renderVideoSection()}
    <section class="section">
      <div class="shell">
        ${sectionHead(t().factoryEyebrow, t().factoryTitle, t().factoryBody)}
        ${naturalGallery(gallery.items)}
        ${valueCards(advantages.length ? advantages : t().factoryPoints)}
        <div class="section-more"><a class="button button--outline" href="/factory-strength">${t().nav.factoryStrength}${arrow}</a></div>
      </div>
    </section>
    ${certificateSection()}
    ${customization.length ? `
      <section class="section" id="customization">
        <div class="shell">
          ${sectionHead(tr('定制服务', 'Custom Programs'), tr('从材质到包装，一站式支持品牌定制', 'Materials, branding, and packaging in one workflow'), tr('明确的定制边界帮助您更快确认需求、报价和打样。', 'A clear customization scope helps your team move faster from brief to quotation and sample.'))}
          ${valueCards(customization)}
        </div>
      </section>` : ''}
    ${renderCases(home?.cases || [])}
    <section class="section section--tint">
      <div class="shell">
        ${sectionHead(tr('真实场景', 'Real Operations'), tr('团队与客户合作现场', 'Our team and customer collaboration'), tr('用真实生产与合作场景，展示我们对品质和交付的承诺。', 'Real collaboration moments that make our quality and delivery promise tangible.'))}
        ${naturalGallery(photos)}
      </div>
    </section>
    ${downloads.length ? `
      <section class="section" id="downloads">
        <div class="shell">
          ${sectionHead(tr('资料下载', 'Downloads'), tr('把关键资料带回团队评估', 'Bring the right materials back to your sourcing team'))}
          ${downloadGrid(downloads)}
        </div>
      </section>` : ''}
    ${renderTestimonials((home?.testimonials || []).filter((item) => textOf(item.quote)))}
    ${faq.length ? `
      <section class="section">
        <div class="shell">
          ${sectionHead('FAQ', tr('下单前，先了解这些关键问题', 'Answers to common sourcing questions'))}
          <div class="faq-list">${faq.map((item) => `<details class="faq-item"><summary>${esc(textOf(item.question))}</summary><p>${esc(textOf(item.answer))}</p></details>`).join('')}</div>
        </div>
      </section>` : ''}
    ${renderInquirySection()}`
}

// ---------------------------------------------------------------- inquiry

function contactRows() {
  const { email, phone, address } = contactInfo()
  const links = (values: string[], href: (value: string) => string) => values.map((value) => `<a href="${esc(href(value))}">${esc(value)}</a>`).join('')
  const whatsapp = state.site?.social?.whatsappNumber || ''
  const rows: Array<[string, string]> = [
    ['Email', links(splitContacts(email), (value) => `mailto:${value}`)],
    [tr('电话', 'Phone'), links(splitContacts(phone), (value) => `tel:${value.replace(/[^\d+]/g, '')}`)],
    ['WhatsApp', whatsapp ? links([whatsapp], () => whatsappLink() || '#') : ''],
    [tr('地址', 'Address'), esc(address)]
  ]
  return `<dl class="contact-rows">${rows
    .filter(([, html]) => html)
    .map(([label, html]) => `<div><dt>${label}</dt><dd>${html}</dd></div>`)
    .join('')}</dl>`
}

function renderInquirySection(product?: Product) {
  return `
    <section class="section section--navy" id="inquiry">
      <div class="shell inquiry-layout">
        <div class="inquiry-copy">
          <span class="eyebrow">${t().procurementEyebrow}</span>
          <h2>${t().procurementTitle}</h2>
          <p>${t().procurementBody}</p>
          ${contactRows()}
        </div>
        <div class="inquiry-card">${renderInquiryForm(product)}</div>
      </div>
    </section>`
}

function renderInquiryForm(product?: Product) {
  const message = product ? tr(`咨询产品：${textOf(product.name)}\n`, `Product of interest: ${textOf(product.name)}\n`) : ''
  return `
    <form class="lead-form" data-lead-form>
      <div class="form-grid">
        <label><span>${t().fullName} *</span><input name="name" autocomplete="name" maxlength="100" placeholder="${t().formPlaceholderName}" required /></label>
        <label><span>${t().companyName}</span><input name="company" autocomplete="organization" maxlength="160" placeholder="${t().formPlaceholderCompany}" /></label>
        <label><span>${t().workEmail} *</span><input name="email" type="email" autocomplete="email" maxlength="160" placeholder="${t().formPlaceholderEmail}" required /></label>
        <label><span>${t().phone}</span><input name="phone" type="tel" autocomplete="tel" maxlength="60" placeholder="${t().formPlaceholderPhone}" /></label>
        <label class="form-grid__full"><span>${t().projectDetails} *</span><textarea name="message" rows="5" maxlength="4000" placeholder="${t().formPlaceholderMessage}" required>${esc(message)}</textarea></label>
        <label class="form-trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off" /></label>
      </div>
      <button class="button button--accent button--block" type="submit">${t().formSubmit}</button>
      <p class="form-feedback" role="status" aria-live="polite"></p>
      <p class="form-note">${tr('提交即表示您同意我们按照', 'By submitting you agree to our ')}<a href="/privacy">${t().nav.privacy}</a>${tr('处理您的信息。', '.')}</p>
    </form>`
}

async function submitInquiry(form: HTMLFormElement) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')
  const feedback = form.querySelector<HTMLElement>('.form-feedback')
  if (!button || !feedback || button.disabled) return
  button.disabled = true
  button.textContent = tr('正在提交…', 'Sending…')
  feedback.textContent = ''
  try {
    await submitInquiryToCms(Object.fromEntries(new FormData(form).entries()) as unknown as InquiryPayload)
    form.reset()
    feedback.textContent = t().formSuccess
    feedback.className = 'form-feedback is-success'
  } catch (error) {
    console.error(error)
    feedback.textContent = t().formError
    feedback.className = 'form-feedback is-error'
  } finally {
    button.disabled = false
    button.textContent = t().formSubmit
  }
}

// ---------------------------------------------------------------- product pages

function renderCatalogResults() {
  const categories = getCategories()
  const keyword = state.search.trim().toLowerCase()
  const ids = state.selectedCategoryId ? descendantIds(categories, state.selectedCategoryId) : null
  const slugs = new Set(categories.filter((item) => ids?.has(item.id)).map((item) => item.slug))
  const products = getProducts().filter((product) => {
    if (ids && !ids.has(product.categoryId || '') && !(product.categorySlug && slugs.has(product.categorySlug))) return false
    if (!keyword) return true
    return [product.name.cn, product.name.en, product.summary.cn, product.summary.en, ...(product.tags || [])].join(' ').toLowerCase().includes(keyword)
  })
  return `
    <p class="catalog-count"><strong>${products.length}</strong> ${tr('款产品', products.length === 1 ? 'product' : 'products')}</p>
    ${products.length
      ? `<div class="card-grid">${products.map(renderProductCard).join('')}</div>`
      : `<div class="empty-state"><h3>${tr('该分类的新品正在准备中', 'New products are on the way')}</h3><p>${tr('告诉我们您需要的产品，我们会尽快回复可行方案。', 'Tell us what you need and we will reply with a workable option.')}</p><a class="button button--accent" href="/contact">${t().heroSecondary}</a></div>`}`
}

function renderProductCenter() {
  const categories = getCategories()
  const ids = new Set(categories.map((item) => item.id))
  const button = (id: string, label: string, child = false) =>
    `<button type="button" class="category ${child ? 'category--child' : ''} ${state.selectedCategoryId === id ? 'is-active' : ''}" data-category-id="${esc(id)}" aria-pressed="${state.selectedCategoryId === id}">${esc(label)}</button>`
  const tree = (parent: ProductCategory, child = false): string =>
    button(parent.id, textOf(parent.name), child) + categories.filter((item) => item.parentId === parent.id).map((item) => tree(item, true)).join('')
  const roots = categories.filter((item) => !item.parentId || !ids.has(item.parentId))
  return `
    ${pageHero({ eyebrow: t().productCenterEyebrow, title: t().productCenterTitle, body: t().productCenterBody, image: state.site?.images?.productHero })}
    <section class="section">
      <div class="shell catalog-layout">
        <aside class="catalog-sidebar">
          <div class="sidebar-card">
            <label class="catalog-search"><span class="visually-hidden">${tr('搜索产品', 'Search products')}</span><input type="search" data-catalog-search placeholder="${tr('搜索产品', 'Search products')}" value="${esc(state.search)}" /></label>
            <h2>${t().categoryTitle}</h2>
            <div class="category-list">${button('', t().filterAll)}${roots.map((item) => tree(item)).join('')}</div>
          </div>
          <div class="sidebar-card sidebar-card--navy">
            <h2>${t().supportTitle}</h2>
            <ul>${t().supportItems.map((item) => `<li>${item}</li>`).join('')}</ul>
            <a class="button button--accent button--small" href="/contact">${t().contactOem}</a>
          </div>
        </aside>
        <div data-catalog-results>${renderCatalogResults()}</div>
      </div>
    </section>
    ${ctaBanner('OEM / ODM', t().customTitle, t().customBody)}`
}

function renderProduct(product: Product) {
  const images = [...new Set([product.image, ...(product.gallery || [])].filter((src): src is string => Boolean(src)))]
  const specs = plainPoints(product.specifications)
  const points = plainPoints(product.sellingPoints)
  const all = getProducts().filter((item) => item.id !== product.id)
  const related = [...all.filter((item) => item.categoryId === product.categoryId), ...all.filter((item) => item.categoryId !== product.categoryId)].slice(0, 3)
  return `
    <section class="section product-section">
      <div class="shell">
        <nav class="crumbs crumbs--dark" aria-label="${tr('面包屑', 'Breadcrumb')}"><a href="/">${t().nav.home}</a><i>/</i><a href="/product-center">${t().nav.productCenter}</a><i>/</i><span>${esc(textOf(product.name))}</span></nav>
        <div class="product-detail">
          <div class="product-detail__gallery">
            <div class="product-detail__main">${productPicture(product, 'data-zoom data-main-image fetchpriority="high"')}</div>
            ${images.length > 1 ? `<div class="product-detail__thumbs">${images.map((src, index) => `<button type="button" data-thumb="${esc(src)}" class="${index ? '' : 'is-active'}" aria-label="${tr('图片', 'Image')} ${index + 1}">${img(src, '')}</button>`).join('')}</div>` : ''}
          </div>
          <div class="product-detail__info">
            <span class="tag">${esc(productCategoryName(product))}</span>
            <h1>${esc(textOf(product.name))}</h1>
            ${paragraphs(textOf(product.summary))}
            <div class="pills">${(product.tags || []).map((tag) => `<span>${esc(tag)}</span>`).join('')}</div>
            ${points.length ? `<ul class="selling-points">${points.map((item) => `<li><strong>${esc(item.title)}</strong>${item.body ? `<span>${esc(item.body)}</span>` : ''}</li>`).join('')}</ul>` : ''}
            <div class="product-detail__actions"><a class="button button--accent" href="#inquiry">${t().requestPrice}${arrow}</a><a class="button button--outline" href="/oem">${t().nav.oem}</a></div>
          </div>
        </div>
        ${specs.length ? `<div class="spec-block"><h2>${tr('产品规格', 'Specifications')}</h2><table class="spec-table"><tbody>${specs.map((item) => `<tr><th scope="row">${esc(item.title)}</th><td>${esc(item.body)}</td></tr>`).join('')}</tbody></table></div>` : ''}
      </div>
    </section>
    ${related.length ? `<section class="section section--tint"><div class="shell">${sectionHead(tr('相关推荐', 'Related'), tr('您可能还需要', 'You may also need'))}<div class="card-grid">${related.map(renderProductCard).join('')}</div></div></section>` : ''}
    ${renderInquirySection(product)}`
}

// ---------------------------------------------------------------- other pages

function renderFactoryStrength() {
  const factory = state.site?.factory
  const section = state.site?.sections?.factory
  const stats = (factory?.stats || []).filter((item) => item.value).map((item) => ({ value: item.value, label: textOf(item.label) }))
  const shownStats = stats.length ? stats : t().factoryStats
  const gallery = factoryGallery()
  const quality = plainPoints(factory?.qualityPoints)
  const steps = quality.length ? quality : t().qualityCards
  const title = textOf(section?.heroTitle) || t().factoryHeroTitle
  return `
    ${pageHero({ eyebrow: t().factoryHeroEyebrow, title, body: textOf(section?.heroBody) || t().factoryHeroBody, image: state.site?.images?.factoryHero || '/site-assets/factory-cleanroom.jpg' })}
    <section class="section section--compact"><div class="shell stat-grid">${shownStats.map((item) => `<article class="stat-card"><strong data-count-value="${esc(item.value)}">${esc(item.value)}</strong><span>${esc(item.label)}</span></article>`).join('')}</div></section>
    <section class="section section--tight-top">
      <div class="shell">
        ${sectionHead(t().factoryEyebrow, t().factoryTitle, t().factoryBody)}
        ${naturalGallery(gallery.items)}
        ${gallery.extra.length ? valueCards(gallery.extra) : ''}
      </div>
    </section>
    <section class="section">
      <div class="shell">
        ${sectionHead(tr('质量控制', 'Quality Control'), t().qualityTitle)}
        <ol class="quality-flow">${steps.map((item, index) => `<li class="step-card"><span class="step-card__no">${String(index + 1).padStart(2, '0')}</span><h3>${esc(item.title)}</h3><p>${esc(item.body)}</p></li>`).join('')}</ol>
      </div>
    </section>
    ${certificateSection()}
    ${ctaBanner(t().factoryHeroEyebrow, t().factoryCtaTitle, t().factoryCtaBody)}`
}

function renderAbout() {
  const site = state.site
  const section = site?.sections?.about
  const timeline = (site?.about?.timeline || [])
    .map((item) => ({ year: item.year, title: textOf(item.title), body: textOf(item.body) }))
    .filter((item) => item.year || item.title)
  const milestones = timeline.length ? timeline : t().timeline
  const values = plainBlocks(site?.about?.values)
  const intro = textOf(section?.intro)
  const team = (site?.about?.teamImages || []).filter((item) => item.url)
  const pictures: GalleryItem[] = (team.length ? team : [{ url: '/site-assets/team-2.jpg', width: 1600, height: 1200 }, { url: '/site-assets/team-3.jpg', width: 1600, height: 1199 }]).map((item) => ({
    ...item,
    title: ('caption' in item && item.caption) || '',
    body: ''
  }))
  return `
    ${pageHero({ eyebrow: t().aboutEyebrow, title: textOf(section?.heroTitle) || t().aboutTitle, body: textOf(section?.heroBody) || t().aboutBody, image: site?.images?.aboutHero || '/site-assets/team-1.jpg' })}
    ${intro ? `
      <section class="section">
        <div class="shell split">
          <div class="split__media">${img('/site-assets/office-3.jpg', tr('乔天前台', 'JoeSky reception'), 'loading="lazy" data-zoom')}</div>
          <div class="split__content"><span class="eyebrow">${t().nav.about}</span><h2>${tr('值得信赖的长期制造伙伴', 'A manufacturing partner built for the long term')}</h2>${paragraphs(intro)}<a class="button button--outline" href="/contact">${t().nav.contact}${arrow}</a></div>
        </div>
      </section>` : ''}
    <section class="section section--tint section--milestones">
      <div class="shell">
        ${sectionHead(tr('发展历程', 'Our Journey'), t().timelineTitle, t().valueBody)}
        <ol class="timeline">${milestones.map((item) => `<li class="timeline-item"><span class="timeline-item__node" aria-hidden="true"></span><div class="timeline-item__card"><span class="timeline-item__year">${esc(item.year)}</span><h3>${esc(item.title)}</h3><p>${esc(item.body)}</p></div></li>`).join('')}</ol>
      </div>
    </section>
    <section class="section">
      <div class="shell">
        ${sectionHead(t().valueEyebrow, t().valueTitle)}
        ${valueCards(values.length ? values : t().valueCards)}
      </div>
    </section>
    <section class="section section--tint"><div class="shell">${sectionHead(tr('团队风采', 'Our People'), tr('一支务实、协作的团队', 'A practical, collaborative team'))}${naturalGallery(pictures)}</div></section>
    ${ctaBanner(brand(), t().factoryCtaTitle, t().factoryCtaBody)}`
}

function renderContact() {
  const section = state.site?.sections?.contact
  const hints = plainPoints(state.site?.formHints)
  return `
    ${pageHero({ eyebrow: t().contactEyebrow, title: textOf(section?.heroTitle) || t().contactTitle, body: textOf(section?.heroBody) || t().contactBody, image: state.site?.images?.contactHero })}
    <section class="section">
      <div class="shell contact-layout">
        <div class="contact-card">
          <span class="eyebrow">${t().responseTitle}</span>
          <h2>${t().directChannels}</h2>
          <p>${t().responseBody}</p>
          ${contactRows()}
          <div class="qr-row qr-row--light">${renderQr('whatsapp')}${renderQr('wechat')}</div>
          ${hints.length ? `<h3>${tr('询盘建议包含', 'Helpful to include')}</h3><ul class="hint-list">${hints.map((item) => `<li><strong>${esc(item.title)}</strong><span>${esc(item.body)}</span></li>`).join('')}</ul>` : ''}
        </div>
        <div class="inquiry-card"><h2>${t().procurementTitle}</h2>${renderInquiryForm()}</div>
      </div>
      <div class="shell contact-map">${img(state.site?.images?.contactMap || '/site-assets/office-3.jpg', t().hubTitle, 'loading="lazy" data-zoom')}</div>
    </section>`
}

function renderPrivacy() {
  const section = state.site?.sections?.privacy
  return `
    ${pageHero({ eyebrow: t().privacyEyebrow, title: textOf(section?.heroTitle) || t().privacyTitle, body: t().privacyBody, image: state.site?.images?.privacyHero })}
    <section class="section">
      <div class="shell legal">
        ${textOf(section?.heroBody) ? `<div class="legal__intro">${paragraphs(textOf(section?.heroBody))}</div>` : ''}
        ${t().privacySections.map((item) => `<article class="legal-card"><h2>${item.title}</h2><p>${item.body}</p></article>`).join('')}
      </div>
    </section>`
}

function renderOem() {
  const page = state.site?.oemPage
  const capabilities = plainBlocks(page?.capabilities?.length ? page.capabilities : state.site?.home?.customization)
  const title = textOf(page?.heroTitle) || tr('OEM / ODM 定制服务', 'OEM / ODM Programs')
  const body = textOf(page?.heroBody) || tr('从产品定义、打样到包装与交付，为品牌项目提供稳定支持。', 'From product definition and sampling to packaging and delivery, we support repeatable brand programs.')
  const steps = [
    [tr('需求沟通', 'Brief'), tr('确认产品、数量、目标市场与预算。', 'Confirm product, volume, market, and budget.')],
    [tr('方案报价', 'Proposal'), tr('给出材质、工艺与包装方案及报价。', 'Propose materials, finishes, packaging, and pricing.')],
    [tr('打样确认', 'Sampling'), tr('制作样品并根据反馈调整。', 'Produce samples and refine from your feedback.')],
    [tr('批量生产', 'Production'), tr('按确认样品排产，全程检验。', 'Produce to the approved sample with inspection throughout.')],
    [tr('出货交付', 'Delivery'), tr('终检、包装并协调发运。', 'Final inspection, packing, and shipment.')]
  ]
  return `
    ${pageHero({ eyebrow: 'OEM / ODM', title, body, image: page?.heroImage || '/site-assets/office-1.jpg' })}
    <section class="section"><div class="shell">${sectionHead(tr('定制能力', 'Capabilities'), tr('可定制的每个环节', 'What we can customize'), textOf(page?.intro))}${valueCards(capabilities)}</div></section>
    <section class="section section--tint"><div class="shell">${sectionHead(tr('合作流程', 'How It Works'), tr('从需求到交付的五个步骤', 'Five steps from brief to delivery'))}<ol class="quality-flow quality-flow--five">${steps.map(([name, text], index) => `<li class="step-card"><span class="step-card__no">${String(index + 1).padStart(2, '0')}</span><h3>${name}</h3><p>${text}</p></li>`).join('')}</ol></div></section>
    ${ctaBanner('OEM / ODM', tr('告诉我们您的定制需求', 'Tell us about your customization brief'), tr('我们将根据产品、数量、市场与包装要求给出可执行方案。', 'We will respond with a practical direction based on product, volume, market, and packaging requirements.'))}`
}

function renderDownloads() {
  const page = state.site?.downloadPage
  const own = (page?.downloads || []).filter((item) => item.file)
  const downloads = own.length ? own : (state.site?.home?.downloads || []).filter((item) => item.file)
  return `
    ${pageHero({
      eyebrow: tr('资料下载', 'Downloads'),
      title: textOf(page?.heroTitle) || tr('资料下载中心', 'Download Center'),
      body: textOf(page?.heroBody) || tr('集中获取产品目录、定制能力与技术资料。', 'Product catalogs, customization capabilities, and technical materials in one place.'),
      image: page?.heroImage || '/site-assets/factory-meeting.jpg'
    })}
    <section class="section"><div class="shell">
      ${textOf(page?.intro) ? paragraphs(textOf(page?.intro)) : ''}
      ${downloads.length ? downloadGrid(downloads) : `<div class="empty-state"><h3>${tr('资料整理中', 'Materials are being prepared')}</h3><p>${tr('需要产品目录或技术资料？请联系我们，我们会直接发送给您。', 'Need a catalog or technical sheet? Contact us and we will send it directly.')}</p><a class="button button--accent" href="/contact">${t().nav.contact}</a></div>`}
    </div></section>
    ${ctaBanner(tr('资料下载', 'Downloads'), t().customTitle, t().customBody)}`
}

function renderNotFound() {
  return `<section class="section not-found"><div class="shell"><strong>404</strong><h1>${tr('页面不存在', 'Page not found')}</h1><p>${tr('链接可能已更新，请从以下入口继续浏览。', 'The link may have changed. Continue from here.')}</p><div class="hero__actions"><a class="button button--accent" href="/">${t().nav.home}</a><a class="button button--outline" href="/product-center">${t().nav.productCenter}</a></div></div></section>`
}

// ---------------------------------------------------------------- rendering & routing

function updateMeta(route: Route, product?: Product) {
  const seo = state.site?.seo
  const siteTitle = seo?.title || 'JoeSky'
  const name = product ? textOf(product.name) : route.page === 'not-found' ? '404' : route.page === 'product' ? '' : pageLabel(route.page)
  document.title = route.page === 'home' || !name ? siteTitle : `${name} | ${brand()}`
  const description = product ? textOf(product.summary) : seo?.description || t().footerBody
  document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  document.documentElement.lang = state.locale === 'cn' ? 'zh-CN' : 'en'
}

function render() {
  pageScope.abort()
  pageScope = new AbortController()
  let route = readRoute()
  const product = route.page === 'product' ? getProducts().find((item) => item.slug === route.slug || item.id === route.slug) : undefined
  if (route.page === 'product' && !product) route = { page: 'not-found' }

  const views: Record<Exclude<Route['page'], 'product'>, () => string> = {
    home: renderHome,
    'product-center': renderProductCenter,
    'factory-strength': renderFactoryStrength,
    oem: renderOem,
    downloads: renderDownloads,
    about: renderAbout,
    contact: renderContact,
    privacy: renderPrivacy,
    'not-found': renderNotFound
  }
  const body = product ? renderProduct(product) : views[route.page as Exclude<Route['page'], 'product'>]()
  app.innerHTML = `<div class="site-page" data-page="${route.page}">${renderHeader(route.page)}<main id="main" tabindex="-1">${body}</main>${renderFooter()}</div>`
  updateMeta(route, product)
  bindMotion(pageScope.signal)
}

function navigate(href: string) {
  const url = new URL(href, location.origin)
  if (url.pathname !== location.pathname) history.pushState(null, '', url.pathname + url.search)
  render()
  window.scrollTo({ top: 0, behavior: 'instant' })
}

function setMenu(open: boolean) {
  document.querySelector('.site-header')?.classList.toggle('is-open', open)
  document.querySelector('[data-action="menu"]')?.setAttribute('aria-expanded', String(open))
  document.body.classList.toggle('is-locked', open)
}

function openLightbox(image: HTMLImageElement) {
  const dialog = document.createElement('dialog')
  dialog.className = 'lightbox'
  dialog.innerHTML = `<button type="button" aria-label="${tr('关闭', 'Close')}">&times;</button>${img(image.currentSrc || image.src, image.alt, '')}`
  dialog.addEventListener('click', (event) => {
    if (!(event.target instanceof HTMLImageElement)) dialog.close()
  })
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  document.body.append(dialog)
  dialog.showModal()
}

function playVideo(local: boolean) {
  const frame = document.querySelector<HTMLElement>('[data-video]')
  if (!frame) return
  const video = state.site?.home?.video
  const source = local ? null : parseVideo(video?.url)
  frame.innerHTML =
    source?.kind === 'embed'
      ? `<iframe src="${esc(source.src)}" title="${esc(textOf(video?.title) || 'Video')}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`
      : `<video src="${esc(source?.kind === 'file' ? source.src : LOCAL_VIDEO)}" controls autoplay playsinline></video>`
}

/** Delegated once on the root, so re-rendering a page never stacks listeners. */
function bindGlobalEvents() {
  app.addEventListener('click', (event) => {
    const target = event.target as HTMLElement
    const link = target.closest<HTMLAnchorElement>('a[href]')
    if (link) {
      const href = link.getAttribute('href') || ''
      if (href.startsWith('#')) {
        event.preventDefault()
        const section = document.getElementById(href.slice(1))
        section?.scrollIntoView({ behavior: 'smooth' })
        section?.focus({ preventScroll: true })
        return
      }
      const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
      if (!modified && href.startsWith('/') && !link.hasAttribute('download') && !link.target) {
        event.preventDefault()
        setMenu(false)
        navigate(href)
      }
      return
    }

    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action
    if (action === 'language') {
      state.locale = state.locale === 'cn' ? 'en' : 'cn'
      try {
        localStorage.setItem('locale', state.locale)
      } catch {
        // The choice still applies to this visit.
      }
      const scroll = window.scrollY
      setMenu(false)
      render()
      window.scrollTo({ top: scroll, behavior: 'instant' })
    } else if (action === 'menu') {
      setMenu(!document.querySelector('.site-header')?.classList.contains('is-open'))
    } else if (action === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else if (action === 'play-video' || action === 'play-local-video') {
      playVideo(action === 'play-local-video')
    }
    if (action) return

    const category = target.closest<HTMLElement>('[data-category-id]')
    if (category) {
      state.selectedCategoryId = category.dataset.categoryId || ''
      document.querySelectorAll<HTMLElement>('[data-category-id]').forEach((item) => {
        const active = item === category
        item.classList.toggle('is-active', active)
        item.setAttribute('aria-pressed', String(active))
      })
      updateCatalog()
      return
    }
    const thumb = target.closest<HTMLElement>('[data-thumb]')
    const main = document.querySelector<HTMLImageElement>('[data-main-image]')
    if (thumb && main) {
      main.src = thumb.dataset.thumb || ''
      document.querySelectorAll('[data-thumb]').forEach((item) => item.classList.toggle('is-active', item === thumb))
      return
    }
    if (target instanceof HTMLImageElement && target.matches('[data-zoom]')) openLightbox(target)
  })

  app.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement
    if (!input.matches('[data-catalog-search]')) return
    state.search = input.value
    updateCatalog()
  })
  app.addEventListener('submit', (event) => {
    const form = event.target as HTMLFormElement
    if (!form.matches('[data-lead-form]')) return
    event.preventDefault()
    void submitInquiry(form)
  })
  app.addEventListener('error', (event) => {
    const image = event.target
    if (!(image instanceof HTMLImageElement) || !image.dataset.fallback) return
    image.src = image.dataset.fallback
    delete image.dataset.fallback
  }, true)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMenu(false)
  })
  window.addEventListener('popstate', () => {
    setMenu(false)
    upgradeLegacyHash()
    render()
  })
}

function updateCatalog() {
  const results = document.querySelector<HTMLElement>('[data-catalog-results]')
  if (results) results.innerHTML = renderCatalogResults()
}

async function bootstrap() {
  upgradeLegacyHash()
  bindGlobalEvents()
  try {
    state.site = await loadSiteFromCms()
  } catch (error) {
    // The site stays usable with its bundled content while the CMS is unreachable.
    console.error(error)
  }
  render()
}

void bootstrap()
