'use client'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import type { Visual } from '@/domain/mjcf'
import { allResources } from '@/domain/graphs/dependency'
import { WORLD, geometryOf, jointFrame, jointOf, localTranslationFor, parentOf, signedAngleDeg, worldPoses, type Pose, type Vec3 } from '@/domain/graphs/frame'
import { typeOfApi, type MachineConfig } from '@/domain/models/config'

export interface ScenePrefs { grid: boolean; frames: boolean; names: boolean; shapes: boolean; /** 형상 불투명도 0.1~1 (기본 1) */ shapeOpacity?: number }

export interface SceneCanvasProps {
  config: MachineConfig
  /** Mock Motion이 덮어쓴 로컬 translation (Monitor 전용; Configuration과 별개) */
  overrides: Record<string, Vec3>
  /** 관절 각도(°) → 정기구학으로 자식·형상이 따라 움직인다. Monitor/시뮬레이션 전용(Build에서는 기준 자세). */
  jointAngles?: Record<string, number>
  selected: string | null
  mode: 'monitor' | 'build'
  movingResource?: string | null
  target?: Vec3 | null
  prefs: ScenePrefs
  onSelect: (name: string | null) => void
  onGestureStart: () => void
  onTranslate: (name: string, t: { x: number; y: number; z: number }) => void
  /** 값이 바뀔 때마다 모든 리소스가 보이도록 카메라를 맞춘다("전체 보기" 버튼). */
  fitSignal?: number
  /** MJCF에서 가져온 시각 형상(리소스 이름 → Visual[]). 설정이 아니라 Asset 저장소의 데이터. */
  visuals?: Record<string, Visual[]>
  /**
   * 자세 만들기: 주어지면 부품을 끌어 관절을 돌릴 수 있다(회전축 둘레, 시작 각도 + 끈 양). 끝나면 deg=null로 한 번 더 호출.
   * 한계(clamp)는 호출자가 정한다. 이 컴포넌트는 입력을 각도로 바꾸기만 한다.
   */
  onJointDrag?: (joint: string, deg: number | null) => void
  /** STL 바이트를 가져오는 함수(Asset 저장소). */
  loadMesh?: (file: string) => Promise<ArrayBuffer | undefined>
}

/** 리소스가 이 개수를 넘으면 이름 라벨은 선택한 것만 보여 겹침을 줄인다. */
export const LABEL_ALL_MAX = 12

const COLORS: Record<string, string> = { arm: '#2563eb', camera: '#7c3aed', base: '#475569', gripper: '#d97706', sensor: '#059669', motor: '#dc2626', servo: '#db2777', board: '#0891b2', generic: '#64748b' }

/**
 * three.js 렌더러. 좌표계는 Config와 동일하게 Z-up, 단위 mm(스케일 변환 없음).
 * 이 컴포넌트는 "그리기 + 입력 전달"만 한다: 무엇을 보여줄지는 props(config/overrides)가,
 * 어떤 변경을 확정할지는 부모(scene-view)와 store가 정한다.
 * 객체는 이름으로 유지(in-place 갱신)하므로 기즈모를 끄는 도중에도 씬이 다시 만들어지지 않는다.
 */
export function SceneCanvas(props: SceneCanvasProps) {
  const host = useRef<HTMLDivElement>(null)
  const p = useRef(props); p.current = props
  const api = useRef<{ sync: () => void; fit: () => void } | null>(null)

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0xffffff)
    el.appendChild(renderer.domElement)
    renderer.domElement.setAttribute('role', 'img')
    renderer.domElement.setAttribute('aria-label', '3D Scene 뷰포트 — 드래그로 회전, 휠로 확대/축소, 클릭으로 선택')
    renderer.domElement.style.touchAction = 'none'

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(45, 1, 10, 60000)
    camera.up.set(0, 0, 1)
    camera.position.set(1900, -1900, 1400)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, 0, 150)
    controls.maxPolarAngle = Math.PI / 2 - 0.02 // 바닥 아래로 내려가지 않게
    controls.minDistance = 60; controls.maxDistance = 9000
    controls.update()

    scene.add(new THREE.AmbientLight(0xffffff, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(800, -600, 2000); scene.add(sun)

    const grid = new THREE.GridHelper(4000, 16, 0xcbd5e1, 0xe5e9ef); grid.rotation.x = Math.PI / 2 // XZ → XY 평면
    scene.add(grid)
    const worldAxes = new THREE.AxesHelper(400); scene.add(worldAxes)

    const tc = new TransformControls(camera, renderer.domElement)
    tc.setMode('translate'); tc.setSpace('world'); tc.setSize(0.8)
    const helper = tc.getHelper(); scene.add(helper)

    const marker = new THREE.Group()
    {
      const m = new THREE.LineBasicMaterial({ color: 0xd97706 })
      const pts = (a: number[][]) => new THREE.BufferGeometry().setFromPoints(a.map((v) => new THREE.Vector3(...(v as [number, number, number]))))
      marker.add(new THREE.LineSegments(pts([[-60, 0, 0], [60, 0, 0], [0, -60, 0], [0, 60, 0], [0, 0, -60], [0, 0, 60]]), m))
      marker.visible = false; scene.add(marker)
    }
    const links = new THREE.Group(); scene.add(links)

    interface Obj { group: THREE.Group; geoKey: string; body: THREE.Object3D; axes: THREE.AxesHelper; label: THREE.Sprite; color: string; shapes: THREE.Group | null; shapesKey: string }
    const geoCache = new Map<string, Promise<THREE.BufferGeometry | null>>() // 같은 STL을 여러 번 파싱하지 않는다(공유 geometry는 dispose 금지)
    const stl = new STLLoader()
    const loadGeo = (file: string) => {
      let g = geoCache.get(file)
      if (!g) {
        g = (async () => { const buf = await p.current.loadMesh?.(file); if (!buf) return null; const geo = stl.parse(buf); geo.userData.shared = true; return geo })().catch(() => null)
        geoCache.set(file, g)
      }
      return g
    }
    const countShapes = () => { let n = 0; for (const o of objs.values()) n += o.shapes?.children.length ?? 0; el.dataset.shapeCount = String(n) }
    const objs = new Map<string, Obj>()
    let dragging: string | null = null
    let disposed = false
    let queued = false
    const render = () => {
      if (queued || disposed) return
      queued = true
      requestAnimationFrame(() => {
        queued = false; if (disposed) return
        // 라벨은 화면에서 항상 같은 크기(약 28px 높이 캔버스)로 보이게 카메라 거리에 맞춰 스케일한다.
        const h = renderer.domElement.clientHeight || 1
        for (const o of objs.values()) {
          const d = camera.position.distanceTo(o.group.position)
          const px = (2 * d * Math.tan((camera.fov * Math.PI) / 360)) / h
          o.label.scale.set(px * 28 * 4, px * 28, 1)
        }
        renderer.render(scene, camera)
      })
    }
    controls.addEventListener('change', render)

    const makeLabel = (text: string) => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64
      const g = c.getContext('2d')!; g.font = '600 30px system-ui, sans-serif'; g.fillStyle = '#334155'; g.textBaseline = 'middle'; g.fillText(text, 6, 32)
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }))
      s.center.set(-0.1, 0.5); s.renderOrder = 10
      return s
    }

    const buildBody = (name: string, geoKey: string, color: string) => {
      const dense = allResources(p.current.config).length > LABEL_ALL_MAX // 리소스가 많으면 마커를 작게
      const r = allResources(p.current.config).find((x) => x.name === name)!
      const g = geometryOf(r)
      const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.55, roughness: 0.6 })
      let geo: THREE.BufferGeometry
      if (g?.type === 'box') geo = new THREE.BoxGeometry(g.x, g.y, g.z)
      else if (g?.type === 'sphere') geo = new THREE.SphereGeometry(g.r, 24, 16)
      else if (g?.type === 'capsule') { geo = new THREE.CapsuleGeometry(g.r, g.l, 6, 16); geo.rotateX(Math.PI / 2) } // 축을 Z로
      else geo = new THREE.OctahedronGeometry(dense ? 12 : 35) // geometry 없음: 위치 표시용 마커
      const mesh = new THREE.Mesh(geo, mat)
      mesh.userData.name = name
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color }))
      mesh.add(edges)
      void geoKey
      return mesh
    }

    const disposeObj = (o: THREE.Object3D) => o.traverse((c) => {
      const m = c as THREE.Mesh
      if (!m.geometry?.userData?.shared) m.geometry?.dispose?.()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const x of mats) { (x as THREE.SpriteMaterial).map?.dispose(); x.dispose() }
    })

    const sync = () => {
      const { config, overrides, selected, mode, prefs, movingResource, target } = p.current
      const poses = worldPoses(config, mode === 'monitor' ? overrides : {}, mode === 'monitor' ? p.current.jointAngles : {})
      const rs = allResources(config)
      const want = new Set<string>()
      for (const r of rs) {
        const pose = poses.get(r.name); if (!pose) continue
        want.add(r.name)
        const color = COLORS[typeOfApi(r.api)] ?? '#64748b'
        const g = geometryOf(r)
        const geoKey = JSON.stringify(g) + (rs.length > LABEL_ALL_MAX ? 'd' : '')
        let o = objs.get(r.name)
        if (o && (o.geoKey !== geoKey || o.color !== color)) { o.group.remove(o.body); disposeObj(o.body); o.body = buildBody(r.name, geoKey, color); o.group.add(o.body); o.geoKey = geoKey; o.color = color }
        if (!o) {
          const group = new THREE.Group()
          const body = buildBody(r.name, geoKey, color); group.add(body)
          const axes = new THREE.AxesHelper(rs.length > LABEL_ALL_MAX ? 40 : 90); group.add(axes)
          const label = makeLabel(r.name); label.position.set(0, 0, 0); group.add(label)
          scene.add(group)
          o = { group, geoKey, body, axes, label, color, shapes: null, shapesKey: '' }; objs.set(r.name, o)
        }
        if (dragging !== r.name) applyPose(o.group, pose)
        o.axes.visible = prefs.frames
        el.dataset.shapeOpacity = String(prefs.shapeOpacity ?? 1)
        const vis = prefs.shapes ? p.current.visuals?.[r.name] : undefined
        const sKey = vis ? JSON.stringify(vis) : ''
        if (o.shapesKey !== sKey) {
          if (o.shapes) { o.group.remove(o.shapes); disposeObj(o.shapes); o.shapes = null }
          o.shapesKey = sKey
          if (vis) {
            const holder = new THREE.Group(); o.shapes = holder; o.group.add(holder)
            const mine = o
            for (const v of vis) void loadGeo(v.file).then((geo) => {
              if (!geo || disposed || mine.shapes !== holder) return
              const c = v.rgba ?? [0.75, 0.78, 0.82, 1]
              const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0], c[1], c[2]), roughness: 0.7, metalness: 0.05 }))
              mesh.position.set(...v.pos); mesh.quaternion.set(v.quat[1], v.quat[2], v.quat[3], v.quat[0])
              const k = 1000 // mesh 좌표는 m, 앱은 mm
              mesh.scale.set(k * (v.scale?.[0] ?? 1), k * (v.scale?.[1] ?? 1), k * (v.scale?.[2] ?? 1))
              mesh.userData.name = r.name
              holder.add(mesh); countShapes(); render()
            })
          }
          countShapes()
        }
        // 형상이 있는 리소스는 위치 마커(팔면체)를 숨기고 형상을 선택 대상으로 쓴다.
        o.body.visible = !(o.shapes && o.shapes.children.length > 0 && prefs.shapes)
        if (o.shapes) for (const m of o.shapes.children as THREE.Mesh[]) {
          const mm = m.material as THREE.MeshStandardMaterial
          mm.emissive.set(r.name === selected ? 0x2563eb : 0x000000); mm.emissiveIntensity = r.name === selected ? 0.45 : 0
          const op = Math.min(1, Math.max(0.05, prefs.shapeOpacity ?? 1))
          const tr = op < 1
          if (mm.transparent !== tr) { mm.transparent = tr; mm.depthWrite = !tr; mm.needsUpdate = true }
          mm.opacity = op
        }
        o.label.visible = prefs.names && (rs.length <= LABEL_ALL_MAX || r.name === selected)
        const mesh = o.body as THREE.Mesh
        const mat = mesh.material as THREE.MeshStandardMaterial
        const sel = r.name === selected
        mat.opacity = movingResource === r.name ? 0.85 : 0.55
        mat.emissive.set(sel ? 0x1e293b : 0x000000); mat.emissiveIntensity = sel ? 0.5 : 0
        ;((mesh.children[0] as THREE.LineSegments).material as THREE.LineBasicMaterial).color.set(sel ? '#0f172a' : color)
      }
      for (const [name, o] of [...objs]) if (!want.has(name)) { if (dragging === name) dragging = null; scene.remove(o.group); disposeObj(o.group); objs.delete(name) }

      // 부모→자식 연결선 (Frame Graph 간선)
      for (const c of [...links.children]) { links.remove(c); disposeObj(c) }
      for (const r of rs) {
        const w1 = poses.get(r.name); if (!w1) continue
        const par = parentOf(r)
        const w0 = par === WORLD ? ([0, 0, 0] as Vec3) : poses.get(par)?.p
        if (!w0) continue
        const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...w0), new THREE.Vector3(...w1.p)])
        const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 25, gapSize: 20 }))
        line.computeLineDistances(); links.add(line)
      }

      grid.visible = prefs.grid
      marker.visible = !!target; if (target) marker.position.set(...target)

      // Build 모드에서만 이동 기즈모를 붙인다.
      const selObj = selected ? objs.get(selected) : undefined
      if (mode === 'build' && selObj) { if (tc.object !== selObj.group) tc.attach(selObj.group) } else if (tc.object) tc.detach()
      helper.visible = mode === 'build' && !!selObj
      render()
    }
    const fit = () => {
      const pts = [...objs.values()].map((o) => o.group.position)
      if (pts.length === 0) return
      const box = new THREE.Box3().setFromPoints(pts)
      const center = box.getCenter(new THREE.Vector3())
      const radius = Math.max(60, box.getSize(new THREE.Vector3()).length() / 2 + 40)
      const dir = camera.position.clone().sub(controls.target).normalize()
      const dist = Math.min(controls.maxDistance, Math.max(controls.minDistance, radius / Math.sin((camera.fov * Math.PI) / 360)))
      controls.target.copy(center)
      camera.position.copy(center).addScaledVector(dir, dist)
      controls.update(); render()
    }
    api.current = { sync, fit }

    tc.addEventListener('dragging-changed', (e) => {
      controls.enabled = !(e as unknown as { value: boolean }).value
      if ((e as unknown as { value: boolean }).value) { dragging = p.current.selected; p.current.onGestureStart() } else dragging = null
    })
    tc.addEventListener('objectChange', () => {
      const name = dragging; const o = name ? objs.get(name) : undefined
      if (!name || !o) return
      const l = localTranslationFor(p.current.config, name, [o.group.position.x, o.group.position.y, o.group.position.z])
      if (l) p.current.onTranslate(name, { x: Math.round(l[0]), y: Math.round(l[1]), z: Math.round(l[2]) })
      render()
    })
    tc.addEventListener('change', render)

    // 클릭 선택: 드래그(회전)와 구분하기 위해 이동량으로 판정
    const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2()
    let down: { x: number; y: number } | null = null
    // ───── 관절 끌기(자세 만들기) ─────
    const plane = new THREE.Plane(); const hitPt = new THREE.Vector3()
    let jd: { joint: string; pivot: Vec3; axis: Vec3; v0: Vec3; th0: number; pointer: number } | null = null
    const setRay = (e: PointerEvent) => {
      const b = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
    }
    const planePoint = (pivot: Vec3, axis: Vec3): Vec3 | null => {
      plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(...axis), new THREE.Vector3(...pivot))
      return ray.ray.intersectPlane(plane, hitPt) ? [hitPt.x - pivot[0], hitPt.y - pivot[1], hitPt.z - pivot[2]] : null
    }
    const meshesOf = () => [...objs.values()].flatMap((o) => [...(o.body.visible ? [o.body] : []), ...(o.shapes?.children ?? [])])
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY }
      if (!p.current.onJointDrag || e.button !== 0) return
      setRay(e)
      const hit = ray.intersectObjects(meshesOf(), false)[0]
      const name = hit?.object.userData.name as string | undefined
      const joint = name ? jointOf(p.current.config, name) : null
      const angles = p.current.jointAngles ?? {}
      const f = joint ? jointFrame(p.current.config, joint, angles) : null
      const v0 = f ? planePoint(f.pivot, f.axis) : null
      if (!joint || !f || !v0) return
      jd = { joint, pivot: f.pivot, axis: f.axis, v0, th0: angles[joint] ?? 0, pointer: e.pointerId }
      controls.enabled = false // OrbitControls는 이미 시작됐지만 enabled=false면 이동 이벤트를 무시한다
      renderer.domElement.setPointerCapture(e.pointerId)
      p.current.onJointDrag(joint, jd.th0)
    }
    const onMove = (e: PointerEvent) => {
      if (!jd) return
      setRay(e)
      const v1 = planePoint(jd.pivot, jd.axis); if (!v1) return
      p.current.onJointDrag?.(jd.joint, jd.th0 + signedAngleDeg(jd.axis, jd.v0, v1))
    }
    const onUp = (e: PointerEvent) => {
      if (jd) { const j = jd.joint; jd = null; controls.enabled = true; try { renderer.domElement.releasePointerCapture(e.pointerId) } catch { /* 이미 해제됨 */ } p.current.onJointDrag?.(j, null); down = null; return }
      const d = down; down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || dragging || tc.dragging) return
      const b = renderer.domElement.getBoundingClientRect()
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const hit = ray.intersectObjects(meshesOf(), false)[0]
      p.current.onSelect((hit?.object.userData.name as string | undefined) ?? null)
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointermove', onMove)
    renderer.domElement.addEventListener('pointerup', onUp)

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (!w || !h) return
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); render()
    }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()
    sync()
    fit() // 처음 열 때 전체가 보이도록 한 번 맞춘다.

    return () => {
      disposed = true; api.current = null
      for (const g of geoCache.values()) void g.then((geo) => geo?.dispose())
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onDown); renderer.domElement.removeEventListener('pointermove', onMove); renderer.domElement.removeEventListener('pointerup', onUp)
      controls.dispose(); tc.dispose()
      scene.traverse((o) => disposeObj(o))
      renderer.dispose(); renderer.domElement.remove()
    }
  }, [])

  // props가 바뀔 때마다 씬을 in-place로 맞춘다.
  useEffect(() => { api.current?.sync() })
  useEffect(() => { if (props.fitSignal) api.current?.fit() }, [props.fitSignal])

  return <div ref={host} className="h-full w-full bg-white" data-testid="scene-viewport" />
}

const _m = new THREE.Matrix4()
function applyPose(g: THREE.Group, pose: Pose) {
  const r = pose.r
  _m.set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1)
  g.quaternion.setFromRotationMatrix(_m)
  g.position.set(...pose.p)
}
