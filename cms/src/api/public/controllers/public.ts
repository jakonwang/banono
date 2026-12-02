import { seedData } from '../../../seed-data'

const localized = (cn = '', en = '') => ({ cn, en })

const block = (item: any) => ({
  title: localized(item?.titleCn || '', item?.titleEn || ''),
  body: localized(item?.bodyCn || '', item?.bodyEn || '')
})

const point = (item: any) => ({
  label: localized(item?.labelCn || '', item?.labelEn || ''),
  value: localized(item?.valueCn || '', item?.valueEn || '')
})

const ensureArray = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

const mediaUrl = (media: any) => {
  const url = media?.url
  if (!url) return ''
  if (url.startsWith('http')) return url

  const base = strapi.config.get('server.url')
  if (!base) return url

  return `${String(base).replace(/\/$/, '')}${url}`
}

const stat = (item: any) => ({
  value: item?.value || '',
  label: localized(item?.labelCn || '', item?.labelEn || '')
})

// Keeps the intrinsic size so the frontend can reserve a frame that fits the picture exactly.
const picture = (media: any) => ({
  url: mediaUrl(media),
  width: media?.width || 0,
  height: media?.height || 0,
  caption: media?.caption || ''
})

const INQUIRY_LIMITS = { name: 100, company: 160, email: 160, phone: 60, message: 4000 } as const
const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_MAX = 8
const inquiryHits = new Map<string, number[]>()

const clientIp = (ctx: any) => {
  const direct = String(ctx.request.ip || '')
  const isLocalProxy = /^(::1|(::ffff:)?127\.)/.test(direct)
  if (!isLocalProxy) return direct
  return String(ctx.get('x-real-ip') || '').trim()
}

const isRateLimited = (ip: string) => {
  // Behind a proxy that does not forward the client address every visitor looks the same, so do not limit.
  if (!ip) return false
  const now = Date.now()
  if (inquiryHits.size > 5000) inquiryHits.clear()
  const recent = (inquiryHits.get(ip) || []).filter((time) => now - time < RATE_WINDOW_MS)
  if (recent.length >= RATE_MAX) return true
  recent.push(now)
  inquiryHits.set(ip, recent)
  return false
}

export default {
  async site(ctx: any) {
    const [globalSetting, homePage, factoryPage, aboutPage, contactPage, privacyPage, oemPage, downloadPage, categories, products, certificates] =
      await Promise.all([
        (strapi.documents('api::global-setting.global-setting') as any).findFirst({ status: 'draft', populate: ['logo', 'logoLight', 'whatsappQr', 'wechatQr', 'productHeroImage'] }),
        (strapi.documents('api::home-page.home-page') as any).findFirst({
          status: 'draft',
          populate: {
            heroImage: true,
            heroSlides: { populate: ['image'] },
            stats: true,
            advantages: true,
            downloads: { populate: ['file'] },
            cases: { populate: ['image'] },
            testimonials: { populate: ['avatar'] },
            customization: true,
            faq: true,
            videoPoster: true,
            teamImage: true,
            customerImage: true
          }
        }),
        (strapi.documents('api::factory-page.factory-page') as any).findFirst({ status: 'draft', populate: ['heroImage', 'gallery', 'capabilities', 'qualityPoints', 'stats'] }),
        (strapi.documents('api::about-page.about-page') as any).findFirst({ status: 'draft', populate: ['heroImage', 'teamImages', 'timeline', 'values'] }),
        (strapi.documents('api::contact-page.contact-page') as any).findFirst({ status: 'draft', populate: ['heroImage', 'mapImage', 'formHints'] }),
        (strapi.documents('api::privacy-page.privacy-page') as any).findFirst({ status: 'draft', populate: ['heroImage'] }),
        (strapi.documents('api::oem-page.oem-page') as any).findFirst({ status: 'draft', populate: ['heroImage', 'capabilities'] }),
        (strapi.documents('api::download-page.download-page') as any).findFirst({ status: 'draft', populate: { heroImage: true, downloads: { populate: ['file'] } } }),
        (strapi.documents('api::product-category.product-category') as any).findMany({
          status: 'draft',
          populate: ['parent'],
          sort: ['sort:asc', 'id:asc']
        }),
        (strapi.documents('api::product.product') as any).findMany({
          status: 'draft',
          populate: ['category', 'coverImage', 'gallery', 'specifications', 'sellingPoints'],
          sort: ['id:asc']
        }),
        (strapi.documents('api::certificate.certificate') as any).findMany({
          status: 'draft',
          populate: ['image'],
          sort: ['sort:asc', 'id:asc']
        })
      ])

    const categoryList = ensureArray<any>(categories)
    const productList = ensureArray<any>(products)
    const certificateList = ensureArray<any>(certificates)

    ctx.body = {
      brand: localized(globalSetting?.brandCn || '乔天', globalSetting?.brandEn || 'JoeSky'),
      brandIdentity: {
        mark: globalSetting?.logoMark || '',
        tagline: globalSetting?.brandTagline || ''
      },
      logo: { dark: mediaUrl(globalSetting?.logo), light: mediaUrl(globalSetting?.logoLight) },
      seo: { title: globalSetting?.seoTitle || '', description: globalSetting?.seoDescription || '' },
      social: {
        whatsappNumber: globalSetting?.whatsappNumber || '',
        whatsappQr: mediaUrl(globalSetting?.whatsappQr),
        wechatId: globalSetting?.wechatId || '',
        wechatQr: mediaUrl(globalSetting?.wechatQr)
      },
      factory: {
        gallery: ensureArray<any>(factoryPage?.gallery).map(picture).filter((item) => item.url),
        capabilities: ensureArray<any>(factoryPage?.capabilities).map(point),
        qualityPoints: ensureArray<any>(factoryPage?.qualityPoints).map(point),
        stats: ensureArray<any>(factoryPage?.stats).map(stat)
      },
      about: {
        teamImages: ensureArray<any>(aboutPage?.teamImages).map(picture).filter((item) => item.url),
        timeline: ensureArray<any>(aboutPage?.timeline).map((item) => ({ year: item?.year || '', ...block(item) })),
        values: ensureArray<any>(aboutPage?.values).map(block)
      },
      formHints: ensureArray<any>(contactPage?.formHints).map(point),
      // A slide without an uploaded picture still shows; the frontend gives it a bundled photo.
      heroSlides: ensureArray<any>(homePage?.heroSlides)
        .map((item) => ({ image: mediaUrl(item?.image), ...block(item) }))
        .filter((item) => item.image || item.title.cn || item.title.en),
      hero: {
        title: localized(homePage?.heroTitleCn || '', homePage?.heroTitleEn || ''),
        body: localized(homePage?.heroBodyCn || '', homePage?.heroBodyEn || '')
      },
      products: productList.map((item) => ({
        id: item.documentId || String(item.id),
        slug: item.slug || '',
        name: localized(item.titleCn || '', item.titleEn || ''),
        summary: localized(item.summaryCn || '', item.summaryEn || ''),
        tags: ensureArray<string>(item.tags),
        image: mediaUrl(item.coverImage),
        gallery: ensureArray<any>(item.gallery).map(mediaUrl).filter(Boolean),
        specifications: ensureArray<any>(item.specifications).map((point) => ({ label: localized(point.labelCn || '', point.labelEn || ''), value: localized(point.valueCn || '', point.valueEn || '') })),
        sellingPoints: ensureArray<any>(item.sellingPoints).map((point) => ({ label: localized(point.labelCn || '', point.labelEn || ''), value: localized(point.valueCn || '', point.valueEn || '') })),
        categorySlug: item.category?.slug || '',
        categoryId: item.category?.documentId || (item.category?.id ? String(item.category.id) : '')
      })),
      stats: ensureArray<any>(homePage?.stats).map((item) => ({
        value: item?.value || '',
        label: localized(item?.labelCn || '', item?.labelEn || '')
      })),
      home: {
        advantages: ensureArray<any>(homePage?.advantages).map(block),
        downloads: ensureArray<any>(homePage?.downloads).map((item) => ({
          title: localized(item.titleCn || '', item.titleEn || ''),
          body: localized(item.bodyCn || '', item.bodyEn || ''),
          file: typeof item.file === 'string' ? item.file : mediaUrl(item.file)
        })),
        cases: ensureArray<any>(homePage?.cases).map((item) => ({
          title: localized(item.titleCn || '', item.titleEn || ''),
          body: localized(item.bodyCn || '', item.bodyEn || ''),
          image: mediaUrl(item.image)
        })),
        testimonials: ensureArray<any>(homePage?.testimonials).map((item) => ({
          quote: localized(item.quoteCn || '', item.quoteEn || ''),
          author: localized(item.authorCn || '', item.authorEn || ''),
          company: item.company || '',
          avatar: mediaUrl(item.avatar),
          location: item.location || '',
          rating: Math.min(5, Math.max(1, Number(item.rating) || 5))
        })),
        video: {
          title: localized(homePage?.videoTitleCn || '', homePage?.videoTitleEn || ''),
          body: localized(homePage?.videoBodyCn || '', homePage?.videoBodyEn || ''),
          url: homePage?.videoUrl || '',
          poster: mediaUrl(homePage?.videoPoster)
        },
        customization: ensureArray<any>(homePage?.customization?.length ? homePage.customization : seedData.homePage.customization).map((item) => ({
          title: localized(item.titleCn || '', item.titleEn || ''),
          body: localized(item.bodyCn || '', item.bodyEn || '')
        })),
        faq: ensureArray<any>(homePage?.faq?.length ? homePage.faq : seedData.homePage.faq).map((item) => ({
          question: localized(item.questionCn || '', item.questionEn || ''),
          answer: localized(item.answerCn || '', item.answerEn || '')
        }))
      },
      oemPage: {
        heroTitle: localized(oemPage?.heroTitleCn || '', oemPage?.heroTitleEn || ''),
        heroBody: localized(oemPage?.heroBodyCn || '', oemPage?.heroBodyEn || ''),
        intro: localized(oemPage?.introCn || '', oemPage?.introEn || ''),
        heroImage: mediaUrl(oemPage?.heroImage),
        capabilities: ensureArray<any>(oemPage?.capabilities).map((item) => ({
          title: localized(item.titleCn || '', item.titleEn || ''),
          body: localized(item.bodyCn || '', item.bodyEn || '')
        }))
      },
      downloadPage: {
        heroTitle: localized(downloadPage?.heroTitleCn || '', downloadPage?.heroTitleEn || ''),
        heroBody: localized(downloadPage?.heroBodyCn || '', downloadPage?.heroBodyEn || ''),
        intro: localized(downloadPage?.introCn || '', downloadPage?.introEn || ''),
        heroImage: mediaUrl(downloadPage?.heroImage),
        downloads: ensureArray<any>(downloadPage?.downloads).map((item) => ({
          title: localized(item.titleCn || '', item.titleEn || ''),
          body: localized(item.bodyCn || '', item.bodyEn || ''),
          file: mediaUrl(item.file)
        }))
      },
      contact: {
        phone: contactPage?.phone || globalSetting?.phone || '',
        email: contactPage?.email || globalSetting?.email || '',
        address: localized(contactPage?.addressCn || globalSetting?.addressCn || '', contactPage?.addressEn || globalSetting?.addressEn || '')
      },
      images: {
        homeHero: homePage?.heroBackgroundUrl || mediaUrl(homePage?.heroImage),
        homeTeam: mediaUrl(homePage?.teamImage) || '/site-assets/team-1.jpg',
        homeCustomer: mediaUrl(homePage?.customerImage),
        factoryHero: mediaUrl(factoryPage?.heroImage),
        productHero: mediaUrl(globalSetting?.productHeroImage),
        contactHero: mediaUrl(contactPage?.heroImage),
        privacyHero: mediaUrl(privacyPage?.heroImage),
        factoryGalleryMain: ensureArray<any>(factoryPage?.gallery)[0] ? mediaUrl(ensureArray<any>(factoryPage?.gallery)[0]) : '',
        factoryGalleryLab: ensureArray<any>(factoryPage?.gallery)[1] ? mediaUrl(ensureArray<any>(factoryPage?.gallery)[1]) : '',
        factoryGalleryQc: ensureArray<any>(factoryPage?.gallery)[2] ? mediaUrl(ensureArray<any>(factoryPage?.gallery)[2]) : '',
        factoryGalleryWarehouse: ensureArray<any>(factoryPage?.gallery)[3] ? mediaUrl(ensureArray<any>(factoryPage?.gallery)[3]) : '',
        aboutHero: mediaUrl(aboutPage?.heroImage) || aboutPage?.heroBackgroundUrl || (ensureArray<any>(aboutPage?.teamImages)[0] ? mediaUrl(ensureArray<any>(aboutPage?.teamImages)[0]) : ''),
        aboutLeaderOne: ensureArray<any>(aboutPage?.teamImages)[0] ? mediaUrl(ensureArray<any>(aboutPage?.teamImages)[0]) : '',
        aboutLeaderTwo: ensureArray<any>(aboutPage?.teamImages)[1] ? mediaUrl(ensureArray<any>(aboutPage?.teamImages)[1]) : '',
        contactMap: mediaUrl(contactPage?.mapImage),
        privacySecurity: '',
        certificateOne: certificateList[0] ? mediaUrl(certificateList[0].image) : '',
        certificateTwo: certificateList[1] ? mediaUrl(certificateList[1].image) : ''
      },
      sections: {
        factory: {
          heroTitle: localized(factoryPage?.heroTitleCn || '', factoryPage?.heroTitleEn || ''),
          heroBody: localized(factoryPage?.heroBodyCn || '', factoryPage?.heroBodyEn || '')
        },
        about: {
          heroTitle: localized(aboutPage?.heroTitleCn || '', aboutPage?.heroTitleEn || ''),
          heroBody: localized(aboutPage?.heroBodyCn || '', aboutPage?.heroBodyEn || ''),
          intro: localized(aboutPage?.introCn || '', aboutPage?.introEn || '')
        },
        contact: {
          heroTitle: localized(contactPage?.heroTitleCn || '', contactPage?.heroTitleEn || ''),
          heroBody: localized(contactPage?.heroBodyCn || '', contactPage?.heroBodyEn || '')
        },
        privacy: {
          heroTitle: localized(privacyPage?.titleCn || '', privacyPage?.titleEn || ''),
          heroBody: localized(privacyPage?.bodyCn || '', privacyPage?.bodyEn || '')
        }
      },
      categories: categoryList.map((item) => ({
        id: item.documentId || String(item.id),
        parentId: item.parent?.documentId || (item.parent?.id ? String(item.parent.id) : ''),
        slug: item.slug || '',
        name: localized(item.nameCn || '', item.nameEn || ''),
        description: localized(item.descriptionCn || '', item.descriptionEn || ''),
        sort: item.sort || 0,
        status: item.availability || 'enabled',
        availability: item.availability || 'enabled'
      })),
      certificates: certificateList.map((item) => ({
        id: item.documentId || String(item.id),
        title: localized(item.titleCn || '', item.titleEn || ''),
        issuer: item.issuer || '',
        image: mediaUrl(item.image),
        sort: item.sort || 0
      }))
    }
  },

  async inquiry(ctx: any) {
    const body = ctx.request.body || {}
    const payload = body.data || body

    // Honeypot: the field is hidden from people, so only bots fill it in.
    if (payload?.website) {
      ctx.body = { ok: true }
      return
    }

    const clean = Object.fromEntries(
      Object.entries(INQUIRY_LIMITS).map(([key, max]) => [
        key,
        typeof payload?.[key] === 'string' ? payload[key].trim().slice(0, max) : ''
      ])
    ) as Record<keyof typeof INQUIRY_LIMITS, string>

    if (!clean.name || !clean.email || !clean.message) {
      return ctx.badRequest('name, email and message are required')
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) {
      return ctx.badRequest('email is invalid')
    }
    if (isRateLimited(clientIp(ctx))) {
      ctx.status = 429
      ctx.body = { error: { message: 'Too many inquiries, please try again later' } }
      return
    }

    try {
      const created = await (strapi.documents('api::inquiry.inquiry') as any).create({
        data: {
          ...clean,
          status: 'new',
          notes: ''
        }
      })

      ctx.body = { ok: true, id: created.documentId || created.id }
    } catch (error) {
      strapi.log.error('Failed to create inquiry', error)
      ctx.internalServerError('Failed to create inquiry')
    }
  }
}
