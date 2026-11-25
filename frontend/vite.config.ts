import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    // Lets `npm run dev` use the local CMS without extra configuration.
    proxy: {
      '/api': 'http://127.0.0.1:1337',
      '/uploads': 'http://127.0.0.1:1337'
    }
  }
})
