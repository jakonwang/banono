export type LocalizedText = { cn?: string; en?: string }
export type TextBlock = { title: LocalizedText; body: LocalizedText }
export type Point = { label: LocalizedText; value: LocalizedText }
export type Stat = { value: string; label: LocalizedText }
export type Picture = { url: string; width?: number; height?: number; caption?: string }
export type Download = TextBlock & { file: string }
export type CaseItem = TextBlock & { image: string }
export type Testimonial = {
  quote: LocalizedText
  author: LocalizedText
  company: string
  avatar?: string
  location?: string
  rating?: number
}

export type Product = {
  id: string
  slug?: string
  name: LocalizedText
  summary: LocalizedText
  gallery?: string[]
  specifications?: Point[]
  sellingPoints?: Point[]
  tags?: string[]
  image?: string
  categorySlug?: string
  categoryId?: string
}

export type ProductCategory = {
  id: string
  parentId?: string
  slug?: string
  name?: LocalizedText
  description?: LocalizedText
  sort?: number
  status?: string
}

export type SiteData = {
  brand?: LocalizedText
  brandIdentity?: { mark?: string; tagline?: string }
  logo?: { dark?: string; light?: string }
  seo?: { title?: string; description?: string }
  social?: { whatsappNumber?: string; whatsappQr?: string; wechatId?: string; wechatQr?: string }
  heroSlides?: Array<{ image: string } & TextBlock>
  hero?: { title?: LocalizedText; body?: LocalizedText }
  products?: Product[]
  stats?: Stat[]
  contact?: { phone?: string; email?: string; address?: LocalizedText }
  formHints?: Point[]
  images?: Record<string, string>
  factory?: { gallery?: Picture[]; capabilities?: Point[]; qualityPoints?: Point[]; stats?: Stat[] }
  about?: { teamImages?: Picture[]; timeline?: Array<{ year: string } & TextBlock>; values?: TextBlock[] }
  home?: {
    advantages?: TextBlock[]
    downloads?: Download[]
    cases?: CaseItem[]
    testimonials?: Testimonial[]
    video?: { title: LocalizedText; body: LocalizedText; url: string; poster: string }
    customization?: TextBlock[]
    faq?: Array<{ question: LocalizedText; answer: LocalizedText }>
  }
  oemPage?: { heroTitle?: LocalizedText; heroBody?: LocalizedText; intro?: LocalizedText; heroImage?: string; capabilities?: TextBlock[] }
  downloadPage?: { heroTitle?: LocalizedText; heroBody?: LocalizedText; intro?: LocalizedText; heroImage?: string; downloads?: Download[] }
  sections?: Partial<
    Record<'factory' | 'about' | 'contact' | 'privacy', { heroTitle?: LocalizedText; heroBody?: LocalizedText; intro?: LocalizedText }>
  >
  categories?: ProductCategory[]
  certificates?: Array<{ id: string; title?: LocalizedText; issuer?: string; image?: string; sort?: number }>
}

export type InquiryPayload = {
  name: string
  company: string
  email: string
  phone: string
  message: string
  website?: string
}

const cmsBase = ((import.meta.env.VITE_CMS_BASE as string | undefined) || '').replace(/\/$/, '')

export async function loadSiteFromCms(): Promise<SiteData> {
  const response = await fetch(`${cmsBase}/api/public/site`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error(`CMS request failed (${response.status})`)
  return response.json() as Promise<SiteData>
}

export async function submitInquiryToCms(payload: InquiryPayload) {
  const response = await fetch(`${cmsBase}/api/public/inquiry`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  if (!response.ok) throw new Error(`Inquiry request failed (${response.status})`)
}
