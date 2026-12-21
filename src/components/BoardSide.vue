<script setup lang="ts">
import { computed } from 'vue'

/**
 * One side of the perfboard rendered as an SVG pad grid (Stories 3.1/3.2).
 * One user unit = one pad pitch (0.1"). The bottom side passes mirror=true
 * so placed components will appear flipped, as they do through the board.
 */
const props = defineProps<{
  width: number
  height: number
  mirror: boolean
  viewBox: string
  label: string
}>()

const pads = computed(() => {
  const list: Array<{ x: number; y: number }> = []
  for (let y = 0; y < props.height; y++) {
    for (let x = 0; x < props.width; x++) {
      list.push({ x: props.mirror ? props.width - 1 - x : x, y })
    }
  }
  return list
})
</script>

<template>
  <div class="side">
    <div class="side-label">{{ label }}</div>
    <svg class="side-svg" :viewBox="viewBox" preserveAspectRatio="xMidYMid meet">
      <!-- board body, slightly larger than the pad array -->
      <rect
        class="board-body"
        :x="-1.5"
        :y="-1.5"
        :width="width + 3"
        :height="height + 3"
        rx="0.8"
      />
      <circle v-for="pad in pads" :key="`${pad.x}-${pad.y}`" :cx="pad.x" :cy="pad.y" r="0.3" class="pad" />
    </svg>
  </div>
</template>

<style scoped>
.side {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.side-label {
  padding: 4px 10px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
  user-select: none;
}

.side-svg {
  flex: 1;
  width: 100%;
  min-height: 0;
  display: block;
}

.board-body {
  fill: #23402f;
  stroke: rgba(255, 255, 255, 0.18);
  stroke-width: 0.15;
}

.pad {
  fill: #101410;
  stroke: #b87333;
  stroke-width: 0.12;
}
</style>