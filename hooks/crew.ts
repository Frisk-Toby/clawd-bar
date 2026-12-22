// 窄条左边的一队职业 Clawd:每天洗牌、每分钟挪一格,按宽度和 Svg 预算决定站几只。
import type { Prefs } from '../types'
import { FROST, SKINS, TILE_H, TILE_W, drawSvg, skinById } from './clawd'
import type { Costume, Skin } from './clawd'
import { COSTUMES, PANIC, costumeById } from './costumes'
import { CROP_T, ENTER_MS, PX_PER_COL, RIGHT_PX, SHOW_H } from './state'
import type { View } from './state'
import { backdrop } from './winter'

export const hash = (n: number) => (Math.imul(n | 0, 2654435761) >>> 0)
/** 按种子洗牌。 */
export const shuffle = <T,>(list: T[], seed: number): T[] => {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = hash(seed * 31 + i) % (i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---------- 角色队伍 ----------
export type Actor = {
  costume: Costume
  clip: string
  skin: Skin
  frozen: boolean
  /** 压缩会话时被压扁 / 弹回。 */
  squash?: 'hold' | 'pop'
  /** 在打瞌睡(头顶冒 z)。 */
  sleep?: boolean
  /** 刚被吵醒(头顶感叹号)。 */
  alarm?: boolean
  /** 冬季主题:这只身后那一段背景(从整幅的 x 起,宽 w,整幅宽 total;bleed 是最左那只左边多出来的一截空景,seams 是小人之间空当的位置;单位都是像素格)。 */
  scene?: { x: number; w: number; total: number; bleed: number; seams: number[] }
}

/** 一格像素画显示成多少屏幕像素。 */
const VIEW_H = TILE_H - CROP_T
const SCALE = SHOW_H / VIEW_H
/** 一只在背景格子里占多宽(高个子整只缩小后算)。 */
const spanOf = (c: Costume) => (((c.w ?? TILE_W) + (c.left ?? 0)) * VIEW_H) / (c.rows ?? VIEW_H)
export const showW = (c: Costume) => Math.round(spanOf(c) * SCALE)

/**
 * 整条窄条(角色 + 进度条 + 星芒 + 展开面板的圆点条和夜景)所有 Svg 加起来最多多少字符。
 * 桌面版对一次绘制的总量有上限(实测 47 万能画、81 万整条不画，而且不报错、还会熔断),
 * 所以按字符数封顶：先扣掉固定部件，剩下的给角色，宁可少站几只。
 */
export const SVG_BUDGET = 260_000

/**
 * 从最右边(挨着进度条)往左数,按实际宽度能完整站下的角色;放不下的整个不画,不露半个身子。
 * 同时按 Svg 字符总量封顶(size 给出每只的字符数,budget 是留给角色的字符数)。
 */
export const fitCrew = (all: Actor[], columns: number, right = RIGHT_PX, size?: (a: Actor) => number, budget = SVG_BUDGET): Actor[] => {
  let room = columns * PX_PER_COL - right
  let chars = budget
  const out: Actor[] = []
  for (let i = all.length - 1; i >= 0; i--) {
    room -= showW(all[i].costume)
    if (size) chars -= size(all[i])
    if ((room < 0 || chars < 0) && out.length > 0) break
    out.unshift(all[i])
  }
  return out
}

/**
 * 一队角色,从左到右;最右边一个挨着进度条。顺序每天洗一次,
 * 每 ENTER_MS 整队挪一格,新角色从左边进场。冬季的滑冰和雪人常驻,站在右边;领衔角色固定站在最右。
 */
export const lineup = (v: View, p: Prefs, now: number, n: number, winter = false): Actor[] => {
  const lead = p.lead !== 'auto' ? costumeById(p.lead) : undefined
  const pool = COSTUMES.filter(c => winter || !c.winter)
  const stay = pool.filter(c => c.resident && c !== lead)
  const order = shuffle(pool, Math.floor(now / 86_400_000)).filter(c => c !== lead && !c.resident)
  const step = Math.floor(now / ENTER_MS)
  const take = Math.min(order.length, Math.max(0, n - stay.length - (lead ? 1 : 0)))
  const crew: Costume[] = []
  for (let i = 0; i < take; i++) crew.push(order[(((i - step) % order.length) + order.length) % order.length])
  crew.push(...stay)
  if (lead) crew.push(lead)
  const fixed = p.skin !== 'auto' ? skinById(p.skin) : undefined
  return crew.map((c, i) => ({
    costume: c,
    // 快过期:全员换成慌张动作;已过期:全员冻住、变冰蓝。
    clip: v.mood === 'soon' ? PANIC[(i + step) % PANIC.length] : c.clip,
    skin: v.mood === 'cold' ? FROST : (fixed ?? skinById(c.skin ?? 'clay') ?? SKINS[0]),
    frozen: v.mood === 'cold',
  }))
}

/** 点一下角色时演的招呼动作:挥手(本来就在挥手的换成兴奋);冻住的不理人。 */
export const greetClip = (a: Actor) => (a.frozen ? undefined : a.clip === 'Waving' ? 'Excited' : 'Waving')

/** 整只的显示宽度:冬季时每只连着自己那段背景,首尾相接铺满左侧。 */
export const actorW = (a: Actor) => (a.scene ? Math.round(a.scene.w * SCALE) : showW(a.costume))

/**
 * 冬季背景:把左侧平分给每只角色,各画各的一段,拼起来是连续的一整幅。
 * 不用一张大图垫底:那要 position=absolute 叠放,桌面版收不收没验证过,拒收一次整条就熔断。
 */
/** 最左边至少留这么宽的空景(屏幕像素):宽度估多了,裁掉的只是风景,不会切到小人。 */
const SPARE = 40
export const withScene = (all: Actor[], px: number): Actor[] => {
  // 每段一样宽,按最宽的那只算;站不下就从左边减人。
  const widest = (list: Actor[]) => Math.ceil(Math.max(...list.map(a => spanOf(a.costume))) / 4) * 4
  let crew = all
  while (crew.length > 1 && widest(crew) * SCALE * crew.length > px - SPARE) crew = crew.slice(1)
  // 屏幕宽取 5 的倍数,正好是 4 格,接缝处不会有半个像素。
  const w = Math.max(widest(crew), Math.floor((px - SPARE) / crew.length / 5) * 4)
  // 平分剩下的零头,全给最左边那只当空景,整幅正好铺到头。
  const bleed = Math.max(0, Math.floor(px / 5) * 4 - w * crew.length)
  const total = bleed + w * crew.length
  const seams = [...(bleed > 40 ? [bleed / 2] : []), ...crew.map((_, i) => bleed + i * w), total - 6]
  return crew.map((a, i) => ({ ...a, scene: { x: i === 0 ? 0 : bleed + i * w, w: i === 0 ? w + bleed : w, total, bleed: i === 0 ? bleed : 0, seams } }))
}

export const actorSvg = (a: Actor) => {
  const c = a.costume
  const rows = c.rows ?? VIEW_H
  const left = c.left ?? 0
  const top = TILE_H - rows
  const s = a.scene
  const box = s ? `0 0 ${s.w} ${VIEW_H}` : `${-left} ${top} ${(c.w ?? TILE_W) + left} ${rows}`
  // 只换开头的画框、垫一层背景,角色本体照用 drawSvg 的缓存。
  const raw = bodySvg(a)
  const at = raw.indexOf('>') + 1
  const tag = raw.slice(0, at).replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${box}" width="${actorW(a)}" height="${SHOW_H}"`)
  if (!s) return tag + raw.slice(at)
  const k = VIEW_H / rows
  const tx = s.bleed + (s.w - s.bleed - spanOf(c)) / 2 + left * k
  const { back, front } = backdrop(s.x, s.w, s.total, VIEW_H, s.seams)
  const pos = k === 1 ? `translate(${Math.floor(tx)} ${-top})` : `translate(${tx.toFixed(2)} ${(-top * k).toFixed(2)}) scale(${k.toFixed(4)})`
  return `${tag}${back}<g transform="${pos}">${raw.slice(at, -6)}</g><g pointer-events="none">${front}</g></svg>`
}

const bodySvg = (a: Actor) =>
  drawSvg(a.clip, a.skin, {
    costume: a.costume, box: { w: a.costume.w ?? TILE_W, h: TILE_H }, frozen: a.frozen, snow: a.frozen, greet: greetClip(a),
    squash: a.squash, sleep: a.sleep, alarm: a.alarm,
  })

// ---------- 小动作:压扁、打瞌睡、惊醒 ----------
/** 你多久没说话(且没在干活)开始有人打瞌睡。 */
export const SLEEP_AFTER = 10 * 60_000
/** 之后每隔多久再多睡着一只。 */
export const SLEEP_STEP = 90_000
/** 被吵醒的样子维持多久。 */
export const WAKE_MS = 3_000
/** 睡着的被叫醒后伸个懒腰(客户端原动画 72 帧 = 6 秒);帧多、图大,最多两只伸。 */
export const STRETCH_MS = 6_000
export const STRETCHERS = 2

/** 闲了这么久,该有几只在打瞌睡。 */
export const sleepersAt = (idleMs: number) => (idleMs < SLEEP_AFTER ? 0 : 1 + Math.floor((idleMs - SLEEP_AFTER) / SLEEP_STEP))

export type Antics = { squash?: 'hold' | 'pop'; wake: boolean; sleepers: number; stretch?: number }

/**
 * 把此刻的小动作叠到队伍上。优先级:冻住(缓存过期)> 压扁(压缩中)> 惊醒 > 打瞌睡(从左往右一只只睡着,
 * 睡的换成客户端的瞌睡动作,自带 z)。醒来时原本睡着的先伸懒腰,其余的吓一跳。
 */
export const applyAntics = (crew: Actor[], x: Antics): Actor[] =>
  crew.map((a, i) => {
    if (a.frozen) return a
    if (x.squash) return { ...a, squash: x.squash }
    // 常驻的滑冰和雪人一直演自己的,不睡觉也不受惊。
    if (a.costume.resident) return a
    if (i < Math.min(x.stretch ?? 0, STRETCHERS)) return { ...a, clip: 'Stretching' }
    if (x.wake) return { ...a, clip: 'Excited', alarm: true }
    if (i < x.sleepers) return { ...a, clip: 'Snooze', sleep: true }
    return a
  })

