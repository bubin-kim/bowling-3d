// 볼링장 그리기. 게임 규칙은 모른다.
import * as THREE from 'three'
import { L, LW, GUT, R, SPOTS, PIN_H, DECK_END, pinR, path } from './physics.js'

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const C = { tomato: '#e2452f', cream: '#fff1d6', mustard: '#f2b134', pink: '#f4a79d', wall: '#f7c3b4', cobalt: '#2347d9', ink: '#3a1420', wood: '#e2b071' }
export const BALLS = [['#2347d9', '#7f9bff'], ['#f2b134', '#fff0c0'], ['#17171c', '#e2452f'], ['#f07f9a', '#ffe1e6'], ['#0f8f8a', '#b9fff2']]
const PITCH = 1.95
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647

function canvas(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
function planks(g, w, h, n, seed, marks) {
  const r = rng(seed), cw = w / n
  for (let i = 0; i < n; i++) for (let y = -r() * h * 0.2; y < h;) {
    const len = h * (0.12 + r() * 0.16)
    g.fillStyle = `hsl(${31 + r() * 5} ${58 + r() * 12}% ${64 + r() * 9}%)`
    g.fillRect(i * cw, y, cw + 1, len)
    g.strokeStyle = 'rgba(130,70,20,.09)'; g.lineWidth = 1
    for (let k = 0; k < 3; k++) { const x = (i + r()) * cw; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 3, y + len); g.stroke() }
    g.fillStyle = 'rgba(90,45,10,.28)'; g.fillRect(i * cw, y, cw, 1.5)
    y += len
  }
  g.fillStyle = 'rgba(100,50,10,.2)'
  for (let i = 0; i <= n; i++) g.fillRect(i * cw - 0.6, 0, 1.2, h)
  marks?.(g, w, h)
}
const pinProfile = () => {
  const p = [new THREE.Vector2(0, 0)]
  for (let i = 0; i <= 44; i++) { const h = PIN_H * (i < 30 ? i / 30 * 0.86 : 0.86 + 0.14 * Math.sin((i - 30) / 14 * Math.PI / 2)); p.push(new THREE.Vector2(Math.max(0.0001, pinR(h)), h)) }
  return p
}

export class Scene {
  constructor(el) {
    this.el = el
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1
    el.append(r.domElement)
    const s = this.s = new THREE.Scene()
    s.background = new THREE.Color(C.wall)
    s.environment = this.env(); s.environmentIntensity = 0.55
    this.cam = new THREE.PerspectiveCamera(34, 1, 0.05, 60)
    this.eye = new THREE.Vector3(0, 1.35, 3.3); this.look = new THREE.Vector3(0, 0.1, -6)
    this.mode = 'home'; this.time = 0; this.fly = 0; this.lit = 0; this.off = { x: 0, y: 0 }
    s.add(new THREE.HemisphereLight('#fff6ea', '#c98a6a', 1.25))
    const sun = new THREE.DirectionalLight('#fff3dc', 2)
    sun.position.set(1.6, 7, 1.5); sun.target.position.set(0, 0, -5.4)
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01
    Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 8, bottom: -8, near: 1, far: 16 })
    s.add(sun, sun.target)
    const spot = new THREE.PointLight('#fff2d8', 5, 4, 1.6); spot.position.set(0, 0.75, -L + 0.35); s.add(spot)
    this.building(); this.players()
    new ResizeObserver(() => this.resize()).observe(el)
    this.resize()
  }
  env() {
    const e = new THREE.Scene(), g = new THREE.PMREMGenerator(this.r)
    e.background = new THREE.Color('#caa08e')
    const add = (w, h, x, y, z, c, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m) }
    for (const x of [-3, 0, 3]) add(0.7, 9, x, 5, 0, '#ffffff', 6)
    add(14, 3, 0, 2, -8, C.tomato, 1); add(14, 5, 0, -4, 0, C.wood, 0.8)
    return g.fromScene(e, 0.03).texture
  }
  mesh(geo, mat, x = 0, y = 0, z = 0, cast = false) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; this.s.add(m); return m
  }
  building() {
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), std = (color, roughness = 0.6, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o })
    const len = -DECK_END
    const laneTex = canvas(1024, 4096, (g, w, h) => planks(g, w, h, 39, 77, (g) => {
      const Y = (z) => h * (1 + z / len), X = (x) => w * (0.5 + x / (2 * LW))
      g.fillStyle = C.ink
      for (let k = -3; k <= 3; k++) { const x = X(k * 0.135), y = Y(-3.6 + Math.abs(k) * 0.26); g.beginPath(); g.moveTo(x, y - 75); g.lineTo(x + 22, y + 22); g.lineTo(x, y + 2); g.lineTo(x - 22, y + 22); g.fill() }
      for (const k of [-4, -3, -2, 2, 3, 4]) { g.beginPath(); g.ellipse(X(k * 0.1), Y(-1.7), 7, 15, 0, 0, 7); g.fill() }
      g.fillRect(0, h - 14, w, 14)
      g.fillStyle = 'rgba(58,20,32,.35)'; for (const [x, z] of SPOTS) { g.beginPath(); g.ellipse(X(x), Y(z), 20, 12, 0, 0, 7); g.fill() }
    }))
    const lane = std('#ffffff', 0.22, { map: laneTex, transparent: true, opacity: 0.8, envMapIntensity: 0.7 })
    const cap = std('#fff', 0.4, { map: canvas(256, 64, (g, w, h) => { g.fillStyle = '#fbdcc8'; g.fillRect(0, 0, w, h); for (const [x, c] of [[92, C.tomato], [118, C.mustard], [144, C.cobalt]]) { g.fillStyle = c; g.fillRect(x, 0, 20, h) } }) })
    const curtain = new THREE.MeshBasicMaterial({ map: canvas(512, 512, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0.25, '#3a1026'); q.addColorStop(0.62, '#8e1f2c'); q.addColorStop(1, '#4a1424'); g.fillStyle = q; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 26; i++) { const p = g.createLinearGradient(i * w / 26, 0, (i + 1) * w / 26, 0); p.addColorStop(0, 'rgba(20,0,10,.45)'); p.addColorStop(0.5, 'rgba(255,170,130,.12)'); p.addColorStop(1, 'rgba(20,0,10,.45)'); g.fillStyle = p; g.fillRect(i * w / 26, 0, w / 26 + 1, h) }
    }), toneMapped: false })
    const gut = std('#7a4032', 0.4), dark = std('#4a1a26', 0.9)
    for (let i = -3; i <= 3; i++) {
      const x = i * PITCH
      const top = this.mesh(new THREE.PlaneGeometry(LW * 2, len).rotateX(-Math.PI / 2), lane, x, 0, -len / 2)
      top.receiveShadow = !i
      for (const s of [-1, 1]) {
        this.mesh(box(0.012, 0.16, len), std('#a8683a'), x + s * (LW - 0.006), -0.081, -len / 2)
        this.mesh(new THREE.CylinderGeometry(GUT / 2, GUT / 2, len + 1, 14, 1, true, 0, Math.PI * 2).rotateX(Math.PI / 2), gut, x + s * (LW + GUT / 2), -0.045, -len / 2 - 0.5).material.side = THREE.BackSide
        this.mesh(box(0.03, 0.9, 2.4), std(C.tomato, 0.5), x + s * (LW + GUT + 0.02), 0.3, -L - 1.1)
      }
      const c = PITCH - 2 * (LW + GUT)
      this.mesh(box(c, 0.1, L), cap, x + PITCH / 2, -0.03, -L / 2)
      this.mesh(box(PITCH, 0.6, 0.02), dark, x, -0.3, DECK_END)
      this.mesh(new THREE.PlaneGeometry(PITCH, 1.6), curtain, x, 0.3, DECK_END - 1.07)
      this.mesh(box(c, 1.4, 0.1), std(C.cream), x + PITCH / 2, 0.2, -L + 0.12)
    }
    // 어프로치
    const at = canvas(2048, 1024, (g, w, h) => planks(g, w, h, 70, 5, (g) => { g.fillStyle = 'rgba(255,240,215,.35)'; g.fillRect(0, 0, w, h) }))
    this.mesh(new THREE.PlaneGeometry(PITCH * 7, 7).rotateX(-Math.PI / 2), std('#fff', 0.3, { map: at }), 0, 0.001, 3.5)
    this.mesh(new THREE.PlaneGeometry(PITCH * 7, 0.035).rotateX(-Math.PI / 2), std(C.ink), 0, 0.003, 0)
    // 벽화
    const H = 3, W = PITCH * 7, mural = canvas(4096, 900, (g, w, h) => {
      g.fillStyle = C.tomato; g.fillRect(0, 0, w, h)
      const u = w / 7
      for (const i of [0, 2, 4, 6, 1, 3, 5]) {
        const cx = (i + 0.5) * u, big = i % 2 === 1
        for (const [rr, c] of big ? [[0.98, C.cream], [0.84, C.mustard], [0.7, C.pink], [0.56, C.cobalt], [0.42, C.cream], [0.28, C.tomato]] : [[0.5, C.pink], [0.38, C.tomato], [0.26, C.mustard]]) { g.fillStyle = c; g.beginPath(); g.arc(cx, h, rr * u * (big ? 1.06 : 1), Math.PI, 0); g.fill() }
        if (!big) { g.fillStyle = C.cream; for (const [x, y, q] of [[-0.1, 0.2, 13], [0.14, 0.12, 9], [0, 0.34, 7]]) { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, m = k % 2 ? q * 0.45 : q * 3; g.lineTo(cx + x * u + Math.sin(a) * m, y * h + Math.cos(a) * m) } g.fill() } }
      }
      const top = g.createLinearGradient(0, 0, 0, h); top.addColorStop(0, 'rgba(70,5,25,.38)'); top.addColorStop(0.45, 'rgba(70,5,25,0)'); top.addColorStop(0.8, 'rgba(255,225,150,0)'); top.addColorStop(1, 'rgba(255,225,150,.35)'); g.fillStyle = top; g.fillRect(0, 0, w, h)
    })
    // 레인에 비치는 벽화는 위로 갈수록 벽 색에 녹아든다
    const soft = canvas(4096, 900, (g, w, h) => { g.drawImage(mural.image, 0, 0); const q = g.createLinearGradient(0, 0, 0, h * 0.75); q.addColorStop(0.05, C.wall); q.addColorStop(1, C.wall + '00'); g.fillStyle = q; g.fillRect(0, 0, w, h) })
    const mm = new THREE.MeshBasicMaterial({ map: mural, toneMapped: false }), y0 = 0.66, mz = -L + 0.42
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mm); wall.position.set(0, y0 + H / 2, mz); this.s.add(wall)
    const ref = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: soft, toneMapped: false })); ref.scale.y = -1; ref.position.set(0, -y0 - H / 2, mz); this.s.add(ref)
    // 벽화 아래 전구 띠
    this.mesh(box(W, 0.15, 0.08), std(C.ink, 0.5), 0, y0 - 0.02, mz + 0.03)
    const n = 7 * 13, M = new THREE.Matrix4(), bulb = () => new THREE.InstancedMesh(new THREE.SphereGeometry(0.027, 14, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), n)
    this.bulbs = [bulb(), bulb()]
    this.bulbs.forEach((b, k) => { for (let i = 0; i < n; i++) b.setMatrixAt(i, M.makeTranslation((i - (n - 1) / 2) * W / n, (y0 - 0.02) * (k ? -1 : 1), mz + 0.085)); b.frustumCulled = false; this.s.add(b) })
    this.glow(0)
    // 볼 리턴
    const body = new THREE.CapsuleGeometry(0.17, 1.15, 10, 24).rotateX(Math.PI / 2).scale(1, 0.62, 1), rail = new THREE.CapsuleGeometry(0.012, 1.1, 4, 10).rotateX(Math.PI / 2)
    const chrome = std('#ffe9c9', 0.15, { metalness: 0.9 })
    this.rack = []
    for (const [q, s] of [-1.5, -0.5, 0.5, 1.5].entries()) {
      const x = s * PITCH
      this.mesh(body, std(C.tomato, 0.28), x, 0.09, -1.35, true)
      this.mesh(body.clone().scale(1.03, 0.35, 0.96), std(C.cream, 0.35), x, 0.075, -1.35)
      for (const d of [-0.075, 0.075]) this.mesh(rail, chrome, x + d, 0.21, -1.35, true)
      for (let k = 0; k < 4; k++) if ((k + q) % 3 || q === 2) this.rack.push([x, 0.285, -1.72 + k * 0.235, (k + q * 2) % 5])
    }
    // 천장과 옆벽
    this.mesh(box(W, 0.1, 22), std('#fbd3c4', 0.9), 0, 3.75, -1)
    for (const x of [-PITCH * 2, -PITCH, 0, PITCH, PITCH * 2]) { const m = new THREE.Mesh(box(0.16, 0.04, 14), new THREE.MeshBasicMaterial({ color: '#fffaf0' })); m.position.set(x, 3.68, -3); this.s.add(m) }
    for (const s of [-1, 1]) { this.mesh(box(0.1, 4, 22), std(C.wall, 0.9), s * W / 2, 1.8, -1); this.mesh(box(0.12, 0.25, 22), std(C.mustard, 0.8), s * W / 2, 1.5, -1) }
  }
  players() {
    const tex = canvas(8, 512, (g, w, h) => {
      const b = (a, c, col) => { g.fillStyle = col; g.fillRect(0, h * (1 - c), w, h * (c - a)) }
      b(0, 1, '#fffaf0'); b(0, 0.035, '#d8c8ae'); b(0.655, 0.69, C.tomato); b(0.725, 0.76, C.tomato)
    })
    const geo = new THREE.LatheGeometry(pinProfile(), 28), p = geo.attributes.position, uv = geo.attributes.uv
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5, p.getY(i) / PIN_H)
    const mat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12 })
    // 거울상은 레인 아래에 뒤집어 놓은 같은 물체다
    this.mirror = new THREE.Group(); this.mirror.scale.y = -1; this.s.add(this.mirror)
    this.pins = SPOTS.map(() => { const m = this.mesh(geo, mat, 0, 0, 0, true), q = new THREE.Mesh(geo, mat); this.mirror.add(q); return [m, q] })
    const stat = new THREE.InstancedMesh(geo, mat, 60), rs = stat.clone(), M = new THREE.Matrix4()
    let n = 0
    for (const i of [-3, -2, -1, 1, 2, 3]) for (const [x, z] of SPOTS) { M.makeTranslation(x + i * PITCH, 0, z); stat.setMatrixAt(n, M); rs.setMatrixAt(n++, M) }
    stat.frustumCulled = rs.frustumCulled = false
    this.s.add(stat); this.mirror.add(rs)
    const bg = new THREE.SphereGeometry(R, 48, 32)
    this.ballMat = new THREE.MeshPhysicalMaterial({ roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 })
    this.ball = [this.mesh(bg, this.ballMat, 0, R, 0, true), new THREE.Mesh(bg, this.ballMat)]
    this.mirror.add(this.ball[1])
    this.skins = BALLS.map(([a, b], i) => canvas(1024, 512, (g, w, h) => {
      const r = rng(31 + i * 7)
      g.fillStyle = a; g.fillRect(0, 0, w, h); g.lineCap = 'round'
      for (let k = 0; k < 26; k++) {
        g.strokeStyle = b; g.globalAlpha = 0.08 + r() * 0.3; g.lineWidth = 6 + r() * 34; g.beginPath()
        let x = r() * w, y = h * (0.1 + r() * 0.8); g.moveTo(x, y)
        g.bezierCurveTo(x + r() * 300 - 150, y + r() * 160 - 80, x + r() * 400 - 200, y + r() * 200 - 100, x + r() * 500 - 250, y + r() * 200 - 100); g.stroke()
      }
      g.globalAlpha = 1; g.fillStyle = '#1a0a10'
      for (const [x, y] of [[0.24, 0.36], [0.285, 0.36], [0.262, 0.5]]) { g.beginPath(); g.ellipse(w * x, h * y, 15, 17, 0, 0, 7); g.fill() }
    }))
    this.setBall(0)
    for (const [x, y, z, i] of this.rack) { const m = this.mesh(bg, new THREE.MeshPhysicalMaterial({ map: this.skins[i], roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }), x, y, z, true); m.rotation.set(i * 1.3, i * 2.1, 0.4) }
    // 바닥에 닿는 부드러운 그림자
    const blob = canvas(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 6, 64, 64, 62); q.addColorStop(0, 'rgba(60,18,20,.62)'); q.addColorStop(0.45, 'rgba(60,18,20,.25)'); q.addColorStop(1, 'rgba(60,18,20,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128) })
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false }), 11)
    this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.s.add(this.blobs)
    this.bar = this.mesh(new THREE.BoxGeometry((LW + GUT) * 2 - 0.03, 0.28, 0.05), new THREE.MeshStandardMaterial({ color: C.cobalt, roughness: 0.4 }), 0, 5, 0, true)
    // 안내선
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.02, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.cobalt, transparent: true, opacity: 0.85, depthWrite: false }), 40)
    this.dots.frustumCulled = false; this.dots.renderOrder = 2; this.s.add(this.dots)
    // 꽃가루
    this.conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.03), new THREE.MeshBasicMaterial({ side: 2 }), 140)
    this.conf.frustumCulled = false; this.conf.visible = false; this.s.add(this.conf)
    this.bits = []
    for (let i = 0; i < 140; i++) this.conf.setColorAt(i, new THREE.Color([C.cream, C.mustard, C.pink, C.cobalt, C.tomato][i % 5]))
  }
  /** 전구. on이면 달리듯 반짝인다 */
  glow(on) {
    const a = new THREE.Color(on ? '#8a3a1c' : '#ffd98a'), b = new THREE.Color('#fff6d8'), c = new THREE.Color(), step = Math.floor(this.time * 11)
    for (const m of this.bulbs) { for (let i = 0; i < m.count; i++) m.setColorAt(i, c.copy(on ? ((i + step) % 3 ? a : b) : (i % 2 ? a : b))); m.instanceColor.needsUpdate = true }
  }
  shade() {
    const M = new THREE.Matrix4()
    const one = (i, m, r) => { const p = m.position, k = m.visible && p.y > -0.06 && p.y < 0.5 ? r * (1 + p.y * 2) : 0; M.makeScale(k, 1, k).setPosition(p.x, 0.0025, p.z); this.blobs.setMatrixAt(i, M) }
    this.pins.forEach(([m], i) => one(i, m, 0.2)); one(10, { visible: this.ball[0].visible, position: this.ball[0].position.clone().setY(this.ball[0].position.y - R) }, 0.33)
    this.blobs.instanceMatrix.needsUpdate = true
  }
  setBall(i) { this.ballMat.map = this.skins[i % this.skins.length]; this.ballMat.needsUpdate = true }
  put([a, b], p, q) { a.position.copy(p); a.quaternion.copy(q); b.position.copy(p); b.quaternion.copy(q); a.visible = b.visible = true; b.visible = p.y > -0.05 }
  hide([a, b]) { a.visible = b.visible = false }
  /** 던지기 전: up은 서 있는 핀, aim은 { x, a, v, s } */
  still(up, aim, guide) {
    const q = new THREE.Quaternion()
    this.pins.forEach((m, i) => up >> i & 1 ? this.put(m, new THREE.Vector3(SPOTS[i][0], 0, SPOTS[i][1]), q) : this.hide(m))
    this.bar.visible = false
    this.dots.visible = !!(aim && guide)
    if (!aim) return this.hide(this.ball)
    this.put(this.ball, new THREE.Vector3(aim.x, R, 0), q.setFromEuler(new THREE.Euler(-0.5, 0.35, 0)))
    this.ballX = aim.x
    if (!guide) return
    const p = path(aim, -L * 0.74), M = new THREE.Matrix4(), S = new THREE.Vector3()
    for (let i = 0; i < 40; i++) {
      const [x, z] = p[Math.min(p.length - 1, Math.floor((i + 1.2) / 41 * p.length))], k = 1.15 - i / 60
      M.makeScale(k, 1, k * 1.9).setPosition(x, 0.004, z - 0.12); this.dots.setMatrixAt(i, M)
    }
    this.dots.instanceMatrix.needsUpdate = true
  }
  /** 물리 세계의 지금 모습 */
  live(sim) {
    this.dots.visible = false
    this.pins.forEach((m, i) => { const p = sim.pins[i]; p ? this.put(m, p.b.translation(), p.b.rotation()) : this.hide(m) })
    if (sim.ball) { this.put(this.ball, sim.ball.translation(), sim.ball.rotation()); this.ballZ = sim.ball.translation().z }
    this.bar.visible = !!sim.bar
    if (sim.bar) this.bar.position.copy(sim.bar.translation())
  }
  party() {
    if (calm) return
    this.lit = 2.6
    this.conf.visible = true
    this.bits = Array.from({ length: 140 }, () => ({ p: new THREE.Vector3((Math.random() - 0.5) * 3, 1.4 + Math.random() * 1.6, -L + 0.8 + Math.random() * 3), v: Math.random() * 0.5 + 0.5, a: Math.random() * 6, w: 3 + Math.random() * 6 }))
  }
  resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1
    this.r.setSize(w, h); this.cam.aspect = w / h
    this.fov = Math.max(33, 2 * Math.atan(Math.tan(21 * Math.PI / 360) / this.cam.aspect) * 180 / Math.PI)
    this.shift()
  }
  /** 화면 일부가 패널에 가릴 때 장면을 옮긴다(화면 비율) */
  shift(x = this.off.x, y = this.off.y) {
    this.off = { x, y }
    const w = this.el.clientWidth, h = this.el.clientHeight
    this.cam.setViewOffset(w, h, -x * w, -y * h, w, h)
  }
  ground(cx, cy) {
    const b = this.r.domElement.getBoundingClientRect(), v = new THREE.Vector3((cx - b.left) / b.width * 2 - 1, 1 - (cy - b.top) / b.height * 2, 0.5).unproject(this.cam).sub(this.cam.position)
    if (v.y > -0.001) return null
    const p = this.cam.position.clone().addScaledVector(v, -this.cam.position.y / v.y)
    return { x: p.x, z: p.z }
  }
  render(dt) {
    this.time += dt
    if (this.lit > 0) { this.lit -= dt; this.glow(this.lit > 0) }
    this.shade()
    let e, l, fov = this.fov, k = this.fly > 0 ? 2.6 : 4; this.fly -= dt
    if (this.mode === 'home') { const t = calm ? 0 : Math.sin(this.time * 0.13); const far = this.cam.aspect < 0.9; e = [0.95 + t * 0.25, far ? 0.75 : 0.62, -L + (far ? 5.4 : 3.9)]; l = [0.02, far ? 0.3 : 0.62, -L]; fov = Math.max(38, this.fov); k = 2 }
    else if (this.mode === 'aim') { const x = this.ballX ?? 0; e = [x * 0.55, 1.42, 3.5]; l = [x * 0.2, 0.1, -5.2] }
    else { const z = Math.max(this.ballZ ?? 0, -L + 0.4); e = [0, 1.15, Math.max(z + 3.2, -L + 3.6)]; l = [0, 0.2, Math.max(-L - 0.3, z - 5)]; k = 5 }
    const f = this.snap ? 1 : 1 - Math.exp(-dt * k); this.snap = false
    this.eye.lerp(new THREE.Vector3(...e), f); this.look.lerp(new THREE.Vector3(...l), f)
    this.cam.fov += (fov - this.cam.fov) * f
    this.cam.position.copy(this.eye); this.cam.lookAt(this.look); this.cam.updateProjectionMatrix()
    if (this.conf.visible) {
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1)
      let any = false
      this.bits.forEach((b, i) => { if (b.p.y > 0.01) { b.p.y -= b.v * dt; b.p.x += Math.sin(b.a) * dt * 0.2; b.a += b.w * dt; any = true } else b.p.y = -9; M.compose(b.p, Q.setFromEuler(E.set(b.a, b.a * 0.7, 0)), one); this.conf.setMatrixAt(i, M) })
      this.conf.instanceMatrix.needsUpdate = true; this.conf.visible = any
    }
    this.r.render(this.s, this.cam)
  }
}
