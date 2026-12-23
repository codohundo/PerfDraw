// PerfDraw favicon generator — writes public/favicon.ico.
//
// The mark: a green board rectangle with four gold pins in a square
// pattern — a tiny four-hole perfboard, the app in one glyph. Colours
// come from the board itself (BoardSide.vue): pin gold #f2d374, and the
// board green #23402f brightened a step so the rectangle still reads at
// 16 px on dark tab bars.
//
// Pure Node, no dependencies: each size is rendered with 5×5 supersampled
// binary coverage (smooth edges at small sizes) and packed into a classic
// BMP-entry ICO (works everywhere, no PNG-in-ICO support questions).
//
// Usage (from the repo root):  node scripts/make-favicon.mjs

import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'favicon.ico')

const SIZES = [16, 32, 48]
const BOARD = [0x2a, 0x64, 0x46] // board green, brightened for small sizes
const DOT = [0xf2, 0xd3, 0x74]   // pin gold, same as the board's pins

// Geometry in unit coordinates (x, y ∈ [0,1], y down).
const RECT = { x0: 0.05, y0: 0.05, x1: 0.95, y1: 0.95, r: 0.16 }
const DOTS = [
  [0.34, 0.34],
  [0.66, 0.34],
  [0.34, 0.66],
  [0.66, 0.66],
]
const DOT_R = 0.115

const SS = 5 // supersampling grid per output pixel

function inRect(x, y) {
  const { x0, y0, x1, y1, r } = RECT
  if (x >= x0 + r && x <= x1 - r) return y >= y0 && y <= y1
  if (y >= y0 + r && y <= y1 - r) return x >= x0 && x <= x1
  const dx = x < x0 + r ? x0 + r - x : x - (x1 - r)
  const dy = y < y0 + r ? y0 + r - y : y - (y1 - r)
  return dx * dx + dy * dy <= r * r
}

function inDot(x, y) {
  for (const [cx, cy] of DOTS) {
    const dx = x - cx
    const dy = y - cy
    if (dx * dx + dy * dy <= DOT_R * DOT_R) return true
  }
  return false
}

/** Render one size as top-down RGBA bytes. */
function render(size) {
  const px = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let pxi = 0; pxi < size; pxi++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (pxi + (sx + 0.5) / SS) / size
          const y = (py + (sy + 0.5) / SS) / size
          if (!inRect(x, y)) continue
          const [cr, cg, cb] = inDot(x, y) ? DOT : BOARD
          r += cr
          g += cg
          b += cb
          a += 255
        }
      }
      const n = SS * SS
      const o = (py * size + pxi) * 4
      px[o] = Math.round(r / n)
      px[o + 1] = Math.round(g / n)
      px[o + 2] = Math.round(b / n)
      px[o + 3] = Math.round(a / n)
    }
  }
  return px
}

/**
 * One ICO image: BITMAPINFOHEADER + bottom-up BGRA XOR data + the
 * 1-bpp AND mask (all zero — the alpha channel carries transparency).
 */
function icoImage(size, rgbaTopDown) {
  const xor = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    const src = (size - 1 - y) * size * 4 // flip to bottom-up
    const dst = y * size * 4
    for (let i = 0; i < size * 4; i += 4) {
      xor[dst + i] = rgbaTopDown[src + i + 2] // B
      xor[dst + i + 1] = rgbaTopDown[src + i + 1] // G
      xor[dst + i + 2] = rgbaTopDown[src + i] // R
      xor[dst + i + 3] = rgbaTopDown[src + i + 3] // A
    }
  }
  const maskRow = Math.ceil(size / 32) * 4 // rows padded to 32 bits
  const and = Buffer.alloc(maskRow * size) // all zero: fully opaque per mask
  const header = Buffer.alloc(40)
  header.writeUInt32LE(40, 0) // header size
  header.writeInt32LE(size, 4) // width
  header.writeInt32LE(size * 2, 8) // height: XOR + AND
  header.writeUInt16LE(1, 12) // planes
  header.writeUInt16LE(32, 14) // bits per pixel
  header.writeUInt32LE(xor.length + and.length, 20) // image size
  return Buffer.concat([header, xor, and])
}

function buildIco() {
  const images = SIZES.map((s) => icoImage(s, render(s)))
  const dir = Buffer.alloc(6 + 16 * images.length)
  dir.writeUInt16LE(0, 0) // reserved
  dir.writeUInt16LE(1, 2) // type: icon
  dir.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  images.forEach((img, i) => {
    const e = 6 + 16 * i
    dir[e] = SIZES[i] % 256 // width (0 means 256)
    dir[e + 1] = SIZES[i] % 256 // height
    dir[e + 2] = 0 // colour count (0 = >256 colours)
    dir[e + 3] = 0 // reserved
    dir.writeUInt16LE(1, e + 4) // planes
    dir.writeUInt16LE(32, e + 6) // bits per pixel
    dir.writeUInt32LE(img.length, e + 8) // image size
    dir.writeUInt32LE(offset, e + 12) // image offset
    offset += img.length
  })
  return Buffer.concat([dir, ...images])
}

writeFileSync(OUT, buildIco())
console.log(`wrote ${OUT} (${SIZES.join('/')} px)`)