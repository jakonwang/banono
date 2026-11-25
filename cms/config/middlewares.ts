import type { Core } from '@strapi/strapi';

const config: Core.Config.Middlewares = [
  'strapi::logger',
  'strapi::errors',
  {
    name: 'strapi::security',
    config: {
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'connect-src': ["'self'", 'https:'],
          'img-src': ["'self'", 'data:', 'blob:', 'https:'],
          'media-src': ["'self'", 'data:', 'blob:', 'https:'],
          // Without frame-src the browser falls back to default-src 'self' and blocks the video players.
          'frame-src': [
            "'self'",
            'https://www.youtube.com',
            'https://www.youtube-nocookie.com',
            'https://player.vimeo.com',
            'https://player.bilibili.com',
          ],
          upgradeInsecureRequests: null,
        },
      },
      // YouTube refuses to play (error 153) when no referrer is sent.
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    },
  },
  'strapi::cors',
  'strapi::poweredBy',
  'strapi::query',
  'strapi::body',
  'strapi::session',
  'strapi::favicon',
  'global::frontend-index',
  'strapi::public',
];

export default config;
