import type { Core } from '@strapi/strapi'
import { seedData } from './seed-data'

/** One-off content changes. Each runs once per database, so editors stay free to change the text later. */
const contentMigrations: Array<{ key: string; run: (strapi: Core.Strapi) => Promise<void> }> = [
  {
    key: '2026-11-rename-lens-accessories',
    run: async (strapi) => {
      const query = strapi.db.query('api::product-category.product-category')
      const records = (await query.findMany({ where: { nameCn: '镜头配件' } })) as any[]
      const seed = seedData.categories.find((item) => item.slug === 'camera-accessories')!
      for (const record of records) {
        const isSeedText = ['镜头膜及相机区域配件。', '镜头膜及相机区域防护配件。'].includes(record.descriptionCn)
        await query.update({
          where: { id: record.id },
          data: {
            nameCn: seed.nameCn,
            nameEn: seed.nameEn,
            ...(isSeedText ? { descriptionCn: seed.descriptionCn, descriptionEn: seed.descriptionEn } : {})
          }
        })
      }
    }
  },
  {
    key: '2026-11-joesky-brand-defaults',
    run: async (strapi) => {
      const settings = strapi.db.query('api::global-setting.global-setting')
      for (const record of (await settings.findMany({ where: { brandEn: 'Qiaotian Enterprise' } })) as any[]) {
        await settings.update({
          where: { id: record.id },
          data: {
            brandEn: seedData.globalSetting.brandEn,
            ...(record.seoTitle === 'Qiaotian Enterprise' ? { seoTitle: seedData.globalSetting.seoTitle } : {})
          }
        })
      }
      // The seeded issuer did not match the one printed on the certificates.
      const certificates = strapi.db.query('api::certificate.certificate')
      for (const item of seedData.certificates) {
        const records = (await certificates.findMany({ where: { titleCn: item.titleCn, issuer: 'SGS' } })) as any[]
        for (const record of records) await certificates.update({ where: { id: record.id }, data: { issuer: item.issuer } })
      }
    }
  }
]

export const runContentMigrations = async (strapi: Core.Strapi) => {
  const store = strapi.store({ type: 'core', name: 'banono', key: 'content-migrations' })
  const done = ((await store.get({})) as string[] | null) || []
  for (const migration of contentMigrations) {
    if (done.includes(migration.key)) continue
    await migration.run(strapi)
    done.push(migration.key)
    await store.set({ value: done })
    strapi.log.info(`[content] applied ${migration.key}`)
  }
}
