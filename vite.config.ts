import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// base: './' keeps the production build working from plain static files
// (relative paths only — see DesignDoc Technical Notes).
export default defineConfig({
  plugins: [vue()],
  base: './',
  server: {
    watch: {
      // The project lives on a Windows drive (D:\) but the dev server runs in
      // WSL. inotify events do not cross that boundary, so we poll instead —
      // slower but it makes auto-reload actually work.
      usePolling: true,
      interval: 300,
    },
  },
})