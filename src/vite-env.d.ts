/// <reference types="vite/client" />

declare module 'virtual:library-manifest' {
  /** URLs of every JSON file in the library folder, snapshotted at build time. */
  const files: string[]
  export default files
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}