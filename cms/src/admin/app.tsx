import type { StrapiApp } from '@strapi/strapi/admin'

const INQUIRY_LINK = 'a[href*="collection-types/api::inquiry.inquiry"]'
const BADGE_CLASS = 'banono-unread-badge'
const POLL_MS = 60_000

/** The admin keeps its session token in localStorage ("remember me") or in a cookie. */
const adminToken = () => {
  try {
    const stored = localStorage.getItem('jwtToken')
    if (stored) return JSON.parse(stored) as string
  } catch {
    // Fall through to the cookie.
  }
  const match = document.cookie.match(/(?:^|;\s*)jwtToken=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

let unread = 0

const fetchUnread = async () => {
  const token = adminToken()
  if (!token) return
  const base = ((window as any).strapi?.backendURL || '').replace(/\/$/, '')
  try {
    const response = await fetch(
      `${base}/content-manager/collection-types/api::inquiry.inquiry?page=1&pageSize=1&filters[$and][0][isRead][$eq]=false`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    if (!response.ok) return
    const body = await response.json()
    unread = Number(body?.pagination?.total) || 0
    paintBadges()
  } catch {
    // Offline or signed out; the next poll tries again.
  }
}

/** Puts the unread count next to every Inquiry link in the admin navigation. */
const paintBadges = () => {
  document.querySelectorAll<HTMLAnchorElement>(INQUIRY_LINK).forEach((link) => {
    if (link.closest('table')) return
    let badge = link.querySelector<HTMLElement>(`.${BADGE_CLASS}`)
    if (!unread) {
      badge?.remove()
      return
    }
    if (!badge) {
      badge = document.createElement('span')
      badge.className = BADGE_CLASS
      badge.style.cssText =
        'display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;margin-left:8px;padding:0 6px;border-radius:10px;background:#ee5e52;color:#fff;font-size:11px;font-weight:700;line-height:1;vertical-align:middle;'
      const label = link.querySelector('p, span, div') || link
      label.appendChild(badge)
    }
    const text = unread > 99 ? '99+' : String(unread)
    if (badge.textContent !== text) badge.textContent = text
    badge.title = `${unread} 条未读询盘 / unread inquiries`
  })
}

const watchInquiries = () => {
  let lastPath = location.pathname
  // The admin re-renders its menu on navigation, so the badge is re-attached whenever the DOM changes.
  new MutationObserver(() => {
    paintBadges()
    if (location.pathname !== lastPath) {
      lastPath = location.pathname
      // Opening or leaving an inquiry may have changed the count.
      void fetchUnread()
    }
  }).observe(document.body, { childList: true, subtree: true })
  window.setInterval(fetchUnread, POLL_MS)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void fetchUnread()
  })
  void fetchUnread()
}

export default {
  config: {
    locales: ['zh-Hans', 'en']
  },
  bootstrap(_app: StrapiApp) {
    watchInquiries()
  }
}
