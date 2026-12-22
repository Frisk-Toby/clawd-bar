import { expect, test } from 'claude-code/testing'
import { COSTUMES } from '../hooks/costumes'
import { SKINS, outlineD } from '../hooks/clawd'
import { SPRITES } from '../hooks/sprites'
import { actorSvg } from '../hooks/crew'
// 轮廓按奇偶规则还原成像素,要和原图一个不差。
const fill = (d: string) => {
  const v: [number, number, number][] = []
  let x = 0, y = 0, sx = 0, sy = 0
  for (const m of d.matchAll(/([Mmhvz])(-?\d+)?(?: (-?\d+))?/g)) {
    const a = Number(m[2]), b = Number(m[3])
    if (m[1] === 'M') { x = sx = a; y = sy = b }
    else if (m[1] === 'm') { x = sx = x + a; y = sy = y + b }
    else if (m[1] === 'h') x += a
    else if (m[1] === 'v') { v.push([x, Math.min(y, y + a), Math.max(y, y + a)]); y += a }
    else { if (y !== sy) v.push([x, Math.min(y, sy), Math.max(y, sy)]); x = sx; y = sy }
  }
  return (px: number, py: number) => v.filter(([vx, a, b]) => vx <= px && a <= py && py < b).length % 2 === 1
}
test('轮廓画法和原图逐像素一致(每段动作抽 4 帧)', () => {
  let n = 0
  for (const s of Object.values(SPRITES)) {
    const f = [...s.base]
    const all = ['', ...s.deltas]
    const step = Math.ceil(all.length / 4)
    for (const [at, delta] of all.entries()) {
      for (const c of delta.split(',')) if (c.length >= 2) f[parseInt(c.slice(0, -1), 36)] = c.slice(-1)
      if (at % step) continue
      for (const col of new Set(f)) {
        if (col === '.') continue
        const runs: [number, number, number][] = []
        f.forEach((c, i) => { if (c === col) runs.push([i % s.w, Math.floor(i / s.w), 1]) })
        const inside = fill(outlineD(runs))
        for (let i = 0; i < f.length; i++) if (inside(i % s.w, Math.floor(i / s.w)) !== (f[i] === col)) throw new Error('mismatch')
        n++
      }
    }
  }
  console.log('@@checked ' + n)
  for (const c of COSTUMES) console.log('@@' + c.name + ' ' + actorSvg({ costume: c, clip: c.clip, skin: SKINS[0], frozen: false }).length)
  expect(n > 300).toBe(true)
})
