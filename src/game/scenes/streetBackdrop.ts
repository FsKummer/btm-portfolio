import type Phaser from 'phaser'
import { VIEW_H } from '../core/combat'
import { districts, districtStarts, DISTRICT_OVERLAP } from '../data/cabinet'

// Silhouettes in the last 96 pixels of the original paintings. These props sit in
// front of the extension: its storefront and dock shed must pass behind them.
const foreground: Record<string, string | undefined> = {
  'voltage-row': 'M-54 132 L20 131 41 156 82 154 88 177 87 216 62 219 -14 219 -54 216 Z',
  'rustwater-docks': 'M-6 41 L94 41 93 72 71 98 71 198 77 216 64 222 34 214 -6 218 Z',
}

function edgeTexture(scene: Phaser.Scene, art: string, width: number, silhouette?: string) {
  const key = art + (silhouette ? '-foreground' : '-crossing')
  if (scene.textures.exists(key)) return key
  const source = scene.textures.get(art).getSourceImage() as HTMLImageElement
  const edge = scene.textures.createCanvas(key, width, VIEW_H)!
  const ctx = edge.context
  if (silhouette) {
    ctx.shadowColor = '#fff'
    ctx.shadowBlur = 8
    ctx.filter = 'blur(2px)'
    ctx.fill(new Path2D(silhouette))
    ctx.filter = 'none'
    ctx.shadowBlur = 0
    // Let the lamp's outer glow and the wet pavement meet the incoming painting.
    const feather = ctx.createLinearGradient(edge.width - 15, 0, edge.width, 0)
    feather.addColorStop(0, '#fff')
    feather.addColorStop(1, 'transparent')
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = feather
    ctx.fillRect(0, 0, edge.width, edge.height)
  } else {
    const blend = ctx.createLinearGradient(0, 0, edge.width, 0)
    blend.addColorStop(0.36, '#fff')
    blend.addColorStop(0.64, 'transparent')
    ctx.fillStyle = blend
    ctx.fillRect(0, 0, edge.width, edge.height)
  }
  ctx.globalCompositeOperation = 'source-in'
  ctx.drawImage(source, edge.width - source.width, 0)
  edge.refresh()
  return key
}

export function createStreetBackdrop(scene: Phaser.Scene) {
  const street = scene.add.container(0, 0).setDepth(-10)
  for (const [i, district] of districts.entries()) {
    const x = districtStarts[i]
    const base = scene.add.image(x, 0, district.art).setOrigin(0)
    const end = scene.add.image(x + district.width, 0, district.art + '-end').setOrigin(1, 0)
    street.add([base, end])
    const silhouette = foreground[district.art]
    if (silhouette) {
      const overlap = base.width + end.width - district.width
      const key = edgeTexture(scene, district.art, overlap, silhouette)
      street.add(scene.add.image(x + base.width - overlap, 0, key).setOrigin(0))
    }
    if (i > 0) {
      const key = edgeTexture(scene, districts[i - 1].art + '-end', DISTRICT_OVERLAP)
      street.add(scene.add.image(x, 0, key).setOrigin(0))
    }
  }
  return street
}
