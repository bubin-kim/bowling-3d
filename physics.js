// 공과 핀의 물리. 한 번 던질 때마다 새 세계를 만들어 같은 입력이면 같은 결과가 나오게 한다.
import RAPIER from '@dimforge/rapier3d-compat'
import { ALL } from './rules.js?v=6'

export const L = 11, LW = 0.527, GUT = 0.235, R = 0.1085, STEP = 1 / 120
export const VMIN = 4.3, VMAX = 8.6, AMAX = 0.075
export const DECK_END = -L - 1.0
// 1번 핀이 앞, 7~10번이 맨 뒤
export const SPOTS = []
for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) SPOTS.push([(k - row / 2) * 0.3048, -L - row * 0.264])
// 실제 핀의 높이별 지름(인치)
const DIA = [[0, 2.03], [.75, 2.83], [2.25, 3.91], [3.375, 4.51], [4.5, 4.77], [5.875, 4.56], [7.25, 3.7], [8.625, 2.47], [9.375, 1.97], [10, 1.8], [10.875, 1.87], [11.75, 2.09], [12.625, 2.41], [13.5, 2.547]]
export const PIN_H = 15 * 0.0254
export function pinR(h) {
  const y = h / 0.0254
  if (y >= 13.5) return Math.sqrt(Math.max(0, 1.2735 ** 2 - (y - 13.7265) ** 2)) * 0.0254
  let i = 1
  while (DIA[i][0] < y) i++
  const p = DIA[Math.max(0, i - 2)], a = DIA[i - 1], b = DIA[i], q = DIA[Math.min(DIA.length - 1, i + 1)], t = (y - a[0]) / (b[0] - a[0])
  const w = b[0] - a[0], m0 = (b[1] - p[1]) / (b[0] - p[0]) * w, m1 = (q[1] - a[1]) / (q[0] - a[0]) * w
  return ((2 * t ** 3 - 3 * t * t + 1) * a[1] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[1] + (t ** 3 - t * t) * m1) / 2 * 0.0254
}
function hull(h0, h1, n) {
  const pts = []
  for (let i = 0; i <= n; i++) {
    const h = h0 + (h1 - h0) * i / n, r = Math.max(pinR(h), 0.002)
    for (let k = 0; k < 16; k++) pts.push(Math.cos(k * Math.PI / 8) * r, h, Math.sin(k * Math.PI / 8) * r)
  }
  return new Float32Array(pts)
}
const LOW = hull(0, 0.235, 9), HIGH = hull(0.225, PIN_H, 9)

/** 앞쪽 짧은 구간에만 기름이 있다. 그 뒤로는 레인이 공을 붙잡아 조금씩 느려지고, 회전이 걸려 서서히 휜다 */
const hook = (z, s) => s * 1.32 * Math.min(1, Math.max(0, (-z - L * 0.26) / (L * 0.34)))
const DRAG = 0.42, DRIVE = [-4, 12]
export const LB = [8, 10, 12, 14, 16]
/** 공이 핀까지 가는 길 */
export function path({ x, a, v, s }, to = -L + 0.1) {
  const out = [[x, 0]]
  let px = x, z = 0, vx = v * Math.sin(a), vz = -v * Math.cos(a)
  while (z > to && Math.abs(px) < LW) { vx += hook(z, s) * STEP; vz += DRAG * STEP; px += vx * STEP; z += vz * STEP; out.push([px, z]) }
  return out
}
export function solveAngle(shot, target, z) {
  let a = 0
  for (let i = 0; i < 6; i++) {
    const p = path({ ...shot, a }, z), e = p.at(-1)
    if (e[1] > z + 0.1) { a -= Math.sign(e[0]) * 0.01; continue }
    a += (target - e[0]) / -z
  }
  return Math.max(-AMAX, Math.min(AMAX, a))
}

export const ready = () => RAPIER.init()

export class Sim {
  constructor(up, shot) {
    const w = this.w = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
    w.timestep = STEP
    this.up = up; this.t = 0; this.hitAt = 0; this.result = null; this.clear = null; this.done = false; this.gutter = false; this.n = 0; this.hold = 0; this.stomps = 0
    const box = (hx, hy, hz, x, y, z, fr = 0.5, re = 0.2) => w.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(fr).setRestitution(re))
    box(LW, 0.15, (-DECK_END + 6) / 2, 0, -0.15, (DECK_END + 6) / 2)
    const wall = LW + GUT
    for (const s of [-1, 1]) {
      box(GUT / 2, 0.05, (-DECK_END + 0.5) / 2, s * (LW + GUT / 2), -0.21, (DECK_END + 0.5) / 2)
      box(0.1, 0.15, L / 2, s * (wall + 0.1), -0.13, -L / 2)
      box(0.1, 0.8, 1.6, s * (wall + 0.1), 0.3, -L - 1.1, 0.3, 0.45)
    }
    box(1.2, 0.1, 1, 0, -0.65, DECK_END - 0.9, 0.9, 0)
    box(1.2, 1, 0.1, 0, 0.2, DECK_END - 1.3, 0.8, 0.02)
    this.pins = SPOTS.map(([x, z], i) => {
      if (!(up >> i & 1)) return null
      const b = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0, z).setLinearDamping(0.05).setAngularDamping(0.25).setCcdEnabled(true))
      for (const [pts, m] of [[LOW, 1.17], [HIGH, 0.38]]) w.createCollider(RAPIER.ColliderDesc.convexHull(pts).setMass(m).setFriction(0.4).setRestitution(0.5), b)
      return { b, v: { x: 0, y: 0, z: 0 } }
    })
    if (shot) {
      this.shot = shot
      const { x, a, v } = shot
      this.ball = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, R, 0).setLinvel(v * Math.sin(a), 0, -v * Math.cos(a)).setCcdEnabled(true).setCanSleep(false))
      w.createCollider(RAPIER.ColliderDesc.ball(R).setMass(8.6 * (shot.lb ?? 14) / 14).setFriction(0.08).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setRestitution(0.05).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Average), this.ball)
    }
  }
  /** 한 걸음. 부딪힌 세기들을 돌려준다 */
  step() {
    this.t += STEP; this.n++
    const b = this.ball, hits = []
    if (b && !this.clear) {
      const p = b.translation(), v = b.linvel()
      if (p.z > -L + 0.25) {
        if (Math.abs(p.x) > LW) {
          this.gutter = true
          const c = Math.sign(p.x) * (LW + GUT / 2)
          b.setLinvel({ x: v.x * 0.9 + (c - p.x) * 0.6, y: v.y, z: v.z }, true)
        } else if (!this.gutter) b.setLinvel({ x: v.x + hook(p.z, this.shot.s) * STEP, y: v.y, z: v.z + DRAG * STEP }, true)
        b.setAngvel({ x: v.z / R, y: -this.shot.s * 12, z: -v.x / R }, true)
      } else {
        if (!this.hitAt) this.hitAt = this.t
        // 회전이 남은 공은 핀에 맞고도 덜 튕기고 안쪽으로 파고든다
        const s = this.shot.s
        if (!this.gutter && p.y > 0 && p.z > DECK_END) b.setLinvel({ x: v.x + s * DRIVE[0] * STEP, y: v.y, z: v.z - Math.abs(s) * DRIVE[1] * STEP }, true)
      }
    }
    if (this.clear) this.clearStep()
    this.w.step()
    for (const p of this.pins) if (p) {
      const v = p.b.linvel(), d = Math.hypot(v.x - p.v.x, v.y - p.v.y, v.z - p.v.z)
      if (d > 0.7 && !this.clear) hits.push(d)
      p.v = v
    }
    if (!this.result && b && (this.hitAt || this.t > 8)) this.judge()
    return hits
  }
  judge() {
    const since = this.t - (this.hitAt || 0), left = this.pins.some((p) => p && this.standing(p))
    // 남은 핀이 있으면 발을 구를 틈을 준다
    if (since < (this.gutter ? 0.9 : left ? 2.5 : 1.5) || this.t < this.hold) return
    const calm = this.pins.every((p) => {
      if (!p) return true
      const q = p.b.translation(), v = p.b.linvel(), w = p.b.angvel()
      return q.y < -0.1 || Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z) * 0.1 < 0.05
    })
    if (!calm && since < 4.5 + this.stomps * 0.4) return
    let down = 0
    this.pins.forEach((p, i) => { if (p && !this.standing(p)) down |= 1 << i })
    this.result = { down }
  }
  /** 발 구르기: 선 핀이 모두 살짝 흔들리고, 운이 좋으면 하나가 크게 기운다. 같은 seed면 같은 흔들림 */
  stomp(seed) {
    let k = (seed * 48271 + 11) % 2147483647
    const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647
    rnd(); rnd()
    const up = this.pins.filter((p) => p && !p.up && this.standing(p))
    this.stomps++; this.hold = this.t + 0.9
    const lucky = rnd() < 0.07 ? Math.floor(rnd() * up.length) : -1
    up.forEach((p, i) => {
      const a = rnd() * Math.PI * 2, w = i === lucky ? 1.9 : 0.12 + rnd() * 0.22, x = Math.cos(a) * w, z = Math.sin(a) * w
      p.b.setAngvel({ x, y: 0, z }, true); p.b.setLinvel({ x: -z * 0.147, y: 0.02, z: x * 0.147 }, true)
    })
  }
  standing(p) {
    const q = p.b.rotation(), t = p.b.translation()
    return 1 - 2 * (q.x * q.x + q.z * q.z) > 0.88 && t.y > -0.03 && t.y < 0.06
  }
  /** 핀 정리: 선 핀을 들어 올리고, 막대로 쓸고, next에 해당하는 핀을 내려놓는다 */
  startClear(down, next) {
    const keep = this.up & ~down, fresh = next === ALL && keep !== ALL
    this.clear = { t: 0, next, fresh }
    this.bar = this.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 1.2, -L + 0.5))
    this.w.createCollider(RAPIER.ColliderDesc.cuboid(LW + GUT - 0.01, 0.14, 0.03).setFriction(0.2), this.bar)
    if (!fresh) this.pins.forEach((p, i) => { if (p && next >> i & 1) { this.lift(p); p.from = p.b.translation() } })
  }
  lift(p) { p.b.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); p.up = true }
  clearStep() {
    const c = this.clear, UP = 1
    c.t += STEP
    const k = (a, b) => { const t = Math.min(1, Math.max(0, (c.t - a) / (b - a))); return t * t * (3 - 2 * t) }
    const T = c.fresh ? -0.35 : 0
    this.bar.setNextKinematicTranslation({ x: 0, y: 1.2 - 1.03 * k(0.1, 0.5) + 1.03 * k(2.35 + T, 2.8 + T), z: -L + 0.5 - 1.75 * k(0.95 + T, 1.65 + T) + 1.75 * k(1.75 + T, 2.3 + T) })
    if (!c.racked && c.t > 1.75 + T) {
      c.racked = true
      SPOTS.forEach(([x, z], i) => {
        const p = this.pins[i]
        if (p && !(p.up && c.next >> i & 1)) { this.w.removeRigidBody(p.b); this.pins[i] = null }
        if (c.fresh) this.pins[i] = { b: this.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, UP, z)), v: { x: 0, y: 0, z: 0 }, up: true, from: { x, y: UP, z } }
      })
    }
    this.pins.forEach((p, i) => {
      if (!p?.up) return
      const s = SPOTS[i], j = k(1, 2), h = c.fresh ? UP * (1 - k(2.3 + T, 3 + T)) : UP * (k(0.15, 0.8) - k(2.3, 3))
      p.b.setNextKinematicTranslation({ x: p.from.x + (s[0] - p.from.x) * j, y: h, z: p.from.z + (s[1] - p.from.z) * j })
      p.b.setNextKinematicRotation({ x: 0, y: 0, z: 0, w: 1 })
    })
    if (c.t > 3.05 + T) this.done = true
  }
  free() { this.w.free() }
}

const tri = (k) => (Math.random() + Math.random() - 1) * k
/** 손에서 풀리는 회전. set(-1~1)이 고른 스핀이고, 많이 걸수록 손끝 오차도 커진다. 가끔은 크게 엇나간다 */
export const spin = (set = 0) => set * 0.7 + tri(0.32 + Math.abs(set) * 0.15) + (Math.random() < 0.13 ? tri(1.4) : 0)
/** 공 무게가 던지기에 주는 영향. 무거우면 느리고 덜 휘고 겨누기 어렵지만 핀을 밀고 나간다. 가벼우면 그 반대 */
export const heft = (lb) => { const f = (lb - 14) / 6; return { v: 1 - 0.12 * f, s: 1 - 0.35 * f, err: 1 + (f > 0 ? 0.6 : 0.2) * f } }

/** 컴퓨터가 어떻게 던질지 고른다. err는 조준 오차(라디안), rnd는 0~1 */
export function choose(up, err, rnd = Math.random) {
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
  let shot
  if (up === ALL) {
    const side = rnd() < 0.8 ? 1 : -1
    shot = { x: side * (0.12 + rnd() * 0.1), v: 7.2 + rnd() * 0.8, s: -side * 0.25 }
    shot.a = solveAngle(shot, side * (0.06 + 0.17 * Math.abs(shot.s)), -L + 0.14)
  } else {
    const on = SPOTS.filter((_, i) => up >> i & 1), f = on[0], rest = on.slice(1)
    const pull = rest.length ? rest.reduce((n, p) => n + p[0] - f[0], 0) / rest.length : 0
    const t = f[0] - Math.max(-0.05, Math.min(0.05, pull * 0.4)) * (rest.length ? 1 : 0)
    shot = { x: Math.max(-0.35, Math.min(0.35, -f[0] * 0.5)), v: 7.6, s: 0 }
    shot.a = solveAngle(shot, t, f[1] + 0.12)
  }
  shot.a += g() * err
  shot.v += g() * 0.12
  return shot
}
