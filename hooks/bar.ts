// 缓存圆环(画风跟小人、雪人一套)、终端的纯文字进度条,和右上角呼吸发光的 Claude 星芒。
import { AMBER, ICE, RED } from './state'
import type { View } from './state'

// ---------- 缓存圆环 ----------
/** 画框比圆环宽,两侧留给迸出去的粒子;高度 = 窄条高度。 */
export const RING_W = 48
export const RING_H = 30

/** 画法跟小人、雪人一套:1 像素一格、平涂、左上亮右下暗。text 给环里和旁边的字。 */
export type Tone = { hi: string; base: string; lo: string; text: string }
export const TONE: Tone = { hi: '#a9d3ee', base: '#6fafdb', lo: '#4a86b8', text: '#5a9fd0' }
const SOON_TONE: Tone = { hi: '#f6c878', base: AMBER, lo: '#bd7a24', text: AMBER }
const LAST_TONE: Tone = { hi: '#f2877f', base: RED, lo: '#b03a34', text: RED }
const COLD_TONE: Tone = { hi: '#d3e8f6', base: '#a9cfe8', lo: ICE, text: ICE }
const SNOW = '#ffffff'
const SNOW_EDGE = '#bfd8ea'
/** 飘雪的三种颜色(同 winter.ts)。 */
const FLAKES = ['#86b4d8', '#a6c8e0', '#c6dbea']

/** 固定的伪随机(0~1):同一格每次重绘都一样,图案不会乱跳。 */
const noise = (c: number, r: number, k = 0): number => {
  const n = Math.sin(c * 127.1 + r * 311.7 + k * 74.7) * 43758.5453
  return n - Math.floor(n)
}
/** 按颜色收集方块,最后每种颜色只出一条 path,省字符。 */
const ink = () => {
  const m = new Map<string, string>()
  return {
    add: (key: string, x: number, y: number, w: number, h = w) => m.set(key, `${m.get(key) ?? ''}M${x} ${y}h${w}v${h}h-${w}z`),
    out: (attr = (key: string) => `fill="${key}"`, inner = (_: string) => '') => [...m].map(([k, d]) => `<path ${attr(k)} d="${d}">${inner(k)}</path>`).join(''),
  }
}
/** 3×5 像素数字,每行 3 位。 */
const GLYPH = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71122', '75757', '75717']

/** 环 3 像素粗;圆心压低 1 像素,顶上留给积雪。 */
const R0 = 9.4
const R1 = 12.6
const CX = RING_W / 2
const CY = 16
/** 从 12 点钟方向顺时针转了几圈(0~1)。 */
const turnOf = (x: number, y: number) => (Math.atan2(x, -y) / (Math.PI * 2) + 1) % 1

/** 环顶上堆的雪:跟地上的积雪一样,白色,顶上一道淡蓝边。 */
const cap = (): string => {
  const s = ink()
  const deep = [1, 2, 2, 3, 3, 4, 3, 3, 4, 3, 3, 2, 2, 1]
  deep.forEach((h, i) => {
    const x = i - 7
    const top = Math.round(CY - Math.sqrt(R1 * R1 - (x + 0.5) ** 2)) - (h > 1 ? 2 : 1)
    s.add(SNOW_EDGE, CX + x, top, 1)
    s.add(SNOW, CX + x, top + 1, 1, h)
  })
  return s.out()
}

/** 从亮弧上飘出去的雪花:近处十字、远处小点,匀速散开、慢慢淡掉。 */
const flakes = (f: number, busy: boolean, hot: boolean, t: Tone): string => {
  const n = 9, dur = busy ? 1.8 : hot ? 2.2 : 3.6
  let out = ''
  for (let i = 0; i < n; i++) {
    const a = (i % 3 < 2 && !busy ? f - noise(i, 1) * Math.min(0.1, f) : ((i + noise(i, 2)) / n) * f) * Math.PI * 2
    const dx = Math.sin(a), dy = -Math.cos(a)
    const x = Math.round(CX + dx * R1), y = Math.round(CY + dy * R1)
    const shape = i % 3 === 0 ? 'm1 0h1v1h1v1h-1v1h-1v-1h-1v-1h1z' : i % 3 === 1 ? 'h2v2h-2z' : 'h1v1h-1z'
    const vx = Math.round(dx * 11 + (Math.abs(dx) < 0.5 ? (noise(i, 4) < 0.5 ? -12 : 12) : 0)), vy = Math.round(dy * 5 + 3)
    const time = `dur="${dur}s" begin="-${((i / n) * dur).toFixed(2)}s" repeatCount="indefinite"`
    out += `<path fill="${i % 2 ? t.hi : FLAKES[i % 3]}" d="M${x} ${y}${shape}"><animateTransform attributeName="transform" type="translate" values="0 0;${vx} ${vy}" ${time}/><animate attributeName="opacity" values="0;1;.9;0" keyTimes="0;.15;.6;1" ${time}/></path>`
  }
  return out
}

const digits = (mins: number, fill: string): string => {
  const s = String(Math.min(99, mins))
  const left = CX - (s.length * 4 - 1)
  let d = ''
  ;[...s].forEach((ch, q) => [...GLYPH[+ch]!].forEach((row, y) => {
    for (let b = 0; b < 3; b++) if ((+row >> (2 - b)) & 1) d += `M${left + q * 8 + b * 2} ${CY - 5 + y * 2}h2v2h-2z`
  }))
  return `<path fill="${fill}" d="${d}"/>`
}
/** 中间的一片大雪花(忙碌和过期时没有倒计时)。 */
const bigFlake = (fill: string): string => {
  const d = [[-1, -6, 2, 12], [-6, -1, 12, 2], [-4, -4, 2, 2], [2, -4, 2, 2], [-4, 2, 2, 2], [2, 2, 2, 2]]
    .map(([x, y, w, h]) => `M${CX + x!} ${CY + y!}h${w}v${h}h-${w}z`).join('')
  return `<path fill="${fill}" d="${d}"/>`
}

/** 圆环本体。f = 亮到几圈;弧尾最后一小截断成几块。 */
const band = (f: number, t: Tone): string => {
  const lit = ink(), dim = ink()
  const n = Math.ceil(R1)
  for (let j = -n; j < n; j++)
    for (let i = -n; i < n; i++) {
      const cx = i + 0.5, cy = j + 0.5, d = Math.hypot(cx, cy)
      if (d < R0 || d > R1) continue
      const a = turnOf(cx, cy)
      const gap = f < 1 && f - a < 0.09 && Math.floor((f - a) * 2 * Math.PI * 11) % 3 === 2
      if (a >= f || gap) { dim.add('#a6c8e0', CX + i, CY + j, 1); continue }
      const side = (cx + cy) / d
      const col = d > R1 - 1.2 && side > 0.5 ? t.lo : d > R1 - 1.2 && side < -0.5 ? t.hi : d < R0 + 1 && side < -0.9 ? t.lo : t.base
      lit.add(col, CX + i, CY + j, 1)
    }
  return dim.out(k => `fill="${k}" opacity=".38"`) + lit.out()
}

/**
 * 缓存圆环,画风跟小人一致。亮弧 = 还剩多少(从 12 点顺时针),环里写分钟,小雪花从弧上飘出去。
 * 忙碌:整圈亮,中间大雪花慢慢闪;快过期琥珀、最后一分钟红;过期整圈冻成冰蓝,不动。winter = 环顶堆雪。
 */
export const ringSvg = (v: View, winter = false): string => {
  let g = ''
  if (v.mood === 'cold') g = band(1, COLD_TONE) + bigFlake(ICE)
  else if (v.mood === 'hello') g = band(0, TONE)
  else if (v.mood === 'busy')
    g = band(1, TONE) + `<g>${bigFlake(TONE.text)}<animate attributeName="opacity" values="1;.45;1" dur="1.8s" repeatCount="indefinite"/></g>` + flakes(1, true, false, TONE)
  else {
    const hot = v.mood === 'soon'
    const t = !hot ? TONE : v.leftMs <= 60_000 ? LAST_TONE : SOON_TONE
    // 环顶的雪会盖住最开头一小段,快过期时至少露出一截
    const f = Math.max(winter ? 0.16 : 0.05, Math.min(1, v.leftMs / v.ttlMs))
    g = band(f, t) + digits(Math.max(1, Math.ceil(v.leftMs / 60_000)), t.text) + flakes(f, false, hot, t)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RING_W} ${RING_H}" width="${RING_W}" height="${RING_H}" shape-rendering="crispEdges">${g}${winter ? cap() : ''}</svg>`
}

export const textBar = (v: View, cells = 10): string => {
  if (v.mood === 'cold') return '·'.repeat(cells)
  const n = v.mood === 'busy' ? cells : Math.round(Math.max(0, Math.min(1, v.leftMs / v.ttlMs)) * cells)
  return '▰'.repeat(n) + '▱'.repeat(cells - n)
}

// ---------- 右上角的 Claude 星芒 ----------
/** Claude 官方星芒(viewBox 0 0 100 100);颜色跟圆环一套冰蓝。 */
export const SPARK_D = 'm19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z'
/** 星芒本体 18px;画框四周各留 30% 给光晕,整张图 = 18 × 1.6。 */
export const SPARK_PAD = 30
export const SPARK_PX = Math.round(18 * (100 + SPARK_PAD * 2) / 100)
/** 呼吸:4.8 秒一次,缓入缓出。 */
export const BREATH = `dur="4.8s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"`
/**
 * 静态星芒 + 贴着枝干的外发光(像抠图后加外发光):同一条轮廓叠 7 层描边,越宽越淡,
 * 叠起来就是顺着枝干的柔光;整组透明度呼吸,本体颜色不变。
 * 不用 filter/clipPath(桌面版对 clipPath 会整条拒收,模糊滤镜未验证)。
 */
export const GLOW: [number, number][] = [[34, 0.035], [28, 0.05], [22, 0.07], [17, 0.1], [12, 0.14], [8, 0.2], [4, 0.28]]
export const sparkSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-SPARK_PAD} ${-SPARK_PAD} ${100 + SPARK_PAD * 2} ${100 + SPARK_PAD * 2}" width="${SPARK_PX}" height="${SPARK_PX}">` +
  `<g opacity=".1"><animate attributeName="opacity" values=".08;.5;.08" ${BREATH}/>` +
  GLOW.map(([w, o]) => `<path d="${SPARK_D}" fill="none" stroke="${TONE.base}" stroke-width="${w}" stroke-linejoin="round" opacity="${o}"/>`).join('') +
  `</g><path fill="${TONE.text}" d="${SPARK_D}"/></svg>`
