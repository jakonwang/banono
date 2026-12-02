import type { Core } from '@strapi/strapi'
import { runBootstrapSelfHeal } from './bootstrap-self-heal'
import { runContentMigrations } from './content-migrations'
import { seedData } from './seed-data'

// Characters that appear when UTF-8 Chinese is decoded as GBK. One alone may be legitimate text.
const mojibakePattern = /[浼鍒銆闈鍝墝鍟笭閬鈥]/g
const looksGarbled = (value: unknown) => typeof value === 'string' && (value.match(mojibakePattern) || []).length >= 2

/**
 * Seeding only ever creates missing records. An existing record is never replaced, because a restart
 * must not undo what editors saved; the single exception is replacing individual garbled text fields.
 */
const garbledFieldsFrom = (record: any, seed: Record<string, any>) =>
  Object.fromEntries(
    Object.entries(seed).filter(([key, value]) => typeof value === 'string' && looksGarbled(record?.[key]))
  )

const seedSingle = async (strapi: Core.Strapi, uid: string, seed: Record<string, any>) => {
  const documents = strapi.documents(uid as any) as any
  const record = await documents.findFirst({ status: 'draft' })
  if (!record) {
    await documents.create({ data: seed })
    return
  }
  const repairs = garbledFieldsFrom(record, seed)
  if (Object.keys(repairs).length) await documents.update({ documentId: record.documentId, status: 'draft', data: repairs })
}

const seedCollection = async (strapi: Core.Strapi, uid: string, items: Array<Record<string, any>>, key: string) => {
  const documents = strapi.documents(uid as any) as any
  const existing = (await documents.findMany({ status: 'draft' })) as any[]
  if (!existing.length) {
    for (const item of items) await documents.create({ data: item })
    return
  }
  for (const item of items) {
    const record = existing.find((entry) => entry[key] === item[key])
    const repairs = record ? garbledFieldsFrom(record, item) : {}
    if (Object.keys(repairs).length) await documents.update({ documentId: record.documentId, status: 'draft', data: repairs })
  }
}

// Fields added after the editor/author roles were configured; appended so those roles can edit them.
const editableFields: Record<string, string[]> = {
  'api::home-page.home-page': [
    'heroTitleCn', 'heroTitleEn', 'heroBodyCn', 'heroBodyEn', 'heroImage', 'heroBackgroundUrl',
    'heroSlides.image', 'heroSlides.titleCn', 'heroSlides.titleEn', 'heroSlides.bodyCn', 'heroSlides.bodyEn',
    'stats.value', 'stats.labelCn', 'stats.labelEn',
    'advantages.titleCn', 'advantages.titleEn', 'advantages.bodyCn', 'advantages.bodyEn',
    'downloads.titleCn', 'downloads.titleEn', 'downloads.bodyCn', 'downloads.bodyEn', 'downloads.file',
    'cases.titleCn', 'cases.titleEn', 'cases.bodyCn', 'cases.bodyEn', 'cases.image',
    'testimonials.quoteCn', 'testimonials.quoteEn', 'testimonials.authorCn', 'testimonials.authorEn', 'testimonials.company', 'testimonials.avatar', 'testimonials.location', 'testimonials.rating',
    'customization.titleCn', 'customization.titleEn', 'customization.bodyCn', 'customization.bodyEn',
    'faq.questionCn', 'faq.questionEn', 'faq.answerCn', 'faq.answerEn',
    'videoTitleCn', 'videoTitleEn', 'videoBodyCn', 'videoBodyEn', 'videoUrl', 'videoPoster',
    'teamImage', 'customerImage'
  ],
  'api::global-setting.global-setting': ['logo', 'logoLight', 'whatsappNumber', 'whatsappQr', 'wechatId', 'wechatQr', 'productHeroImage'],
  'api::factory-page.factory-page': ['heroImage', 'stats.value', 'stats.labelCn', 'stats.labelEn'],
  'api::about-page.about-page': ['heroImage'],
  'api::contact-page.contact-page': ['heroImage'],
  'api::privacy-page.privacy-page': ['heroImage'],
  'api::inquiry.inquiry': ['isRead']
}

/** Opening an inquiry in the admin counts as reading it, which clears it from the unread badge. */
const markInquiryReadOnOpen = (strapi: Core.Strapi) => {
  strapi.documents.use(async (context, next) => {
    const result: any = await next()
    if (context.uid !== 'api::inquiry.inquiry' || context.action !== 'findOne' || !result?.documentId || result.isRead) return result
    try {
      await strapi.db.query('api::inquiry.inquiry').updateMany({ where: { documentId: result.documentId }, data: { isRead: true } })
      result.isRead = true
    } catch (error) {
      strapi.log.warn(`[inquiry] could not mark ${result.documentId} as read: ${error}`)
    }
    return result
  })
}

const syncEditorPermissions = async (strapi: Core.Strapi) => {
  for (const [subject, fields] of Object.entries(editableFields)) {
    const permissions = await strapi.db.query('admin::permission').findMany({
      where: {
        subject,
        action: { $in: ['plugin::content-manager.explorer.create', 'plugin::content-manager.explorer.read', 'plugin::content-manager.explorer.update'] }
      },
      populate: ['role']
    })

    for (const permission of permissions as any[]) {
      const roleCode = permission.role?.code
      if (roleCode !== 'strapi-editor' && roleCode !== 'strapi-author') continue
      const current: string[] = permission.properties?.fields || []
      const merged = [...new Set([...current, ...fields])]
      if (merged.length === current.length) continue
      await strapi.db.query('admin::permission').update({
        where: { id: permission.id },
        data: { properties: { ...(permission.properties || {}), fields: merged } }
      })
    }
  }
}

export default {
  register({ strapi }: { strapi: Core.Strapi }) {
    markInquiryReadOnOpen(strapi)
  },

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await runBootstrapSelfHeal(strapi)

    await seedSingle(strapi, 'api::global-setting.global-setting', seedData.globalSetting)
    await seedSingle(strapi, 'api::home-page.home-page', seedData.homePage)
    await seedSingle(strapi, 'api::factory-page.factory-page', seedData.factoryPage)
    await seedSingle(strapi, 'api::about-page.about-page', seedData.aboutPage)
    await seedSingle(strapi, 'api::contact-page.contact-page', seedData.contactPage)
    await seedSingle(strapi, 'api::privacy-page.privacy-page', seedData.privacyPage)
    await seedCollection(strapi, 'api::product-category.product-category', seedData.categories, 'slug')

    const categories = (await strapi.documents('api::product-category.product-category').findMany({ status: 'draft' })) as any[]
    const categoryIds = new Map(categories.map((item) => [item.slug, item.documentId]))
    await seedCollection(
      strapi,
      'api::product.product',
      seedData.products.map(({ categorySlug, ...item }) => ({ ...item, category: categoryIds.get(categorySlug) || null })),
      'slug'
    )
    await seedCollection(strapi, 'api::certificate.certificate', seedData.certificates, 'sort')

    await runContentMigrations(strapi)
    await syncEditorPermissions(strapi)
  }
}
