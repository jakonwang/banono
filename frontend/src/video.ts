export type VideoSource =
  | { kind: 'embed'; provider: 'youtube' | 'vimeo' | 'bilibili'; src: string; watchUrl: string; thumbnail: string }
  | { kind: 'file'; src: string }

function startSeconds(url: URL) {
  const raw = url.searchParams.get('t') || url.searchParams.get('start') || ''
  const match = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
  if (!raw || !match) return 0
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0)
}

/** Accepts every link form editors paste: watch, share, shorts, live, embed, a full iframe snippet, or a file. */
export function parseVideo(input: string | undefined): VideoSource | null {
  let value = (input || '').trim()
  if (!value) return null
  const iframe = value.match(/<iframe[^>]+src=["']([^"']+)["']/i)
  if (iframe) value = iframe[1].replaceAll('&amp;', '&')
  if (value.startsWith('/') && !value.startsWith('//')) return { kind: 'file', src: value }
  if (value.startsWith('//')) value = `https:${value}`
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const parts = url.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = host === 'youtu.be' ? parts[0] : url.searchParams.get('v') || (/^(embed|shorts|live|v)$/.test(parts[0] || '') ? parts[1] : '')
    if (!id || !/^[\w-]{11}$/.test(id)) return null
    const start = startSeconds(url)
    return {
      kind: 'embed',
      provider: 'youtube',
      src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1${start ? `&start=${start}` : ''}`,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
      thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    }
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = parts.find((part) => /^\d+$/.test(part))
    if (!id) return null
    return { kind: 'embed', provider: 'vimeo', src: `https://player.vimeo.com/video/${id}?autoplay=1`, watchUrl: `https://vimeo.com/${id}`, thumbnail: '' }
  }
  if (host === 'bilibili.com' || host === 'player.bilibili.com') {
    const id = url.searchParams.get('bvid') || parts.find((part) => /^BV\w{10}$/.test(part))
    if (!id || !/^BV\w{10}$/.test(id)) return null
    return {
      kind: 'embed',
      provider: 'bilibili',
      src: `https://player.bilibili.com/player.html?bvid=${id}&autoplay=1&high_quality=1`,
      watchUrl: `https://www.bilibili.com/video/${id}`,
      thumbnail: ''
    }
  }
  return { kind: 'file', src: url.href }
}
