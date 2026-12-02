import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Core } from '@strapi/strapi'
import { seedData } from './seed-data'

/** Adds a picture shipped in public/site-assets to the media library once, so editors can see and swap it. */
const bundledMedia = async (strapi: Core.Strapi, file: string): Promise<number | null> => {
  const existing = await strapi.db.query('plugin::upload.file').findOne({ where: { name: file } })
  if (existing) return existing.id
  const source = path.join(strapi.dirs.static.public, 'site-assets', file)
  if (!fs.existsSync(source)) return null
  // The upload service may consume its input, so it gets a copy.
  const copy = path.join(os.tmpdir(), `banono-${Date.now()}-${file}`)
  fs.copyFileSync(source, copy)
  try {
    const [uploaded] = await strapi.plugin('upload').service('upload').upload({
      data: { fileInfo: { name: file, alternativeText: '' } },
      files: { filepath: copy, originalFilename: file, mimetype: 'image/jpeg', size: fs.statSync(copy).size }
    })
    return uploaded?.id ?? null
  } catch (error) {
    strapi.log.warn(`[content] could not add ${file} to the media library: ${error}`)
    return null
  } finally {
    fs.rmSync(copy, { force: true })
  }
}

/**
 * One-off content changes. Each runs once per database, so editors stay free to change the text later.
 * A migration that returns false could not run yet and is tried again on the next start.
 */
const contentMigrations: Array<{ key: string; run: (strapi: Core.Strapi) => Promise<void | boolean> }> = [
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
  },
  {
    // Banner slides two and three used to be built into the site, so they could not be edited.
    key: '2026-12-editable-hero-slides',
    run: async (strapi) => {
      const documents = strapi.documents('api::home-page.home-page') as any
      const home = await documents.findFirst({ status: 'draft', populate: { heroImage: true, heroSlides: { populate: ['image'] } } })
      if (!home || (home.heroSlides || []).length) return
      const firstImage = home.heroBackgroundUrl ? null : home.heroImage?.id ?? (await bundledMedia(strapi, 'factory-cleanroom.jpg'))
      const slides = [
        { image: firstImage, titleCn: home.heroTitleCn || seedData.homePage.heroTitleCn, titleEn: home.heroTitleEn || seedData.homePage.heroTitleEn, bodyCn: home.heroBodyCn || seedData.homePage.heroBodyCn, bodyEn: home.heroBodyEn || seedData.homePage.heroBodyEn },
        { image: await bundledMedia(strapi, 'office-2.jpg'), titleCn: '严谨品控，始终如一', titleEn: 'Consistent quality, batch after batch', bodyCn: '切割、钢化、镀膜与贴合等关键环节做在线监控，避免缺陷继续流入后段。', bodyEn: 'Cutting, tempering, coating, and lamination are monitored inline to stop defects from traveling downstream.' },
        { image: await bundledMedia(strapi, 'office-1.jpg'), titleCn: '一站式 OEM / ODM 服务', titleEn: 'OEM / ODM, handled as one program', bodyCn: '模具、Logo、包装、标签与样品确认在同一商业节奏中推进。', bodyEn: 'Tooling, logo, packaging, labeling, inserts, and sample confirmation managed in one commercial track.' }
      ]
      await documents.update({ documentId: home.documentId, status: 'draft', data: { heroSlides: slides } })
      // The site reads drafts; publishing keeps the admin from flagging the page as modified.
      await documents.publish({ documentId: home.documentId })
    }
  },
  {
    // Newest inquiries first, with the date and read state visible in the list.
    key: '2026-12-inquiry-list-layout',
    run: async (strapi) => {
      const store = strapi.store({ type: 'plugin', name: 'content_manager_configuration', key: 'content_types::api::inquiry.inquiry' })
      const config = (await store.get({})) as any
      if (!config?.metadatas?.isRead || !config?.metadatas?.createdAt) return false
      const label = (field: string, text: string) => {
        const meta = config.metadatas[field] || {}
        config.metadatas[field] = { ...meta, list: { ...meta.list, label: text, sortable: true }, edit: { ...meta.edit, label: text } }
      }
      label('isRead', '已读 Read')
      label('createdAt', '提交日期 Submitted')
      label('status', '状态 Status')
      config.settings = { ...config.settings, defaultSortBy: 'createdAt', defaultSortOrder: 'DESC' }
      config.layouts = { ...config.layouts, list: ['id', 'isRead', 'status', 'name', 'company', 'email', 'createdAt'] }
      await store.set({ value: config })
      // Inquiries that existed before the read flag were already seen in the list.
      await strapi.db.query('api::inquiry.inquiry').updateMany({ where: { isRead: { $null: true } }, data: { isRead: true } })
    }
  }
]

export const runContentMigrations = async (strapi: Core.Strapi) => {
  const store = strapi.store({ type: 'core', name: 'banono', key: 'content-migrations' })
  const done = ((await store.get({})) as string[] | null) || []
  for (const migration of contentMigrations) {
    if (done.includes(migration.key)) continue
    if ((await migration.run(strapi)) === false) continue
    done.push(migration.key)
    await store.set({ value: done })
    strapi.log.info(`[content] applied ${migration.key}`)
  }
}
