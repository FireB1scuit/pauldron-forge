import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { MATERIALS, ZONES, isGear, runInfo, type Colours, type SymbolLayer, type Zone } from './design'
import { STRIDE, roomOn, type BuiltPad } from './geometry/build'
import { GEAR_STRIDE, boltSize, bow, runSpan, type GearMesh } from './geometry/worn'
import { localCoords, middleOf, surfaceFor, type Frame, type V3 } from './geometry/surface'
import { edit, useForge } from './store'

export type View = 'front' | 'left' | 'right' | 'top' | 'back' | 'angle'
const VIEWS: Record<View, V3> = { front: [0, 1, 0.08], left: [1, 0.35, 0.1], right: [-1, 0.35, 0.1], top: [0, 0.5, 1], back: [0.15, -1, 0.1], angle: [0.55, 1, 0.42] }

/** A symbol this close to a middle line settles onto it, mm. */
const SNAP = 0.3
const RESIN = new THREE.Color('#868e8b')

export class Viewer {
  readonly renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(28, 1, 1, 300)
  private controls: OrbitControls
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private outline: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>
  /** The pad's middle lines, up and across, shown while a symbol is dragged. */
  private guides: [LineSegments2, LineSegments2]
  private handle: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>
  private gear = new THREE.Group()
  private gearSkin: THREE.MeshStandardMaterial
  private colours = Object.fromEntries(ZONES.map((z) => [z, { value: RESIN.clone() }])) as Record<Zone, { value: THREE.Color }>
  private metal = { value: ZONES.map(() => 0) } // how metallic each of ZONES is
  private dirty = true
  private glide: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null
  private raf = 0
  private stop: (() => void)[] = []

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.9
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    host.appendChild(this.renderer.domElement)

    this.camera.up.set(0, 0, 1)
    const pm = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.26
    pm.dispose()
    // lights ride with the camera so relief always reads, from upper left
    const key = new THREE.DirectionalLight('#fff1dc', 3.6), rim = new THREE.DirectionalLight('#9fc0d8', 1.5)
    key.position.set(-22, 21, -8); rim.position.set(24, -2, -30)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.intensity = 0.6; key.shadow.radius = 3; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 70 })
    const target = new THREE.Object3D()
    target.position.set(0, 0, -34)
    key.target = target; rim.target = target
    this.camera.add(key, rim, target)
    this.scene.add(this.camera)

    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material())
    this.mesh.castShadow = this.mesh.receiveShadow = true
    this.gearSkin = this.material(true)
    this.scene.add(this.mesh, this.gear)
    this.outline = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#f0b429', depthTest: false, transparent: true }))
    this.outline.renderOrder = 5; this.outline.frustumCulled = false
    this.handle = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: '#f0b429', depthTest: false, transparent: true }))
    this.handle.renderOrder = 6
    this.outline.visible = this.handle.visible = false
    const guide = () => {
      const l = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color: '#22c7f5', depthTest: false, transparent: true }))
      l.renderOrder = 4; l.frustumCulled = false; l.visible = false
      return l
    }
    this.guides = [guide(), guide()]
    this.scene.add(this.outline, this.handle, ...this.guides)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, enablePan: false, minDistance: 14, maxDistance: 70, rotateSpeed: 0.8 })
    this.controls.target.set(0, 2.4, 3.7)
    this.controls.addEventListener('change', () => { this.dirty = true })
    this.controls.addEventListener('start', () => { this.glide = null })
    this.camera.position.set(...VIEWS.angle).normalize().multiplyScalar(31).add(this.controls.target)
    this.controls.update()

    const ro = new ResizeObserver(() => this.resize())
    ro.observe(host)
    this.stop.push(() => ro.disconnect())
    this.bindPointer()
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      if (this.glide) {
        const g = this.glide
        g.t = Math.min(1, g.t + 0.05)
        const k = 1 - (1 - g.t) ** 3, off = g.from.clone().lerp(g.to, k), len = g.from.length() * (1 - k) + g.to.length() * k
        this.camera.position.copy(off.setLength(len)).add(this.controls.target)
        if (g.t === 1) this.glide = null
        this.dirty = true
      }
      this.controls.update()
      if (this.dirty) { this.dirty = false; this.sizeHandle(); this.renderer.render(this.scene, this.camera) }
    }
    loop()
  }

  /** Resin, with paint zones blended per pixel so their borders stay sharp. */
  private material(gear = false) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.04 })
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { cPanel: this.colours.panel, cPattern: this.colours.pattern, cTrim: this.colours.trim, cSymbol: this.colours.symbol, cDetail: this.colours.detail, cMat: { value: MATERIALS.map((m) => this.colours[m].value) }, zoneMetal: this.metal })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 zone; varying vec3 vZone;' + (gear ? ' attribute float ink; varying float vInk;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvZone = zone;' + (gear ? ' vInk = ink;' : ''))
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vZone; ${gear ? 'varying float vInk;' : ''} uniform vec3 cPanel, cPattern, cTrim, cSymbol, cDetail, cMat[7]; uniform float zoneMetal[12];
          float zoneEdge(float v) { float w = max(fwidth(v), 1e-4) * 0.75; return smoothstep(0.5 - w, 0.5 + w, v); }`)
        // an accessory's material is spelled in three bits, counting from 1
        .replace('#include <color_fragment>', gear ? `ivec3 zb = ivec3(step(0.5, vZone)); int zk = clamp(zb.x + zb.y * 2 + zb.z * 4 - 1, 0, 6);
          diffuseColor.rgb = cMat[zk] * (1.0 - 0.72 * smoothstep(0.03, 0.75, vInk)); float zm = zoneMetal[5 + zk];` : `float zt = zoneEdge(vZone.x), zd = zoneEdge(vZone.z), zs = zoneEdge(vZone.y);
          diffuseColor.rgb = mix(mix(mix(cPanel, cPattern, zd), mix(cTrim, cDetail, zd), zt), cSymbol, zs);
          float zm = mix(mix(mix(zoneMetal[0], zoneMetal[1], zd), mix(zoneMetal[2], zoneMetal[4], zd), zt), zoneMetal[3], zs);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, zm);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, zm);')
        // the room is dimmed for resin; metal is mostly reflection, so it sees the room at full strength
        .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= mix(1.0, 5.0, zm);')
    }
    return m
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.stop.forEach((f) => f())
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.fov = w < h ? 28 * Math.min(1.9, h / w) : 28
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  look(v: View) {
    const from = this.camera.position.clone().sub(this.controls.target)
    this.glide = { from, to: new THREE.Vector3(...VIEWS[v]).setLength(31), t: 0 }
  }

  /** Put the camera anywhere; used by the scripts in e2e/. */
  lookFrom(dir: V3, at: V3 = [0, 2.4, 3.7], dist = 31) {
    this.glide = null
    this.controls.minDistance = Math.min(14, dist)
    this.controls.target.set(...at)
    this.camera.position.set(...dir).setLength(dist).add(this.controls.target)
    this.dirty = true
  }

  setPad(b: BuiltPad) {
    const geo = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(b.vertices, STRIDE)
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0))
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3))
    geo.setAttribute('zone', new THREE.InterleavedBufferAttribute(buf, 3, 6))
    geo.setIndex(new THREE.BufferAttribute(b.triangles, 1))
    this.mesh.geometry.dispose()
    this.mesh.geometry = geo
    this.dirty = true
  }

  setGear(list: GearMesh[]) {
    for (const m of this.gear.children as THREE.Mesh[]) m.geometry.dispose()
    this.gear.clear()
    for (const g of list) {
      const geo = new THREE.BufferGeometry(), buf = new THREE.InterleavedBuffer(g.vertices, GEAR_STRIDE)
      geo.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0))
      geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3))
      geo.setAttribute('zone', new THREE.InterleavedBufferAttribute(buf, 3, 6))
      geo.setAttribute('ink', new THREE.InterleavedBufferAttribute(buf, 1, 9))
      geo.setIndex(new THREE.BufferAttribute(g.triangles, 1))
      const m = new THREE.Mesh(geo, this.gearSkin)
      m.castShadow = m.receiveShadow = true
      this.gear.add(m)
    }
    this.dirty = true
  }

  setPaint(p: Colours, on: boolean) {
    const follow = !p.pattern // no colour of its own: the pattern matches the panel
    const from = (k: (typeof ZONES)[number]) => (k === 'pattern' && follow ? 'panel' : k)
    for (const k of ZONES) this.colours[k].value.set(on ? p[from(k)] : RESIN)
    this.metal.value = ZONES.map((k) => +(on && p.metal[from(k)]))
    this.dirty = true
  }

  /** Ring the selected symbol, with a handle to size and turn it. */
  setSelection(s: SymbolLayer | null) {
    this.outline.visible = this.handle.visible = !!s && !s.hidden
    this.dirty = true
    if (!s) return
    const surf = surfaceFor(useForge.getState().design), f = surf.walk(surf.centre, s.x, s.y)
    const r = (s.rotation * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r), pts: number[] = []
    const hw = (s.size / 2) * Math.max(0.35, s.stretch) + 0.25, hh = s.size / 2 + 0.25, lift = isGear(s.art) ? 0.7 : Math.max(0, s.height) + 0.4
    const put = (a: number, b: number): V3 => {
      const u = a * c + b * n, v = -a * n + b * c
      if (isGear(s.art) && s.rigid) return [0, 1, 2].map((k) => f.p[k] + f.right[k] * u + f.up[k] * v + f.n[k] * lift) as V3
      const q = surf.walk(f, u, v)
      return [0, 1, 2].map((k) => q.p[k] + q.n[k] * lift) as V3
    }
    const run = this.span(s, f)
    if (run) { // a band round the whole chain, with a handle for turning it
      const { from, to, half } = run, M = 40, at = (a: number, y: number) => put(a, bow(s, a) + y)
      // past the edge of the dome there is nothing to follow, so the band stops there
      const on = (a: number, y: number) => { const b = bow(s, a) + y, u = a * c + b * n, v = -a * n + b * c, q = surf.walk(f, u, v), [x, z] = localCoords(f, q.p, q.n); return Math.hypot(x - u, z - v) < 0.12 }
      for (let i = 0; i <= M; i++) { const a = from + ((to - from) * i) / M; if (on(a, half)) pts.push(...at(a, half)) }
      for (let i = M; i >= 0; i--) { const a = from + ((to - from) * i) / M; if (on(a, -half)) pts.push(...at(a, -half)) }
      this.outline.geometry.dispose()
      this.outline.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
      this.handle.position.set(...at(Math.min(to * 0.8, 2.8), half))
      return
    }
    const N = 14
    for (const [ax, ay, bx, by] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]])
      for (let i = 0; i < N; i++) { const t = i / N; pts.push(...put((ax + (bx - ax) * t) * hw, (ay + (by - ay) * t) * hh)) }
    this.outline.geometry.dispose()
    this.outline.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    this.handle.position.set(...put(hw, hh))
  }

  /** Where a chain, belt or other run reaches along its own line, or null for anything else. */
  private span(s: SymbolLayer, f: Frame) {
    const g = runInfo(s.art)
    if (!g) return null
    const d = useForge.getState().design, surf = surfaceFor(d), end = s.bolted ? boltSize(g, s) / 2 : 0
    const [from, to] = runSpan(surf, f, s, roomOn(surf, d.side), s.bolted ? end + 0.2 : 0)
    return { from: from - end, to: to + end, half: s.size / 2 + 0.2 }
  }

  /** Draw the middle lines over the part of the pad facing the camera. */
  private showGuides(middle: number) {
    const surf = surfaceFor(useForge.getState().design), eye = this.camera.position
    this.guides.forEach((g, across) => {
      const pts: number[] = []
      for (const way of [-1, 1]) {
        let last: Frame | null = null
        for (let k = 0; k <= 90; k++) {
          const a = way * k * 0.1, f = across ? surf.walk(surf.centre, a, middle) : surf.walk(surf.centre, 0, middle + a)
          // far round the side, level steps along the surface start to climb: the line ends there
          if (f.p[1] < 0.02 || f.p[2] < 0 || (across && last && f.p[2] > last.p[2] + 0.002)) break
          const seen = f.n[0] * (eye.x - f.p[0]) + f.n[1] * (eye.y - f.p[1]) + f.n[2] * (eye.z - f.p[2]) > 0
          if (last && seen) for (const q of [last, f]) pts.push(...q.p.map((v, i) => v + q.n[i] * 0.05))
          last = f
        }
      }
      g.geometry.dispose()
      g.geometry = new LineSegmentsGeometry()
      if (pts.length) g.geometry.setPositions(pts)
      g.visible = pts.length > 0
    })
  }

  /** Show the middle lines for a symbol being moved, sized or turned. A line brightens while the symbol sits on it. */
  guide(s: Pick<SymbolLayer, 'x' | 'y'>) {
    const middle = middleOf(useForge.getState().design), on = [s.x === 0, s.y === middle]
    if (!this.guides.some((g) => g.visible)) this.showGuides(middle)
    this.guides.forEach((g, i) => { g.material.linewidth = on[i] ? 3.5 : 1.5; g.material.opacity = on[i] ? 1 : 0.75 })
    this.dirty = true
  }

  hideGuides() {
    this.guides.forEach((g) => { g.visible = false })
    this.dirty = true
  }

  private sizeHandle() {
    this.handle.scale.setScalar(this.camera.position.distanceTo(this.handle.position) * 0.0085)
  }

  private ray(e: PointerEvent): { o: V3; d: V3; ndc: THREE.Vector2 } {
    const b = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1)
    const p = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize()
    return { o: this.camera.position.toArray() as V3, d: p.toArray() as V3, ndc }
  }

  private bindPointer() {
    const el = this.renderer.domElement
    type Grab = { id: string; mode: 'move' | 'turn'; dx: number; dy: number; frame: Frame; size0: number; r0: number; a0: number; rot0: number; middle: number; fixed?: boolean }
    let grab: Grab | null = null
    const hit = (e: PointerEvent) => {
      const { o, d } = this.ray(e), surf = surfaceFor(useForge.getState().design), p = surf.raycast(o, d)
      return p ? { surf, f: surf.frameAt(p) } : null
    }
    const pick = (e: PointerEvent) => {
      const h = hit(e)
      if (!h) return null
      // the open tab's own pieces come first; otherwise accessories, which lie on top
      const { design, tab } = useForge.getState(), gear = tab !== 'symbols'
      const list = [...design.symbols.filter((s) => isGear(s.art) !== gear), ...design.symbols.filter((s) => isGear(s.art) === gear)]
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i]
        if (s.hidden) continue
        const fr = h.surf.walk(h.surf.centre, s.x, s.y), [a, b] = localCoords(fr, h.f.p, h.f.n)
        const r = (s.rotation * Math.PI) / 180, u = a * Math.cos(r) - b * Math.sin(r), v = a * Math.sin(r) + b * Math.cos(r)
        const run = this.span(s, fr)
        if (run) {
          if (u > run.from && u < run.to && Math.abs(v - bow(s, u)) < run.half) return { s, fr, h }
          continue
        }
        if (Math.abs(u) <= (s.size / 2) * s.stretch && Math.abs(v) <= s.size / 2) return { s, fr, h }
      }
      return null
    }
    const onHandle = (e: PointerEvent) => {
      if (!this.handle.visible) return false
      const v = this.handle.position.clone().project(this.camera), { ndc } = this.ray(e)
      return Math.hypot((v.x - ndc.x) * el.clientWidth, (v.y - ndc.y) * el.clientHeight) < (e.pointerType === 'touch' ? 52 : 28)
    }
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      const st = useForge.getState()
      const sel = st.design.symbols.find((s) => s.id === st.selected)
      if (sel && onHandle(e)) {
        const surf = surfaceFor(st.design), frame = surf.walk(surf.centre, sel.x, sel.y), h = hit(e)
        const [a, b] = h ? localCoords(frame, h.f.p, h.f.n) : [sel.size / 2, sel.size / 2]
        grab = { id: sel.id, mode: 'turn', dx: 0, dy: 0, frame, size0: sel.size, r0: Math.max(0.3, Math.hypot(a, b)), a0: Math.atan2(b, a), rot0: sel.rotation, middle: 0, fixed: !!runInfo(sel.art) }
        this.guide(sel)
      } else {
        const k = pick(e)
        if (!k) { if (st.selected) st.select(null); return }
        const [x, y] = localCoords(k.h.surf.centre, k.h.f.p, k.h.f.n)
        const middle = middleOf(st.design)
        grab = { id: k.s.id, mode: 'move', dx: k.s.x - x, dy: k.s.y - y, frame: k.fr, size0: 0, r0: 0, a0: 0, rot0: 0, middle }
        this.guide(k.s)
        st.select(k.s.id); st.setTab(isGear(k.s.art) ? 'gear' : 'symbols')
      }
      e.stopImmediatePropagation()
      this.controls.enabled = false
      el.setPointerCapture(e.pointerId)
      st.begin()
    }
    const move = (e: PointerEvent) => {
      if (!grab) { el.style.cursor = onHandle(e) ? 'nwse-resize' : e.buttons === 0 && pick(e) ? 'move' : ''; return }
      const h = hit(e)
      if (!h) return
      if (grab.mode === 'move') {
        let [x, y] = localCoords(h.surf.centre, h.f.p, h.f.n)
        x += grab.dx; y += grab.dy
        if (!e.altKey) {
          if (Math.abs(x) < SNAP) x = 0
          if (Math.abs(y - grab.middle) < SNAP) y = grab.middle
        }
        x = round(x); y = round(y)
        this.guide({ x, y })
        edit.symbol(grab.id, { x, y })
      } else {
        const [a, b] = localCoords(grab.frame, h.f.p, h.f.n)
        let rot = grab.rot0 - ((Math.atan2(b, a) - grab.a0) * 180) / Math.PI
        rot = ((((rot + 180) % 360) + 360) % 360) - 180
        const near = Math.round(rot / 45) * 45
        if (Math.abs(rot - near) < 4 && !e.altKey) rot = near === -180 ? 180 : near
        edit.symbol(grab.id, { ...(grab.fixed ? {} : { size: round(Math.min(12, Math.max(1, (grab.size0 * Math.hypot(a, b)) / grab.r0))) }), rotation: Math.round(rot) })
      }
    }
    const up = () => {
      if (!grab) return
      grab = null
      this.hideGuides()
      this.controls.enabled = true
      useForge.getState().end()
    }
    el.addEventListener('pointerdown', down, { capture: true })
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  /** Small square picture for the saved list. */
  snapshot(size = 220, from: V3 = VIEWS.angle): string {
    const vis = [this.outline.visible, this.handle.visible]
    this.outline.visible = this.handle.visible = false
    const cam = this.camera.clone()
    cam.aspect = 1; cam.fov = 24; cam.updateProjectionMatrix()
    const keep = this.camera.position.clone(), rot = this.camera.quaternion.clone()
    this.camera.position.set(...from).normalize().multiplyScalar(31).add(this.controls.target)
    this.camera.lookAt(this.controls.target)
    this.camera.updateMatrixWorld()
    cam.position.copy(this.camera.position); cam.quaternion.copy(this.camera.quaternion); cam.updateMatrixWorld()
    const old = this.renderer.getSize(new THREE.Vector2()), pr = this.renderer.getPixelRatio()
    this.renderer.setPixelRatio(1); this.renderer.setSize(size, size, false)
    this.renderer.render(this.scene, cam)
    const url = this.renderer.domElement.toDataURL('image/webp', 0.85)
    this.renderer.setPixelRatio(pr); this.renderer.setSize(old.x, old.y)
    this.camera.position.copy(keep); this.camera.quaternion.copy(rot)
    ;[this.outline.visible, this.handle.visible] = vis
    this.dirty = true
    return url
  }
}
const round = (v: number) => Math.round(v * 100) / 100
