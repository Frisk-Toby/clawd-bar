// 缓存圆环(像素方块 + 迸射粒子)、终端的纯文字进度条,和右上角呼吸发光的 Claude 星芒。
import { AMBER, ICE, MUTED, RED } from './state'
import type { View } from './state'

// ---------- 缓存圆环 ----------
/** 画框比圆环宽,两侧留给迸出去的粒子;高度 = 窄条高度。 */
export const RING_W = 48
export const RING_H = 30

/** 一套配色:lo/base/hi 是像素块的三档深浅,spark 是闪动和扫过的亮块,text 给旁边的分钟数。全程不用白色。 */
export type Tone = { lo: string; base: string; hi: string; spark: string; text: string }
export const TONE: Tone = { lo: '#1734d6', base: '#2350ff', hi: '#4a80ff', spark: '#6cc6ff', text: '#4a78ff' }
const SOON_TONE: Tone = { lo: '#c8741f', base: AMBER, hi: '#f3b659', spark: '#ffd98a', text: AMBER }
const LAST_TONE: Tone = { lo: '#b53630', base: RED, hi: '#f07a70', spark: '#ffb0a3', text: RED }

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
/** 一跳一跳的闪动(不渐变,像素味)。 */
const blink = (i: number, dur = 1.8) =>
  `<animate attributeName="opacity" calcMode="discrete" values="${['1;0;1;1', '0;1;1;0', '1;1;0;1'][i % 3]}" dur="${dur}s" repeatCount="indefinite"/>`

/** 3×5 像素数字,每行 3 位。 */
const GLYPH = ['75557', '26227', '71747', '71717', '55711', '74717', '74757', '71122', '75757', '75717']

/** 环的内外半径、迸射粒子数。环几乎顶满窄条高度,中间留给两位像素数字。 */
const R0 = 10.6
const R1 = 13.6
const BURST = 20
const S = 2
const CX = RING_W / 2
const CY = RING_H / 2
/** 从 12 点钟方向顺时针转了几圈(0~1)。 */
const turnOf = (x: number, y: number) => (Math.atan2(x, -y) / (Math.PI * 2) + 1) % 1

/**
 * 缓存圆环:像素方块拼成一圈,亮着的弧 = 还剩多少(从 12 点顺时针),弧尾越来越散;
 * 粒子从亮弧上一阵阵往外迸(先快后慢、一格一格跳、越远越淡),弧尾最密;一道亮光沿弧转圈。
 */
const ring = (frac: number, busy: boolean, hot: boolean, mins: number, t: Tone): string => {
  const lit = ink(), dim = ink(), loose = ink()
  const glow: string[] = Array.from({ length: 12 }, () => '')
  const f = busy ? 1 : Math.max(0.04, frac)
  const n = Math.ceil(R1 / S)
  for (let i = -n; i < n; i++)
    for (let j = -n; j < n; j++) {
      const cx = i * S + S / 2, cy = j * S + S / 2
      const d = Math.hypot(cx, cy)
      if (d < R0 || d > R1) continue
      const x = CX + i * S, y = CY + j * S
      const a = turnOf(cx, cy), k = noise(i, j)
      if (a >= f) {
        dim.add(t.base, x, y, S)
        continue
      }
      const tail = busy ? 0 : Math.max(0, 1 - (f - a) / Math.min(0.28, f * 0.6))
      if (tail > 0 && noise(i, j, 3) < tail * 0.62) { dim.add(t.base, x, y, S); continue }
      const col = (i + j) % 2 ? t.lo : k < 0.3 ? t.spark : t.hi
      if (noise(i, j, 5) < 0.1 + tail * 0.4) loose.add(`${Math.floor(noise(i, j, 7) * 3)}`, x, y, S)
      else lit.add(col, x, y, S)
      glow[Math.floor(a * 12)] += `M${x} ${y}h2v2h-2z`
    }

  const lap = busy ? 1.2 : 3.6
  const arcs = glow.map((d, i) => (d
    ? `<path fill="${t.spark}" opacity="0" d="${d}"><animate attributeName="opacity" calcMode="discrete" values=".95;.5;0;0;0;0;0;0;0;0;0;0" dur="${lap}s" begin="${((i / 12) * lap - lap).toFixed(2)}s" repeatCount="indefinite"/></path>`
    : '')).join('')

  // 迸射:每颗从环外缘沿半径往外冲,上下空间小就少飞一点,左右飞得远。
  const dur = busy ? 1 : hot ? 1.2 : 2
  let sparks = ''
  for (let i = 0; i < BURST; i++) {
    const atTail = !busy && i % 5 < 3
    const a = (atTail ? f - noise(i, 1) * Math.min(0.12, f) : ((i + noise(i, 2)) / BURST) * f) * Math.PI * 2
    const dx = Math.sin(a), dy = -Math.cos(a)
    const size = i % 2 === 0 ? 2 : 1
    const r = R1 - 1
    const x0 = Math.round(CX + dx * r), y0 = Math.round(CY + dy * r)
    // 正上正下没地方飞,往两侧偏;飞出画框的自然被裁掉
    const vx = dx * 13 + (Math.abs(dx) < 0.5 ? (noise(i, 4) < 0.5 ? -10 : 10) : 0), vy = dy * 7
    const hop = [0, 0.45, 0.7, 0.85, 0.95, 1].map(e => {
      const x = Math.round(x0 + vx * e)
      const y = Math.round(y0 + vy * e)
      return `${x - x0} ${y - y0}`
    }).join(';')
    const time = `calcMode="discrete" dur="${dur}s" begin="-${(((i % 4) / 4 + noise(i, 6) * 0.12) * dur).toFixed(2)}s" repeatCount="indefinite"`
    sparks += `<path fill="${i % 2 ? t.spark : t.hi}" opacity="0" d="M${x0} ${y0}h${size}v${size}h-${size}z">` +
      `<animateTransform attributeName="transform" type="translate" values="${hop}" ${time}/>` +
      `<animate attributeName="opacity" values="1;1;.9;.6;.35;0" ${time}/></path>`
  }

  // 中间:剩余分钟;忙碌时没有倒计时,换成一颗一明一暗的像素核。
  let core = ''
  if (!busy) {
    const s = String(Math.min(99, mins))
    const left = CX - (s.length * 4 - 1)
    let d = ''
    ;[...s].forEach((ch, q) => [...GLYPH[+ch]!].forEach((row, y) => {
      for (let b = 0; b < 3; b++) if ((+row >> (2 - b)) & 1) d += `M${left + q * 8 + b * 2} ${CY - 5 + y * 2}h2v2h-2z`
    }))
    core = `<path fill="${t.text}" d="${d}"/>`
  } else {
    const c = (r: number) => `M${CX - r} ${CY - r}h${r * 2}v${r * 2}h-${r * 2}z`
    core = `<path fill="${t.base}" d="${c(2)}"/><path fill="${t.spark}" d="M${CX - 4} ${CY - 1}h2v2h-2zM${CX + 2} ${CY - 1}h2v2h-2zM${CX - 1} ${CY - 4}h2v2h-2zM${CX - 1} ${CY + 2}h2v2h-2z">` +
      `<animate attributeName="opacity" calcMode="discrete" values="1;.4;0;0" dur="${dur}s" repeatCount="indefinite"/></path>`
  }
  return dim.out(k => `fill="${k}" opacity=".24"`) + lit.out() + loose.out(() => `fill="${t.hi}"`, k => blink(+k, busy ? 0.8 : 1.8)) + arcs + core + sparks
}

/** 缓存圆环。忙碌时整圈亮、粒子加速;快过期变琥珀、最后一分钟变红;过期只剩一圈冰蓝残点,不动。 */
export const ringSvg = (v: View): string => {
  let g = ''
  if (v.mood === 'cold' || v.mood === 'hello') {
    const r = 9
    const d = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2
      return `M${Math.round(CX + Math.sin(a) * r) - 1} ${Math.round(CY - Math.cos(a) * r) - 1}h2v2h-2z`
    }).join('')
    g = `<path fill="${v.mood === 'cold' ? ICE : MUTED}" opacity="${v.mood === 'cold' ? 0.8 : 0.4}" d="${d}"/>`
  } else {
    const hot = v.mood === 'soon'
    const t = !hot ? TONE : v.leftMs <= 60_000 ? LAST_TONE : SOON_TONE
    g = ring(Math.min(1, v.leftMs / v.ttlMs), v.mood === 'busy', hot, Math.max(1, Math.ceil(v.leftMs / 60_000)), t)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${RING_W} ${RING_H}" width="${RING_W}" height="${RING_H}" shape-rendering="crispEdges">${g}</svg>`
}

export const textBar = (v: View, cells = 10): string => {
  if (v.mood === 'cold') return '·'.repeat(cells)
  const n = v.mood === 'busy' ? cells : Math.round(Math.max(0, Math.min(1, v.leftMs / v.ttlMs)) * cells)
  return '▰'.repeat(n) + '▱'.repeat(cells - n)
}

// ---------- 右上角的 Claude 星芒 ----------
/** Claude 官方星芒(viewBox 0 0 100 100),官方陶土色。 */
export const SPARK_D = 'm19.6 66.5 19.7-11 .3-1-.3-.5h-1l-3.3-.2-11.2-.3L14 53l-9.5-.5-2.4-.5L0 49l.2-1.5 2-1.3 2.9.2 6.3.5 9.5.6 6.9.4L38 49.1h1.6l.2-.7-.5-.4-.4-.4L29 41l-10.6-7-5.6-4.1-3-2-1.5-2-.6-4.2 2.7-3 3.7.3.9.2 3.7 2.9 8 6.1L37 36l1.5 1.2.6-.4.1-.3-.7-1.1L33 25l-6-10.4-2.7-4.3-.7-2.6c-.3-1-.4-2-.4-3l3-4.2L28 0l4.2.6L33.8 2l2.6 6 4.1 9.3L47 29.9l2 3.8 1 3.4.3 1h.7v-.5l.5-7.2 1-8.7 1-11.2.3-3.2 1.6-3.8 3-2L61 2.6l2 2.9-.3 1.8-1.1 7.7L59 27.1l-1.5 8.2h.9l1-1.1 4.1-5.4 6.9-8.6 3-3.5L77 13l2.3-1.8h4.3l3.1 4.7-1.4 4.9-4.4 5.6-3.7 4.7-5.3 7.1-3.2 5.7.3.4h.7l12-2.6 6.4-1.1 7.6-1.3 3.5 1.6.4 1.6-1.4 3.4-8.2 2-9.6 2-14.3 3.3-.2.1.2.3 6.4.6 2.8.2h6.8l12.6 1 3.3 2 1.9 2.7-.3 2-5.1 2.6-6.8-1.6-16-3.8-5.4-1.3h-.8v.4l4.6 4.5 8.3 7.5L89 80.1l.5 2.4-1.3 2-1.4-.2-9.2-7-3.6-3-8-6.8h-.5v.7l1.8 2.7 9.8 14.7.5 4.5-.7 1.4-2.6 1-2.7-.6-5.8-8-6-9-4.7-8.2-.5.4-2.9 30.2-1.3 1.5-3 1.2-2.5-2-1.4-3 1.4-6.2 1.6-8 1.3-6.4 1.2-7.9.7-2.6v-.2H49L43 72l-9 12.3-7.2 7.6-1.7.7-3-1.5.3-2.8L24 86l10-12.8 6-7.9 4-4.6-.1-.5h-.3L17.2 77.4l-4.7.6-2-2 .2-3 1-1 8-5.5Z'
/** 星芒本体 18px;画框四周各留 30% 给光晕,整张图 = 18 × 1.6。 */
export const SPARK_PAD = 30
export const SPARK_PX = Math.round(18 * (100 + SPARK_PAD * 2) / 100)
/** 呼吸:4.8 秒一次,缓入缓出。 */
export const BREATH = `dur="4.8s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.5;1" keySplines=".45 0 .55 1;.45 0 .55 1"`
/**
 * 静态星芒 + 贴着枝干的外发光(像抠图后加外发光):同一条轮廓叠 7 层描边,越宽越淡,
 * 叠起来就是顺着枝干的柔光;整组透明度呼吸,本体颜色在陶土色和亮一档之间呼吸。
 * 不用 filter/clipPath(桌面版对 clipPath 会整条拒收,模糊滤镜未验证)。
 */
export const GLOW: [number, number][] = [[34, 0.035], [28, 0.05], [22, 0.07], [17, 0.1], [12, 0.14], [8, 0.2], [4, 0.28]]
export const sparkSvg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-SPARK_PAD} ${-SPARK_PAD} ${100 + SPARK_PAD * 2} ${100 + SPARK_PAD * 2}" width="${SPARK_PX}" height="${SPARK_PX}">` +
  `<g opacity=".1"><animate attributeName="opacity" values=".08;.5;.08" ${BREATH}/>` +
  GLOW.map(([w, o]) => `<path d="${SPARK_D}" fill="none" stroke="#e0835f" stroke-width="${w}" stroke-linejoin="round" opacity="${o}"/>`).join('') +
  `</g><path fill="#c96c4f" d="${SPARK_D}"/></svg>`
