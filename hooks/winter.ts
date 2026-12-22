// 冬季主题:照 Claude Code 新版自带的「Winter 2026」季节(/buddy 收藏页)移植。
// 三层飘雪的比例、速度、摆幅,极光的起伏公式,都取自 2.1.352 内嵌源码(particles.js / page.js);
// 原版画在终端字符格里,这里一个字符格 = 2×4 像素(和夜景同一套格子),动画改用 SMIL。
import type { Prefs } from '../types'

const CELL_W = 2
const CELL_H = 4
/** 原版每 80ms 走一格节拍。 */
const TICK_S = 0.08

/** 远、中、近三层:占比 45% / 35% / 20%,速度(行/拍)、左右摆幅(列)。 */
const LAYERS = [
  { upTo: 0.45, speed: 0.12, sway: 0.6 },
  { upTo: 0.8, speed: 0.2, sway: 1.2 },
  { upTo: 1, speed: 0.32, sway: 2 },
]
/** 原版用主题的三档文字灰;插件读不到深浅主题,换成浅底深底都看得清的三档冰蓝。 */
const SNOW = ['#a9c6da', '#8fb9d6', '#6fa8d0']
/** 极光从下缘往上:绿 → 青 → 蓝紫 → 紫 → 灰(原版 success / planMode / permission / autoAccept / subtle)。 */
const AURORA = ['#4eba65', '#4eba65', '#48968c', '#b1b9f9', '#af87ff', '#8a857a']

/** 原版的 noise():只由三个数决定的 [0,1) 伪随机。 */
export const noise = (seed: number, a: number, b = 0): number => {
  let h = seed ^ Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const r1 = (v: number) => +v.toFixed(1)

/**
 * 飘雪,画在 w × h(像素)的框里。密度照原版:每 34 个字符格一片。
 * 远处两层是 1 像素小点,落到 horizon 就消失;近处一层是大雪花,落到底。
 */
export const snowfall = (w: number, h: number, seed: number, horizon = h - 4): string => {
  const count = Math.max(1, Math.round((w / CELL_W) * (h / CELL_H) / 34))
  // 同一层再按奇偶分两组,组里共用一条左右摆动(省字符,Svg 总量有上限)。
  const groups = new Map<string, string>()
  for (let i = 0; i < count; i++) {
    const roll = noise(seed, i)
    const k = LAYERS.findIndex(l => roll < l.upTo)
    const near = k === 2
    const depth = near ? h : horizon
    const dur = r1((depth / CELL_H / LAYERS[k].speed) * TICK_S)
    const x = Math.round(noise(seed, i, 2) * (w - 4) + 1)
    // 近处:'*' 和水滴星交替,画成十字 / 叉形雪花;远处一个点。
    const d = !near ? 'h1v1h-1z' : i % 4 ? 'm1 0h1v3h-1zm-1 1h3v1h-3z' : 'h1v1h-1zm2 0h1v1h-1zm-1 1h1v1h-1zm-1 1h1v1h-1zm2 0h1v1h-1z'
    const key = `${k}${i % 2}`
    groups.set(key, (groups.get(key) ?? '') +
      `<path d="M${x} -3${d}"><animateTransform attributeName="transform" type="translate" values="0 0;0 ${depth + 3}" dur="${dur}s" begin="-${r1(noise(seed, i, 1) * dur)}s" repeatCount="indefinite"/></path>`)
  }
  // 左右摆:原版 sin(tick × 0.09),一个来回约 5.6 秒。
  let out = ''
  for (const [key, flakes] of groups) {
    const s = r1(LAYERS[+key[0]].sway * CELL_W)
    out +=
      `<g fill="${SNOW[+key[0]]}"><animateTransform attributeName="transform" type="translate" values="${-s} 0;${s} 0;${-s} 0" dur="5.6s" begin="-${key[1] === '0' ? 0 : 2.1}s" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1" repeatCount="indefinite"/>${flakes}</g>`
  }
  return out
}

/** 极光:上半边一道光帘,下缘最亮,褶皱和高低按原版公式起伏;取几个时刻做关键帧,来回播。 */
export const aurora = (w: number, h: number, seed: number): string => {
  const step = 5
  const cols = Math.ceil(w / CELL_W)
  const horizon = (h / CELL_H) * 1.1
  const at = (x: number, tick: number) => {
    const fold = 0.5 + 0.3 * Math.sin(x * 0.31 + tick * 0.11) + 0.2 * Math.sin(x * 0.17 - tick * 0.07 + seed)
    const ray = 0.5 + 0.5 * Math.sin(noise(seed, x) * 6.3 + tick * 0.18)
    const hem = horizon * (0.42 + 0.12 * Math.sin(x * 0.07 + tick * 0.05) + 0.05 * Math.sin(x * 0.19 - tick * 0.09))
    const tall = fold < 0.2 ? 0 : horizon * (0.1 + 0.26 * fold + 0.1 * ray)
    return { y: Math.round((hem - tall) * CELL_H), h: Math.round(tall * CELL_H) }
  }
  const stops = AURORA.map((c, i) => `<stop offset="${r1(1 - i / (AURORA.length - 1))}" stop-color="${c}" stop-opacity="${r1(0.7 - i * 0.12)}"/>`).reverse().join('')
  let out = `<defs><linearGradient id="au" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient></defs><g fill="url(#au)">`
  for (let x = 0; x < cols; x += step) {
    const f = [0, 14, 28].map(t => at(x, t))
    const loop = (v: number[]) => [...v, v[1], v[0]].join(';')
    out +=
      `<rect x="${x * CELL_W}" width="${step * CELL_W - 1}" y="${f[0].y}" height="${f[0].h}">` +
      `<animate attributeName="y" values="${loop(f.map(q => q.y))}" dur="4.5s" repeatCount="indefinite"/>` +
      `<animate attributeName="height" values="${loop(f.map(q => q.h))}" dur="4.5s" repeatCount="indefinite"/></rect>`
  }
  return out + '</g>'
}

/** 雪地:原版收藏页最底下那一行横线。 */
export const ground = (w: number, h: number): string =>
  `<rect y="${h - 1}" width="${w}" height="1" fill="${SNOW[1]}" opacity=".7"/>`

/** 自动 = 12、1、2 月开。 */
export const isWinter = (p: Pick<Prefs, 'season'>, now: number): boolean =>
  p.season === 'winter' || (p.season === 'auto' && [11, 0, 1].includes(new Date(now).getMonth()))
