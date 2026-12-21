import { defineStore } from 'pinia'
import { ref } from 'vue'

/**
 * Coordinates the top-level menus (File + component categories) so that
 * opening one closes the others. Holds the key of the open menu
 * ('file' or a category key), or null when nothing is open.
 */
export const useUiStore = defineStore('ui', () => {
  const activeMenu = ref<string | null>(null)

  function setActiveMenu(key: string | null): void {
    activeMenu.value = key
  }

  return { activeMenu, setActiveMenu }
})