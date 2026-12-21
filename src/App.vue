<script setup lang="ts">
import { useBoardStore } from './stores/board'

const board = useBoardStore()
</script>

<template>
  <main>
    <h1>PerfDraw</h1>
    <p>Scaffold OK — Vue + TypeScript + Pinia + Vite.</p>
    <p>Default board: {{ board.height }} pads tall &times; {{ board.width }} pads wide.</p>
  </main>
</template>
