import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The component library folder (Story 4.1): every JSON file in it is pulled
// in. A browser can't list a directory, so we snapshot the file list at
// build/dev time into a virtual module — keeps the static build honest.
const LIB_DIR = fileURLToPath(new URL('./public/library', import.meta.url))
const VIRTUAL_ID = 'virtual:library-manifest'
const RESOLVED_ID = '\0' + VIRTUAL_ID

function libraryManifest(): Plugin {
  return {
    name: 'library-manifest',
    resolveId: (id) => (id === VIRTUAL_ID ? RESOLVED_ID : null),
    load: (id) => {
      if (id !== RESOLVED_ID) return null
      const files = existsSync(LIB_DIR)
        ? readdirSync(LIB_DIR)
            .filter((f) => f.endsWith('.json'))
            .map((f) => './library/' + f)
        : []
      return `export default ${JSON.stringify(files)}`
    },
    configureServer(server) {
      // In dev, adding or removing a library file reloads the app.
      server.watcher.add(LIB_DIR)
      server.watcher.on('all', (_event, file) => {
        if (file.startsWith(LIB_DIR)) server.ws.send({ type: 'full-reload' })
      })
    },
  }
}

// base: './' keeps the production build working from plain static files
// (relative paths only — see DesignDoc Technical Notes).
export default defineConfig({
  plugins: [vue(), libraryManifest()],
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