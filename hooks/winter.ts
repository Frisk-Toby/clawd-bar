// 冬季主题:背景透明,只有三层飘雪、脚下一层堆起来的雪,和几只带脸的雪花精灵。不画天空和远景(有底色就有边界,融不进窄条)。
// 三层雪的速度和摆幅取自 Claude Code 2.1.352 自带的「Winter 2026」季节(/buddy),雪量加大;动画用 SMIL。
import type { Prefs } from '../types'

const CELL_W = 2
const CELL_H = 4
/** 原版每 80ms 走一格节拍。 */
const TICK_S = 0.08

// 插件读不到深浅主题:雪花用浅冰蓝,浅底深底都看得见;积雪是白的,顶上描一道淡蓝边。
const LAND = '#ffffff'
const LAND_EDGE = '#bfd8ea'

/** 远、中、近三层雪:每 100 平方像素几片、速度(行/拍)、左右摆幅(列)、颜色。 */
const LAYERS = [
  { per: 0.8, speed: 0.12, sway: 0.6, color: '#c6dbea' },
  { per: 0.5, speed: 0.2, sway: 1.2, color: '#a6c8e0' },
  { per: 0.13, speed: 0.32, sway: 2, color: '#86b4d8' },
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
    const { per, speed, sway, color } = LAYERS[k]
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
        `<path stroke="${color}" d="${d}">` +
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

/** 一层积雪:白色,顶上一道淡蓝边。 */
const pile = (x0: number, w: number, h: number, top: (x: number) => number): string =>
  strip(x0, w, h, x => (top(x) >= 0.5 ? top(x) + 1 : 0), LAND_EDGE) + strip(x0, w, h, top, LAND)

/** 展开面板夜景最底下铺一层起伏的雪。 */
export const ground = (w: number, h: number): string =>
  pile(0, w, h, x => 2 + 1.2 * Math.sin(x * 0.09) + Math.sin(x * 0.23))

/** 雪花精灵:六角雪花,中间一张小圆脸。 */
const SPRITE = [
  '......a......',
  '..a..aaa..a..',
  '.aa...a...aa.',
  '...a.bbb.a...',
  '....bbbbb....',
  '.a.bkbbbkb.a.',
  'aaabkbbbkbaaa',
  '.a.bpbkbpb.a.',
  '....bbbbb....',
  '...a.bbb.a...',
  '.aa...a...aa.',
  '..a..aaa..a..',
  '......a......',
]
const SPRITE_COLOR: Record<string, string> = { a: '#7fb2dc', b: '#d6e9f8', k: '#33475c', p: '#f3b3bd' }
const spritePaths = Object.keys(SPRITE_COLOR).map(c => {
  let d = ''
  SPRITE.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === c) d += `M${x} ${y}h1v1h-1z` }))
  return `<path fill="${SPRITE_COLOR[c]}" d="${d}"/>`
}).join('')

/** 飘在 (x, y) 的一只:慢慢上下浮、轻轻左右晃,隔几秒眨一下眼。 */
const flakeling = (x: number, y: number, n: number): string => {
  const smooth = 'calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"'
  return (
    `<g transform="translate(${x} ${y})"><g><animateTransform attributeName="transform" type="translate" values="0 0;0 4;0 0" dur="${r1(3.4 + n * 0.5)}s" ${smooth}/>` +
    `<g><animateTransform attributeName="transform" type="translate" values="-1.5 0;1.5 0;-1.5 0" dur="${r1(4.6 + n * 0.7)}s" ${smooth}/>${spritePaths}` +
    `<path fill="${SPRITE_COLOR.b}" opacity="0" d="M4 5h1v1h-1zm4 0h1v1h-1z"><animate attributeName="opacity" calcMode="discrete" values="0;1;0" keyTimes="0;.94;.98" dur="${r1(3.8 + n * 0.6)}s" repeatCount="indefinite"/></path></g></g></g>`
  )
}

/**
 * 平时那一条的冬景,整幅宽 total、高 h,这里只画 [x0, x0+w) 这一段;积雪按整幅的坐标算,相邻两段接得上。
 * seams 是小人之间的空当(整幅坐标):雪在那里堆得高一些,隔两个空当飘一只雪花精灵。
 * back 垫在小人身后,front 盖在小人前面(只有脚边薄薄一层雪;雪花不往脸上落)。
 */
export const backdrop = (x0: number, w: number, total: number, h: number, seams: number[]): { back: string; front: string } => {
  // 两头的积雪慢慢变薄到没有,不留边界。
  const near = (x: number) => Math.max(0, Math.min(1, x / 40, (total - x) / 24))
  const mound = (x: number) => seams.reduce((m, s, i) => Math.max(m, (2 + 2 * noise(5, i)) * Math.exp(-(((x - s) / (8 + 5 * noise(6, i))) ** 2))), 0)
  const land = (x: number) => (1.7 + 0.5 * Math.sin(x * 0.11) + 0.4 * Math.sin(x * 0.27 + 2) + mound(x)) * near(x)
  let friends = ''
  seams.forEach((s, i) => {
    // 每只整个画在空当右边那一段里,不会被段边切开。
    if (i % 3 !== 1 || s < x0 || s >= x0 + w || s + 18 > total) return
    friends += flakeling(Math.round(s - x0) + 2, 1 + (i % 2) * 3, i % 4)
  })
  return {
    back: snowfall(w, h, 100 + x0) + pile(x0, w, h, land) + friends,
    front: strip(x0, w, h, x => (0.9 + 0.7 * Math.sin(x * 0.21)) * near(x), LAND),
  }
}

/** 自动 = 12、1、2 月开。 */
export const isWinter = (p: Pick<Prefs, 'season'>, now: number): boolean =>
  p.season === 'winter' || (p.season === 'auto' && [11, 0, 1].includes(new Date(now).getMonth()))
