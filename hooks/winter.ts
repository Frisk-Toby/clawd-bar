// 冬季主题:小人身后一整幅雪景(天光、远山、雪坡、挂雪的松树、厚雪地)加三层大雪。
// 三层雪的速度和摆幅取自 Claude Code 2.1.352 自带的「Winter 2026」季节(/buddy),雪量加大;动画用 SMIL。
import type { Prefs } from '../types'

const CELL_W = 2
const CELL_H = 4
/** 原版每 80ms 走一格节拍。 */
const TICK_S = 0.08

// 插件读不到深浅主题:雪景自己带一层淡蓝天光,白雪在浅底上也托得出来,在深底上像雪夜。
const SKY = '#bcd3e6'
const PEAK = '#a9c3d9'
const PEAK_SNOW = '#e9f2fa'
const HILL = '#d3e3f0'
const LAND = '#fbfdff'
const LAND_SHADE = '#c3d8e9'
const PINE = '#4f7c86'
const PINE_DARK = '#3d646f'
const TRUNK = '#7a5a48'

/** 远、中、近三层雪:每 100 平方像素几片、速度(行/拍)、左右摆幅(列)、透明度。 */
const LAYERS = [
  { per: 1.1, speed: 0.12, sway: 0.6, op: 0.75 },
  { per: 0.75, speed: 0.2, sway: 1.2, op: 0.95 },
  { per: 0.16, speed: 0.32, sway: 2, op: 1 },
]

/** 只由三个数决定的 [0,1) 伪随机。 */
export const noise = (seed: number, a: number, b = 0): number => {
  let h = seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const r1 = (v: number) => +v.toFixed(1)

/**
 * 飘雪,画在 w × h 的框里。同一组的雪花写进一条 path,上下各放一份、整条往下移一个框高再从头来,
 * 首尾正好接上:几十片雪只要一条动画,雪量大也不占多少字符。
 */
export const snowfall = (w: number, h: number, seed: number, layers = [0, 1, 2]): string => {
  let out = ''
  for (const k of layers) {
    const { per, speed, sway, op } = LAYERS[k]
    const all = Math.max(2, Math.round((w * h * per) / 100))
    // 每层分两组,快慢和摆动错开,看不出是一整片在动。
    for (const g of [0, 1]) {
      const n = g === 0 ? Math.ceil(all / 2) : Math.floor(all / 2)
      let d = ''
      for (let i = 0; i < n; i++) {
        const id = k * 1000 + g * 500 + i
        const x = Math.floor(noise(seed, id) * w)
        const y = Math.floor(noise(seed, id, 1) * h)
        // 近处的是十字雪花,中层偶尔两格大,远处一格。
        // 用 1 像素粗的横线画(比填方块省一半字符);back 是画完一片后回到起点的位移。
        const [shape, back] = k === 2 ? ['m1 0h1m-2 1h3m-2 1h1', '-2-2'] : k === 1 && i % 3 === 0 ? ['h2m-2 1h2', '-2-1'] : ['h1', '-1 0']
        const [bx, by] = back.match(/-?\d+/g)!.map(Number)
        d += `M${x} ${y}${shape}m${bx}${by - h}${shape}`
      }
      const dur = r1((h / CELL_H / (speed * (g === 0 ? 1 : 0.8))) * TICK_S)
      const s = r1(sway * CELL_W)
      out +=
        `<g><animateTransform attributeName="transform" type="translate" values="${-s} 0;${s} 0;${-s} 0" dur="5.6s" begin="-${g === 0 ? 0 : 2.1}s" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"/>` +
        `<path stroke="#fff"${op < 1 ? ` opacity="${op}"` : ''} d="${d}">` +
        `<animateTransform attributeName="transform" type="translate" values="0 .5;0 ${h + 0.5}" dur="${dur}s" repeatCount="indefinite"/></path></g>`
    }
  }
  return out
}

/** 从 x0 起宽 w 的一段地形:每 2 像素一级台阶,top(全局 x) 给出高度。 */
const strip = (x0: number, w: number, h: number, top: (x: number) => number, fill: string): string => {
  let d = `M0 ${h}`
  let last = h
  let run = 0
  const flush = () => {
    if (run) d += `h${run}`
    run = 0
  }
  for (let x = 0; x < w; x += 2) {
    const y = h - Math.max(0, Math.round(top(x0 + x + 1)))
    if (y !== last) {
      flush()
      d += `v${y - last}`
      last = y
    }
    run += Math.min(2, w - x)
  }
  flush()
  return `<path fill="${fill}" d="${d}V${h}z"/>`
}

/** 展开面板夜景最底下铺一层起伏的雪。 */
export const ground = (w: number, h: number): string =>
  strip(0, w, h, x => 2.5 + 1.2 * Math.sin(x * 0.09) + Math.sin(x * 0.23), LAND)

/** 挂雪的松树,树干底在 (x, y);每层枝叶顶上压一条雪,右半边暗一点。 */
const pine = (x: number, y: number, big: boolean): string => {
  const rows = big ? [1, 3, 5, 3, 5, 7, 5, 7, 9] : [1, 3, 5, 3, 5, 7]
  const snowy = [0, 1, 3, 6]
  const top = y - rows.length - 1
  let green = ''
  let dark = ''
  let snow = ''
  rows.forEach((n, i) => {
    const half = (n - 1) / 2
    const row = `M${x - half} ${top + i}h${n}v1h-${n}z`
    if (snowy.includes(i)) snow += row
    else {
      green += row
      dark += `M${x + 1} ${top + i}h${half}v1h-${half}z`
    }
  })
  return `<path fill="${TRUNK}" d="M${x} ${y - 1}h1v1h-1z"/><path fill="${PINE}" d="${green}"/><path fill="${PINE_DARK}" d="${dark}"/><path fill="${LAND}" d="${snow}"/>`
}

/** 三角波:0→1→0,做山形。 */
const tri = (x: number, period: number) => 1 - Math.abs(((((x % period) + period) % period) / period) * 2 - 1)

/**
 * 平时那一条的雪景,整幅宽 total、高 h,这里只画 [x0, x0+w) 这一段;地形都按整幅的坐标算,相邻两段接得上。
 * seams 是小人之间的空当(整幅坐标),松树和雪堆放在那里,不挡小人。
 * back 垫在小人身后,front 盖在小人前面(近处的大雪花和脚边的雪堆)。
 */
export const backdrop = (x0: number, w: number, total: number, h: number, seams: number[]): { back: string; front: string } => {
  // 整幅两头各 40 像素渐渐收掉,不留硬边。
  const EDGE = 40
  const near = (x: number) => Math.max(0, Math.min(1, x / EDGE, (total - x) / EDGE))
  const ease = (x: number) => near(x) ** 2 * (3 - 2 * near(x))
  const peak = (x: number) => (6 + 9 * tri(x + 13, 62) + 5 * tri(x + 40, 37)) * ease(x)
  const hill = (x: number) => (7.5 + 2.5 * Math.sin(x * 0.045 + 1) + 1.2 * Math.sin(x * 0.13)) * ease(x)
  const land = (x: number) => (3.6 + 0.9 * Math.sin(x * 0.07) + 0.6 * Math.sin(x * 0.19 + 2)) * Math.min(1, near(x) * 2)

  // 天光:上淡下浓的淡蓝;只有两头的淡出段才切成小条。
  let sky = ''
  let from = -1
  for (let x = 0; x <= w; x += 4) {
    const o = x < w ? ease(x0 + x + 2) : 0
    if (o >= 0.99) {
      if (from < 0) from = x
      continue
    }
    if (from >= 0) sky += `<rect x="${from}" width="${x - from}" height="${h}"/>`
    from = -1
    if (o > 0.02) sky += `<rect x="${x}" width="4" height="${h}" opacity="${+o.toFixed(2)}"/>`
  }

  let trees = ''
  let banks = ''
  seams.forEach((s, i) => {
    if (near(s) < 0.6 || s + 16 < x0 || s - 12 > x0 + w) return
    const x = Math.round(s - x0)
    const foot = h - 3
    const kind = noise(5, i)
    trees += pine(x - 4, foot, kind < 0.6) + pine(x + 4, foot + 1, kind >= 0.6)
    if (kind > 0.35) trees += pine(x + 10, foot, false)
    // 脚边的小雪堆:三级台阶,压在树根前面。
    banks += `<path fill="${LAND}" d="M${x - 8} ${h}v-1h3v-1h3v-1h6v1h3v1h4v1z"/>`
  })
  return {
    back:
      `<defs><linearGradient id="sk" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${h}"><stop offset="0" stop-color="${SKY}" stop-opacity=".08"/><stop offset=".5" stop-color="${SKY}" stop-opacity=".85"/><stop offset="1" stop-color="${SKY}"/></linearGradient></defs>` +
      `<g fill="url(#sk)">${sky}</g>` +
      // 远山:先整座白的,再盖一层低一截的蓝灰山体,露出来的就是山顶积雪。
      strip(x0, w, h, peak, PEAK_SNOW) +
      strip(x0, w, h, x => (peak(x) > 13 ? peak(x) - 3 - (Math.round(x / 2) % 2) : peak(x)), PEAK) +
      strip(x0, w, h, hill, HILL) +
      snowfall(w, h, 100 + x0, [0]) +
      trees +
      strip(x0, w, h, x => (land(x) > 0 ? land(x) + 1 : 0), LAND_SHADE) +
      strip(x0, w, h, land, LAND) +
      snowfall(w, h, 300 + x0, [1]),
    front: banks + snowfall(w, h, 500 + x0, [2]),
  }
}

/** 自动 = 12、1、2 月开。 */
export const isWinter = (p: Pick<Prefs, 'season'>, now: number): boolean =>
  p.season === 'winter' || (p.season === 'auto' && [11, 0, 1].includes(new Date(now).getMonth()))
