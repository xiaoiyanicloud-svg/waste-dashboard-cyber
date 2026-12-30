import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Board } from '../data/contract.ts'
import { fmt, pct } from './base.tsx'

type Mode = 'factory' | 'value' | 'matrix'
type Vec3 = [number, number, number]
type Projected = { x: number; y: number; z: number; s: number }
type HitTarget = {
  id: string; label: string; x: number; y: number; r: number
  wx: number; wz: number
  weightKg: number; paidKg?: number; recoveryKg?: number; sharePct: number
  topCat?: string; insight?: string; kind: 'dept' | 'paid' | 'recovery'; link?: boolean
}
type Camera = {
  yaw: number; pitch: number; zoom: number
  tyaw: number; tpitch: number; tzoom: number
}

const MODES: { id: Mode; label: string }[] = [
  { id: 'factory', label: '全域孪生' },
  { id: 'value', label: '价值博弈' },
  { id: 'matrix', label: '12类星环' }
]

const C = {
  paidTop: [255, 208, 130] as const,
  paidSide: [232, 118, 42] as const,
  paidDark: [104, 40, 14] as const,
  recTop: [148, 255, 224] as const,
  recSide: [20, 212, 156] as const,
  recDark: [6, 84, 66] as const,
  cyan: [41, 208, 255] as const,
  blue: [18, 112, 240] as const,
  blueMid: [16, 68, 146] as const,
  blueDark: [6, 26, 68] as const,
  gold: [248, 196, 68] as const,
  ice: [186, 232, 255] as const
}
const rgba = (rgb: readonly [number, number, number], a: number) =>
  `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// Deterministic floating 3D starfield / ambient cyber motes
const MOTES: { x: number; y: number; z: number; size: number; speed: number; hue: 0 | 1 | 2 }[] =
  Array.from({ length: 64 }, (_, i) => {
    const a = i * 2.399963
    const r = 1.65 + ((i * 37) % 100) / 36
    return {
      x: Math.cos(a) * r,
      y: 0.24 + ((i * 53) % 100) / 32,
      z: Math.sin(a) * r,
      size: 0.7 + ((i * 19) % 10) * 0.14,
      speed: 0.12 + ((i * 29) % 10) * 0.025,
      hue: (i % 5 === 0 ? 2 : i % 3 === 0 ? 1 : 0) as 0 | 1 | 2
    }
  })

// Regular octahedron vertices & edges (inner core + rooftop diamond beacons)
const OCTA_V: Vec3[] = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0]
]
const OCTA_E: [number, number][] = [
  [0, 1], [0, 2], [0, 3], [0, 4],
  [5, 1], [5, 2], [5, 3], [5, 4],
  [1, 2], [2, 3], [3, 4], [4, 1]
]

// Golden-ratio icosahedron (12 vertices normalized to unit sphere, 30 edges)
const PHI = (1 + Math.sqrt(5)) / 2
const NORM_ICO = Math.hypot(1, PHI)
const ICO_V: Vec3[] = ([
  [0, 1, PHI], [0, -1, PHI], [0, 1, -PHI], [0, -1, -PHI],
  [1, PHI, 0], [-1, PHI, 0], [1, -PHI, 0], [-1, -PHI, 0],
  [PHI, 0, 1], [-PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, -1]
] as Vec3[]).map(([x, y, z]) => [x / NORM_ICO, y / NORM_ICO, z / NORM_ICO])
const ICO_E: [number, number][] = (() => {
  const edges: [number, number][] = []
  for (let i = 0; i < ICO_V.length; i++) {
    for (let j = i + 1; j < ICO_V.length; j++) {
      const d = Math.hypot(ICO_V[i][0] - ICO_V[j][0], ICO_V[i][1] - ICO_V[j][1], ICO_V[i][2] - ICO_V[j][2])
      if (d < 1.15) edges.push([i, j])
    }
  }
  return edges
})()

const FACTORY_COORDS: [number, number][] = [[-1.68, -0.98], [1.68, -0.98], [1.52, 1.08], [-1.52, 1.08]]
const FACTORY_SHELLS: [number, number][] = [[0.38, 0.30], [0.34, 0.30], [0.46, 0.34], [0.48, 0.28]]

function project(v: Vec3, yaw: number, pitch: number, cx: number, cy: number, scale: number, fov: number): Projected {
  const cyaw = Math.cos(yaw), syaw = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const x1 = v[0] * cyaw - v[2] * syaw
  const z1 = v[0] * syaw + v[2] * cyaw
  const y2 = v[1] * cp - z1 * sp
  const z2 = v[1] * sp + z1 * cp
  const s = fov / Math.max(1.2, fov + z2)
  return { x: cx + x1 * scale * s, y: cy - y2 * scale * s, z: z2, s }
}

function drawQuad(
  ctx: CanvasRenderingContext2D, pts: Projected[],
  fill: string | CanvasGradient, stroke?: string, lineWidth = 0.85
) {
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = lineWidth
    ctx.stroke()
  }
}

type FaceItem = { z: number; draw: () => void }
function pushPrism(
  faces: FaceItem[], ctx: CanvasRenderingContext2D,
  x: number, z: number, y0: number, y1: number, hw: number, hd: number,
  topRgb: readonly [number, number, number],
  sideRgb: readonly [number, number, number],
  darkRgb: readonly [number, number, number],
  proj: (v: Vec3) => Projected,
  alpha = 0.88, highlighted = false, wire = false
) {
  if (y1 <= y0) return
  const c = [
    proj([x - hw, y0, z - hd]), proj([x + hw, y0, z - hd]),
    proj([x + hw, y0, z + hd]), proj([x - hw, y0, z + hd]),
    proj([x - hw, y1, z - hd]), proj([x + hw, y1, z - hd]),
    proj([x + hw, y1, z + hd]), proj([x - hw, y1, z + hd])
  ]
  const defs = [
    { idx: [0, 1, 5, 4], shade: 0.72, top: false },
    { idx: [1, 2, 6, 5], shade: 0.96, top: false },
    { idx: [2, 3, 7, 6], shade: 0.82, top: false },
    { idx: [3, 0, 4, 7], shade: 0.62, top: false },
    { idx: [4, 5, 6, 7], shade: 1.0, top: true }
  ]
  for (const f of defs) {
    const pts = f.idx.map(i => c[i])
    const cz = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) / 4
    faces.push({
      z: cz,
      draw: () => {
        if (wire) {
          drawQuad(ctx, pts, 'rgba(0,0,0,0)', rgba(topRgb, highlighted ? 0.62 : 0.24), highlighted ? 1.1 : 0.68)
          return
        }
        if (f.top) {
          const fill = highlighted ? rgba(topRgb, Math.min(1, alpha + 0.16)) : rgba(topRgb, alpha * 0.92)
          drawQuad(ctx, pts, fill, highlighted ? 'rgba(255,252,238,0.98)' : rgba(topRgb, 0.92), highlighted ? 1.5 : 1.05)
        } else {
          const yMin = Math.min(pts[2].y, pts[3].y), yMax = Math.max(pts[0].y, pts[1].y)
          const g = ctx.createLinearGradient(pts[0].x, yMin, pts[0].x, yMax)
          g.addColorStop(0, rgba(sideRgb, clamp(alpha * (highlighted ? 1 : f.shade), 0.14, 0.96)))
          g.addColorStop(1, rgba(darkRgb, clamp(alpha * 0.34 * f.shade, 0.08, 0.64)))
          drawQuad(ctx, pts, g, highlighted ? 'rgba(232,248,255,0.72)' : rgba(topRgb, 0.34), highlighted ? 1.15 : 0.75)
        }
      }
    })
  }
}

function pushScanSlice(
  faces: FaceItem[], ctx: CanvasRenderingContext2D,
  x: number, z: number, yScan: number, hw: number, hd: number,
  rgb: readonly [number, number, number], proj: (v: Vec3) => Projected, alpha = 0.78
) {
  const pts = [
    proj([x - hw, yScan, z - hd]), proj([x + hw, yScan, z - hd]),
    proj([x + hw, yScan, z + hd]), proj([x - hw, yScan, z + hd])
  ]
  const cz = (pts[0].z + pts[1].z + pts[2].z + pts[3].z) / 4
  faces.push({
    z: cz - 0.02,
    draw: () => drawQuad(ctx, pts, rgba(rgb, alpha * 0.28), rgba(rgb, alpha), 1.35)
  })
}

function drawDiamondBeacon(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, z: number, radius: number, spin: number,
  rgb: readonly [number, number, number], proj: (v: Vec3) => Projected
) {
  const pts = OCTA_V.map(v => {
    const rx = v[0] * Math.cos(spin) - v[2] * Math.sin(spin)
    const rz = v[0] * Math.sin(spin) + v[2] * Math.cos(spin)
    return proj([x + rx * radius, y + v[1] * radius * 1.25, z + rz * radius])
  })
  ctx.save()
  ctx.strokeStyle = rgba(rgb, 0.92)
  ctx.lineWidth = 1.05
  for (const [a, b] of OCTA_E) {
    ctx.beginPath(); ctx.moveTo(pts[a].x, pts[a].y); ctx.lineTo(pts[b].x, pts[b].y); ctx.stroke()
  }
  const core = proj([x, y, z])
  ctx.beginPath(); ctx.arc(core.x, core.y, Math.max(1.8, radius * 12 * core.s), 0, Math.PI * 2)
  ctx.fillStyle = rgba(rgb, 0.85); ctx.fill()
  ctx.restore()
}

function drawRing3D(
  ctx: CanvasRenderingContext2D,
  radius: number, y: number, tiltX: number, tiltZ: number,
  proj: (v: Vec3) => Projected,
  stroke: string, lineWidth = 1, dash: number[] = [], segments = 72
) {
  ctx.beginPath()
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const rx = Math.cos(a) * radius
    const rz = Math.sin(a) * radius
    const ry = Math.sin(a) * radius * tiltX + Math.cos(a) * radius * tiltZ
    const p = proj([rx, y + ry, rz])
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.save()
  ctx.strokeStyle = stroke
  ctx.lineWidth = lineWidth
  if (dash.length) ctx.setLineDash(dash)
  ctx.stroke()
  ctx.restore()
}

function drawFloorRatioGauge(
  ctx: CanvasRenderingContext2D,
  rIn: number, rOut: number, y: number, paidSharePct: number,
  proj: (v: Vec3) => Projected, t: number
) {
  const segs = 36
  const paidCount = Math.round(clamp(paidSharePct, 0, 100) / 100 * segs)
  for (let i = 0; i < segs; i++) {
    const a0 = -Math.PI / 2 + (i / segs) * Math.PI * 2 + 0.025
    const a1 = -Math.PI / 2 + ((i + 1) / segs) * Math.PI * 2 - 0.025
    const pts = [
      proj([Math.cos(a0) * rIn, y, Math.sin(a0) * rIn]),
      proj([Math.cos(a0) * rOut, y, Math.sin(a0) * rOut]),
      proj([Math.cos(a1) * rOut, y, Math.sin(a1) * rOut]),
      proj([Math.cos(a1) * rIn, y, Math.sin(a1) * rIn])
    ]
    const isPaid = i < paidCount
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.4 - i * 0.25)
    drawQuad(ctx, pts,
      rgba(isPaid ? C.paidSide : C.recSide, (isPaid ? 0.56 : 0.52) * pulse),
      rgba(isPaid ? C.paidTop : C.recTop, 0.45 * pulse), 0.55)
  }
}

function drawPcbTrace(
  ctx: CanvasRenderingContext2D,
  pts3: Vec3[], rgb: readonly [number, number, number],
  proj: (v: Vec3) => Projected, t: number, offset: number
) {
  if (pts3.length < 2) return
  ctx.save()
  ctx.beginPath()
  const p2 = pts3.map(proj)
  ctx.moveTo(p2[0].x, p2[0].y)
  for (let i = 1; i < p2.length; i++) ctx.lineTo(p2[i].x, p2[i].y)
  ctx.strokeStyle = rgba(rgb, 0.24)
  ctx.lineWidth = 1.4
  ctx.stroke()

  // Traveling micro-pulse along piecewise trace
  const segCount = pts3.length - 1
  const u = (t * 0.55 + offset) % 1
  const scaled = u * segCount
  const idx = Math.min(segCount - 1, Math.floor(scaled))
  const lt = scaled - idx
  const px = pts3[idx][0] + (pts3[idx + 1][0] - pts3[idx][0]) * lt
  const py = pts3[idx][1] + (pts3[idx + 1][1] - pts3[idx][1]) * lt
  const pz = pts3[idx][2] + (pts3[idx + 1][2] - pts3[idx][2]) * lt
  const mp = proj([px, py, pz])
  ctx.beginPath(); ctx.arc(mp.x, mp.y, 2.2, 0, Math.PI * 2)
  ctx.fillStyle = rgba(rgb, 0.95); ctx.fill()
  ctx.restore()
}

function bezier3(p0: Vec3, p1: Vec3, p2: Vec3, t: number): Vec3 {
  const u = 1 - t
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2]
  ]
}

function drawCometArc(
  ctx: CanvasRenderingContext2D,
  p0: Vec3, pm: Vec3, p2: Vec3,
  rgb: readonly [number, number, number],
  headRgb: readonly [number, number, number],
  proj: (v: Vec3) => Projected,
  t: number, phaseOffset: number, active: boolean, count = 2
) {
  ctx.beginPath()
  for (let s = 0; s <= 26; s++) {
    const p = proj(bezier3(p0, pm, p2, s / 26))
    if (s === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  ctx.strokeStyle = rgba(rgb, active ? 0.30 : 0.14)
  ctx.lineWidth = active ? 4.5 : 3
  ctx.stroke()
  ctx.strokeStyle = rgba(rgb, active ? 0.80 : 0.42)
  ctx.lineWidth = active ? 1.45 : 0.95
  ctx.stroke()
  for (let k = 0; k < count; k++) {
    const headT = (t * 0.34 + phaseOffset + k / count) % 1
    for (let seg = 4; seg >= 0; seg--) {
      const tt = headT - seg * 0.022
      if (tt < 0 || tt > 1) continue
      const pt = proj(bezier3(p0, pm, p2, tt))
      const fade = (1 - seg / 5) * (active ? 1 : 0.88)
      ctx.beginPath()
      ctx.arc(pt.x, pt.y, seg === 0 ? (active ? 3.8 : 2.9) : 1.5 + fade, 0, Math.PI * 2)
      ctx.fillStyle = rgba(seg === 0 ? headRgb : rgb, fade)
      ctx.fill()
    }
  }
}

function drawReticle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, spin: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(spin)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.35
  for (let i = 0; i < 4; i++) {
    const a0 = i * (Math.PI / 2) + 0.26
    ctx.beginPath()
    ctx.arc(0, 0, r, a0, a0 + 0.50)
    ctx.stroke()
  }
  ctx.restore()
}

export function TwinCore({ data, link }: { data: Board<'solid'>; link: string }) {
  const [mode, setMode] = useState<Mode>('factory')
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState<HitTarget | null>(null)
  const [lockedId, setLockedId] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const hitsRef = useRef<HitTarget[]>([])
  const hoverIdRef = useRef<string | null>(null)
  const lockedIdRef = useRef<string | null>(null)
  const modeRef = useRef<Mode>('factory')
  const pausedRef = useRef(false)
  const camRef = useRef<Camera>({ yaw: -0.44, pitch: 0.42, zoom: 1, tyaw: -0.44, tpitch: 0.42, tzoom: 1 })
  const dragRef = useRef<{ active: boolean; moved: boolean; lx: number; ly: number }>({ active: false, moved: false, lx: 0, ly: 0 })
  const titleId = useId()

  modeRef.current = mode
  pausedRef.current = paused
  lockedIdRef.current = lockedId

  const model = useMemo(() => {
    const ranking = data.categoryRanking ?? []
    const hasTotal = data.monthlyWeight !== null || ranking.length > 0
    const total = data.monthlyWeight?.weightKg ?? ranking.reduce((s, r) => s + (r.weightKg ?? 0), 0)
    const paidKg = data.paidDisposal?.weightKg ?? 0
    const recKg = data.resaleRecovery?.weightKg ?? 0
    const paidShare = data.paidDisposal?.sharePct ?? (total > 0 ? paidKg / total * 100 : 0)
    const recShare = data.resaleRecovery?.sharePct ?? (total > 0 ? recKg / total * 100 : 0)
    const paidIds = new Set(ranking.filter(r => r.treatment === 'paid').map(r => r.id))
    const labels = data.deptCategoryStacks?.labels ?? []
    const series = data.deptCategoryStacks?.series ?? []
    const depts = labels.map((label, di) => {
      let paid = 0, rec = 0, topVal = -1, topCat = ''
      for (const s of series) {
        const val = s.values[di] ?? 0
        if (val > topVal) { topVal = val; topCat = s.label }
        if (paidIds.has(s.id)) paid += val
        else rec += val
      }
      const sum = paid + rec
      const recRate = sum > 0 ? rec / sum * 100 : 0
      const insight = sum <= 0 ? '暂无固废记录'
        : paid > rec ? `付费占比偏高 · 重点管控${topCat || '付费项'}`
        : `高值回收标杆 · 回收率 ${pct(recRate, 1)}`
      return {
        id: 'dept-' + di, label, weightKg: sum, paidKg: paid, recoveryKg: rec,
        sharePct: total > 0 ? sum / total * 100 : 0, recRate, topCat, insight
      }
    })
    const cats = ranking.map(r => {
      const wKg = r.weightKg ?? 0
      const isPaid = r.treatment === 'paid'
      const isChips = r.id === 'chips' || r.label === '废薯片'
      const insight = isChips ? '头号降本杠杆 · 建议下钻产线溯源'
        : isPaid ? '付费环保支出项 · 建议优先减量'
        : '可变卖回收品类 · 维持分拣纯度'
      return {
        id: r.id, label: r.label, weightKg: wKg,
        kind: (isPaid ? 'paid' : 'recovery') as 'paid' | 'recovery',
        sharePct: total > 0 ? wKg / total * 100 : 0,
        link: isChips, insight
      }
    })
    const chips = cats.find(c => c.link)
    const chipsPaidShare = chips && paidKg > 0 ? (chips.weightKg / paidKg) * 100 : 0
    const dailyValues = (data.wasteLast30Days?.series[0]?.values ?? []).map(v => v ?? 0)
    const validDaily = (data.wasteLast30Days?.series[0]?.values ?? []).filter((v): v is number => v !== null)
    const last7 = validDaily.slice(-7)
    const avg7d = last7.length > 0 ? last7.reduce((a, b) => a + b, 0) / last7.length : 0
    return { hasTotal, total, paidKg, recKg, paidShare, recShare, depts, cats, chips, chipsPaidShare, dailyValues, avg7d }
  }, [data])
  const modelRef = useRef(model)
  modelRef.current = model

  const resetView = () => {
    setLockedId(null)
    lockedIdRef.current = null
    setHovered(null)
    hoverIdRef.current = null
    const c = camRef.current
    c.tyaw = modeRef.current === 'matrix' ? -0.35 : -0.44
    c.tpitch = modeRef.current === 'value' ? 0.34 : 0.42
    c.tzoom = 1
  }
  useEffect(() => {
    setLockedId(null)
    lockedIdRef.current = null
    setHovered(null)
    hoverIdRef.current = null
    const c = camRef.current
    c.tyaw = mode === 'matrix' ? -0.35 : -0.44
    c.tpitch = mode === 'value' ? 0.34 : 0.42
    c.tzoom = 1
  }, [mode])

  useEffect(() => {
    const canvas = canvasRef.current
    const stage = stageRef.current
    if (!canvas || !stage) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let raf = 0, disposed = false
    let t = 0, w = 0, h = 0

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, stage.clientWidth)
      h = Math.max(1, stage.clientHeight)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const render = () => {
      if (disposed || w < 2 || h < 2) return
      const m = modelRef.current
      const curMode = modeRef.current
      const curLock = lockedIdRef.current
      const cam = camRef.current
      const animating = !reduce && !pausedRef.current

      if (!dragRef.current.active && !hoverIdRef.current && !curLock && animating) {
        cam.tyaw += 0.0022
      }
      // Shortest-path yaw damping
      const yawDiff = Math.atan2(Math.sin(cam.tyaw - cam.yaw), Math.cos(cam.tyaw - cam.yaw))
      cam.yaw += yawDiff * (reduce ? 1 : 0.14)
      cam.pitch += (cam.tpitch - cam.pitch) * (reduce ? 1 : 0.14)
      cam.zoom += (cam.tzoom - cam.zoom) * (reduce ? 1 : 0.14)

      ctx.clearRect(0, 0, w, h)
      const cx = w * 0.5
      const cy = h * 0.625
      const baseScale = Math.min(w * 0.138, h * 0.208) * cam.zoom
      const fov = 7.6
      const proj = (v: Vec3) => project(v, cam.yaw, cam.pitch, cx, cy, baseScale, fov)

      // 1. Deep volumetric sci-fi vault backdrop
      const aura = ctx.createRadialGradient(cx, cy - baseScale * 0.55, baseScale * 0.1, cx, cy - baseScale * 0.18, Math.max(w, h) * 0.64)
      aura.addColorStop(0, 'rgba(18,120,248,0.28)')
      aura.addColorStop(0.36, 'rgba(8,52,126,0.14)')
      aura.addColorStop(0.72, 'rgba(4,16,42,0.06)')
      aura.addColorStop(1, 'rgba(2,6,16,0)')
      ctx.fillStyle = aura
      ctx.fillRect(0, 0, w, h)

      // 2. Parallax floating 3D starfield / ambient cyber motes
      for (const mote of MOTES) {
        const my = mote.y + Math.sin(t * mote.speed * 3 + mote.x * 2) * 0.12
        const pt = proj([mote.x, my, mote.z])
        if (pt.x < -10 || pt.x > w + 10 || pt.y < -10 || pt.y > h + 10) continue
        const rgb = mote.hue === 2 ? C.gold : mote.hue === 1 ? C.recTop : C.cyan
        const a = clamp(0.16 + pt.s * 0.28, 0.08, 0.54)
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, mote.size * pt.s, 0, Math.PI * 2)
        ctx.fillStyle = rgba(rgb, a)
        ctx.fill()
      }

      // 3. Holographic perspective grid floor + calibration rings + degree ticks
      ctx.save()
      ctx.lineWidth = 0.66
      for (let g = -4; g <= 4; g++) {
        const a = proj([g * 0.72, 0, -2.88]), b = proj([g * 0.72, 0, 2.88])
        ctx.strokeStyle = g === 0 ? 'rgba(41,208,255,0.28)' : 'rgba(120,182,248,0.08)'
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke()
        const c = proj([-2.88, 0, g * 0.72]), d = proj([2.88, 0, g * 0.72])
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke()
      }
      ctx.restore()

      drawRing3D(ctx, 2.60, 0.004, 0, 0, proj, 'rgba(41,208,255,0.25)', 1.1)
      drawRing3D(ctx, 2.36, 0.004, 0, 0, proj, 'rgba(148,197,255,0.16)', 0.9, [2, 6])
      drawRing3D(ctx, 1.48, 0.006, 0, 0, proj, 'rgba(248,196,68,0.24)', 0.95, [8, 8])

      // 3D Segmented Floor Ratio Gauge (36 live Paid vs Recovery arcs)
      drawFloorRatioGauge(ctx, 1.14, 1.30, 0.009, m.paidShare, proj, t)

      // Azimuth degree ticks
      ctx.strokeStyle = 'rgba(120,210,255,0.34)'
      ctx.lineWidth = 0.9
      for (let deg = 0; deg < 360; deg += 15) {
        const rad = deg * Math.PI / 180
        const inner = deg % 90 === 0 ? 2.40 : deg % 45 === 0 ? 2.46 : 2.53
        const p1 = proj([Math.cos(rad) * inner, 0.008, Math.sin(rad) * inner])
        const p2 = proj([Math.cos(rad) * 2.60, 0.008, Math.sin(rad) * 2.60])
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke()
      }

      // Expanding 3D sonar pulse wave radiating from reactor center
      const sonar = (t * 0.34) % 1
      drawRing3D(ctx, 0.45 + sonar * 2.15, 0.014, 0, 0, proj,
        rgba(C.cyan, (1 - sonar) * 0.46), 1.4 * (1 - sonar * 0.5))

      // Rotating radar sweep wedge
      const sweep = t * 0.90
      const origin = proj([0, 0.012, 0])
      ctx.beginPath()
      ctx.moveTo(origin.x, origin.y)
      for (let i = 0; i <= 16; i++) {
        const a = sweep - 0.62 + (i / 16) * 0.62
        const p = proj([Math.cos(a) * 2.58, 0.012, Math.sin(a) * 2.58])
        ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
      const sg = ctx.createRadialGradient(origin.x, origin.y, 4, origin.x, origin.y, baseScale * 2.5)
      sg.addColorStop(0, 'rgba(41,208,255,0.28)')
      sg.addColorStop(0.65, 'rgba(41,208,255,0.08)')
      sg.addColorStop(1, 'rgba(41,208,255,0)')
      ctx.fillStyle = sg
      ctx.fill()

      const faces: FaceItem[] = []
      const hits: HitTarget[] = []
      const labelsToDraw: { x: number; y: number; text: string; sub?: string; color: string; active: boolean; z: number; anchorY: number }[] = []

      // Central 3-tier reactor dais plinth
      const hubHover = hoverIdRef.current === 'core'
      pushPrism(faces, ctx, 0, 0, 0, 0.11, 0.68, 0.68, [120, 198, 255], [16, 72, 166], [4, 22, 60], proj, 0.86, hubHover)
      pushPrism(faces, ctx, 0, 0, 0.11, 0.26, 0.48, 0.48, [188, 236, 255], [18, 118, 238], [6, 38, 98], proj, 0.9, hubHover)
      pushPrism(faces, ctx, 0, 0, 0.26, 0.36, 0.30, 0.30, C.gold, C.cyan, C.blueDark, proj, 0.96, hubHover)

      // Vertical zenith laser spire wrapped by ascending 3D twin-helix photon strand
      const spBot = proj([0, 0.36, 0]), spTop = proj([0, 2.40, 0])
      const beamG = ctx.createLinearGradient(spBot.x, spBot.y, spTop.x, spTop.y)
      beamG.addColorStop(0, 'rgba(248,196,68,0.44)')
      beamG.addColorStop(0.45, 'rgba(41,208,255,0.22)')
      beamG.addColorStop(1, 'rgba(41,208,255,0)')
      ctx.strokeStyle = beamG
      ctx.lineWidth = 2.2
      ctx.beginPath(); ctx.moveTo(spBot.x, spBot.y); ctx.lineTo(spTop.x, spTop.y); ctx.stroke()
      for (let strand = 0; strand < 2; strand++) {
        ctx.beginPath()
        for (let i = 0; i <= 24; i++) {
          const u = i / 24
          const ang = u * Math.PI * 3.5 + t * 1.4 + strand * Math.PI
          const hr = 0.16 * (1 - u * 0.35)
          const hp = proj([Math.cos(ang) * hr, 0.38 + u * 1.65, Math.sin(ang) * hr])
          if (i === 0) ctx.moveTo(hp.x, hp.y)
          else ctx.lineTo(hp.x, hp.y)
        }
        ctx.strokeStyle = strand === 0 ? 'rgba(41,208,255,0.34)' : rgba(C.gold, 0.34)
        ctx.lineWidth = 0.9
        ctx.stroke()
      }

      const drawLockFloorRing = (wx: number, wz: number, r: number, rgb: readonly [number, number, number]) => {
        ctx.save()
        ctx.beginPath()
        for (let i = 0; i <= 32; i++) {
          const a = (i / 32) * Math.PI * 2 + t * 1.1
          const p = proj([wx + Math.cos(a) * r, 0.02, wz + Math.sin(a) * r])
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        }
        ctx.strokeStyle = rgba(rgb, 0.88)
        ctx.lineWidth = 1.6
        ctx.setLineDash([6, 4])
        ctx.stroke()
        ctx.restore()
      }

      if (curMode === 'factory' && m.depts.length > 0) {
        const maxDept = Math.max(1, ...m.depts.map(d => d.weightKg))

        // Peer material-flow ring conduits connecting adjacent complexes
        for (let i = 0; i < Math.min(4, m.depts.length); i++) {
          const [x1, z1] = FACTORY_COORDS[i], [x2, z2] = FACTORY_COORDS[(i + 1) % 4]
          drawCometArc(ctx, [x1, 0.14, z1], [(x1 + x2) * 0.5, 0.22, (z1 + z2) * 0.5], [x2, 0.14, z2],
            C.blue, C.cyan, proj, t, i * 0.25, false, 1)
        }

        m.depts.forEach((dept, i) => {
          const [dx, dz] = FACTORY_COORDS[i % FACTORY_COORDS.length]
          const [bw, bd] = FACTORY_SHELLS[i % FACTORY_SHELLS.length]
          const totalH = 0.44 + (dept.weightKg / maxDept) * 1.24
          const paidH = dept.weightKg > 0 ? totalH * (dept.paidKg / dept.weightKg) : 0
          const active = hoverIdRef.current === dept.id || curLock === dept.id
          const lift = active ? 0.10 : 0
          const isPaidDom = dept.paidKg >= dept.recoveryKg
          const accentRgb = isPaidDom ? C.paidTop : C.recTop

          // Sub-surface orthogonal PCB circuit trace connecting center to complex
          const midX = dx * 0.5
          drawPcbTrace(ctx, [[0, 0.01, 0], [midX, 0.01, 0], [midX, 0.01, dz], [dx, 0.01, dz]],
            isPaidDom ? C.paidTop : C.cyan, proj, t, i * 0.23)

          if (curLock === dept.id) drawLockFloorRing(dx, dz, Math.max(bw, bd) + 0.30, accentRgb)

          // Multi-tier industrial zone platform + distinct auxiliary architectural wings/silos
          pushPrism(faces, ctx, dx, dz, 0, 0.06, bw + 0.18, bd + 0.18, [118, 194, 255], [14, 52, 114], [4, 16, 40], proj, 0.80, active)
          const wingSignX = dx < 0 ? -1 : 1
          if (i < 2) {
            // Production 1 & 2: dual auxiliary fryer/starch mini-silos beside main hall
            pushPrism(faces, ctx, dx + wingSignX * (bw + 0.07), dz - 0.10, 0.06, 0.38, 0.085, 0.085, C.ice, C.blueMid, C.blueDark, proj, 0.78, active)
            pushPrism(faces, ctx, dx + wingSignX * (bw + 0.07), dz + 0.11, 0.06, 0.29, 0.085, 0.085, C.gold, C.blueMid, C.blueDark, proj, 0.78, active)
          } else {
            // Packaging & Warehouse: stepped automated bay wing
            pushPrism(faces, ctx, dx + wingSignX * (bw + 0.06), dz, 0.06, 0.24, 0.11, bd * 0.72, C.recTop, C.blueMid, C.blueDark, proj, 0.72, active)
          }

          // Wireframe energy containment cage
          pushPrism(faces, ctx, dx, dz, 0.06 + lift, 0.14 + lift + totalH, bw + 0.06, bd + 0.06,
            accentRgb, accentRgb, C.blueDark, proj, 0.40, active, true)

          // Volumetric god-ray column
          const gBot = proj([dx, 0.06, dz]), gTop = proj([dx, totalH + 0.82, dz])
          const rayG = ctx.createLinearGradient(gBot.x, gBot.y, gTop.x, gTop.y)
          rayG.addColorStop(0, rgba(isPaidDom ? C.paidSide : C.recSide, active ? 0.26 : 0.10))
          rayG.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = rayG
          ctx.beginPath()
          const rw = (active ? 32 : 21) * gBot.s
          ctx.moveTo(gBot.x - rw, gBot.y); ctx.lineTo(gBot.x + rw, gBot.y)
          ctx.lineTo(gTop.x + rw * 0.55, gTop.y); ctx.lineTo(gTop.x - rw * 0.55, gTop.y)
          ctx.closePath(); ctx.fill()

          if (dept.recoveryKg > 0) {
            pushPrism(faces, ctx, dx, dz, 0.06 + lift, 0.06 + lift + (totalH - paidH), bw - 0.04, bd - 0.04,
              C.recTop, C.recSide, C.recDark, proj, active ? 0.96 : 0.86, active)
          }
          if (dept.paidKg > 0) {
            const base = 0.06 + lift + (totalH - paidH) + (dept.recoveryKg > 0 ? 0.045 : 0)
            pushPrism(faces, ctx, dx, dz, base, base + paidH, bw - 0.06, bd - 0.06,
              C.paidTop, C.paidSide, C.paidDark, proj, active ? 0.96 : 0.88, active)
          }

          // Animated vertical laser scan slice sweeping along the monolith
          const scanPhase = (t * 0.42 + i * 0.27) % 1
          const scanY = 0.08 + lift + scanPhase * Math.max(0.12, totalH)
          pushScanSlice(faces, ctx, dx, dz, scanY, bw + 0.02, bd + 0.02, accentRgb, proj, active ? 0.92 : 0.72)

          // Rooftop beacon cap + spinning 3D holographic diamond beacon
          const roofY = 0.14 + lift + totalH
          pushPrism(faces, ctx, dx, dz, roofY - 0.04, roofY, bw * 0.34, bd * 0.34, [255, 250, 224], accentRgb, C.blueDark, proj, 0.96, active)
          drawDiamondBeacon(ctx, dx, roofY + 0.16 + Math.sin(t * 2 + i) * 0.03, dz, active ? 0.10 : 0.075, t * 1.6 + i, accentRgb, proj)

          const topPt = proj([dx, totalH + 0.26 + lift, dz])
          hits.push({
            id: dept.id, label: dept.label, x: topPt.x, y: topPt.y + 24 * topPt.s,
            r: Math.max(26, 40 * topPt.s), wx: dx, wz: dz,
            weightKg: dept.weightKg, paidKg: dept.paidKg, recoveryKg: dept.recoveryKg,
            sharePct: dept.sharePct, topCat: dept.topCat, insight: dept.insight,
            kind: isPaidDom ? 'paid' : 'recovery'
          })
          labelsToDraw.push({
            x: topPt.x, y: topPt.y - 26, anchorY: topPt.y + 6, text: dept.label,
            sub: `${fmt(dept.weightKg, 1)} kg`,
            color: isPaidDom ? '#ffd28a' : '#8ef7d2',
            active, z: topPt.z
          })
          // Overhead comet arcs -> central AI quantum brain
          drawCometArc(ctx, [dx, 0.25 + totalH * 0.58, dz],
            [dx * 0.44, Math.max(1.32, totalH * 0.85 + 0.62), dz * 0.44], [0, 1.04, 0],
            isPaidDom ? C.paidSide : C.recSide,
            isPaidDom ? C.paidTop : C.recTop,
            proj, t, i * 0.22, active, 2)
        })
      } else if (curMode === 'value') {
        const paidH = 0.5 + (m.paidShare / 100) * 1.9
        const recH = 0.5 + (m.recShare / 100) * 1.9
        const chipsH = m.chips ? 0.35 + (m.chips.weightKg / Math.max(1, m.total)) * 1.9 : 0
        const pAct = hoverIdRef.current === 'val-paid' || curLock === 'val-paid'
        const rAct = hoverIdRef.current === 'val-rec' || curLock === 'val-rec'
        const cAct = hoverIdRef.current === 'val-chips'

        drawPcbTrace(ctx, [[0, 0.01, 0], [-0.72, 0.01, 0], [-0.72, 0.01, -0.35], [-1.44, 0.01, -0.35]], C.paidTop, proj, t, 0)
        drawPcbTrace(ctx, [[0, 0.01, 0], [0.72, 0.01, 0], [0.72, 0.01, -0.35], [1.44, 0.01, -0.35]], C.recTop, proj, t, 0.5)
        if (curLock === 'val-paid') drawLockFloorRing(-1.44, -0.35, 0.68, C.paidTop)
        if (curLock === 'val-rec') drawLockFloorRing(1.44, -0.35, 0.68, C.recTop)

        pushPrism(faces, ctx, -1.44, -0.35, 0.02, 0.02 + paidH, 0.42, 0.42, C.paidTop, C.paidSide, C.paidDark, proj, 0.90, pAct)
        pushPrism(faces, ctx, -1.44, -0.35, 0.02, 0.08 + paidH, 0.49, 0.49, C.paidTop, C.paidTop, C.paidDark, proj, 0.38, pAct, true)
        pushScanSlice(faces, ctx, -1.44, -0.35, 0.08 + ((t * 0.45) % 1) * paidH, 0.46, 0.46, C.paidTop, proj, 0.85)

        pushPrism(faces, ctx, 1.44, -0.35, 0.02, 0.02 + recH, 0.42, 0.42, C.recTop, C.recSide, C.recDark, proj, 0.90, rAct)
        pushPrism(faces, ctx, 1.44, -0.35, 0.02, 0.08 + recH, 0.49, 0.49, C.recTop, C.recTop, C.recDark, proj, 0.38, rAct, true)
        pushScanSlice(faces, ctx, 1.44, -0.35, 0.08 + ((t * 0.45 + 0.5) % 1) * recH, 0.46, 0.46, C.recTop, proj, 0.85)

        if (m.chips) {
          pushPrism(faces, ctx, -1.08, 1.38, 0.02 + (cAct ? 0.1 : 0), 0.02 + chipsH + (cAct ? 0.1 : 0), 0.34, 0.34,
            C.gold, C.paidSide, C.paidDark, proj, 0.96, cAct)
          drawCometArc(ctx, [-1.08, 0.45 + chipsH * 0.6, 1.38], [-1.34, 1.55, 0.52], [-1.44, 0.5 + paidH * 0.7, -0.35],
            C.gold, [255, 248, 210], proj, t, 0.1, cAct || pAct, 2)
        }
        const pTop = proj([-1.44, 0.14 + paidH, -0.35])
        const rTop = proj([1.44, 0.14 + recH, -0.35])
        hits.push({
          id: 'val-paid', label: '付费环保处置', x: pTop.x, y: pTop.y + 24 * pTop.s, r: 42 * pTop.s,
          wx: -1.44, wz: -0.35, weightKg: m.paidKg, sharePct: m.paidShare,
          insight: m.chips ? `废薯片占付费总量的 ${pct(m.chipsPaidShare, 1)}` : '关注付费减量机会', kind: 'paid'
        })
        hits.push({
          id: 'val-rec', label: '变卖回收（浪费品）', x: rTop.x, y: rTop.y + 24 * rTop.s, r: 42 * rTop.s,
          wx: 1.44, wz: -0.35, weightKg: m.recKg, sharePct: m.recShare,
          insight: '纸箱与薯片袋为主要回收来源', kind: 'recovery'
        })
        labelsToDraw.push({ x: pTop.x, y: pTop.y - 26, anchorY: pTop.y, text: '付费环保处置', sub: `${fmt(m.paidKg, 1)} kg · ${pct(m.paidShare, 1)}`, color: '#ffd28a', active: pAct, z: pTop.z })
        labelsToDraw.push({ x: rTop.x, y: rTop.y - 26, anchorY: rTop.y, text: '变卖回收', sub: `${fmt(m.recKg, 1)} kg · ${pct(m.recShare, 1)}`, color: '#8ef7d2', active: rAct, z: rTop.z })

        if (m.chips) {
          const cTop = proj([-1.08, 0.14 + chipsH, 1.38])
          const cBot = proj([-1.08, 0.04, 1.38])
          hits.push({
            id: 'val-chips', label: `首要痛点 · ${m.chips.label}`, x: cTop.x, y: cTop.y + 18 * cTop.s, r: 34 * cTop.s,
            wx: -1.08, wz: 1.38, weightKg: m.chips.weightKg, sharePct: m.chips.sharePct,
            insight: `占付费处置 ${pct(m.chipsPaidShare, 1)} · 点击直达产线浪费`, kind: 'paid', link: true
          })
          labelsToDraw.push({
            x: cBot.x - 16, y: cBot.y + 26, anchorY: cBot.y + 6,
            text: `废薯片 › 占付费 ${pct(m.chipsPaidShare, 1)}`,
            sub: `${fmt(m.chips.weightKg, 1)} kg · 点击下钻`,
            color: '#ffe285', active: true, z: cTop.z
          })
          drawReticle(ctx, cTop.x, cTop.y + 14 * cTop.s, 29 * cTop.s, 'rgba(248,196,68,0.92)', t * 0.85)
          drawReticle(ctx, cTop.x, cTop.y + 14 * cTop.s, 21 * cTop.s, 'rgba(41,208,255,0.72)', -t * 1.1)
        }
        // Double-helix orbital equilibrium particles
        for (let i = 0; i < 24; i++) {
          const a = t * 1.15 + (i / 24) * Math.PI * 2
          const pt = proj([Math.cos(a) * 1.72, 0.78 + Math.sin(a * 2) * 0.30, Math.sin(a) * 1.12])
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2)
          ctx.fillStyle = rgba(i % 2 === 0 ? C.paidTop : C.recTop, 0.85)
          ctx.fill()
        }
      } else if (curMode === 'matrix' && m.cats.length > 0) {
        const maxCat = Math.max(1, ...m.cats.map(c => c.weightKg))
        m.cats.forEach((cat, i) => {
          const angle = (i / m.cats.length) * Math.PI * 2 - Math.PI / 2
          const r = 1.82
          const cx3 = Math.cos(angle) * r, cz3 = Math.sin(angle) * r
          const h3 = 0.22 + (cat.weightKg / maxCat) * 1.72
          const active = hoverIdRef.current === cat.id || curLock === cat.id
          const lift = active ? 0.14 : 0
          const isPaid = cat.kind === 'paid'

          // Radial PCB spoke trace + micro socket plinth
          drawPcbTrace(ctx, [[0, 0.008, 0], [cx3, 0.008, cz3]], isPaid ? C.paidTop : C.recTop, proj, t, i * 0.083)
          pushPrism(faces, ctx, cx3, cz3, 0, 0.035, 0.26, 0.26, C.ice, C.blueMid, C.blueDark, proj, 0.72, active)
          if (curLock === cat.id) drawLockFloorRing(cx3, cz3, 0.38, isPaid ? C.paidTop : C.recTop)

          pushPrism(faces, ctx, cx3, cz3, 0.035 + lift, 0.035 + lift + h3, 0.20, 0.20,
            isPaid ? C.paidTop : C.recTop, isPaid ? C.paidSide : C.recSide, isPaid ? C.paidDark : C.recDark,
            proj, active ? 0.98 : 0.86, active)
          if (i < 3 || active) {
            pushScanSlice(faces, ctx, cx3, cz3, 0.05 + lift + ((t * 0.45 + i * 0.2) % 1) * h3, 0.22, 0.22,
              isPaid ? C.paidTop : C.recTop, proj, 0.84)
            drawDiamondBeacon(ctx, cx3, 0.20 + lift + h3 + Math.sin(t * 2.2 + i) * 0.03, cz3, 0.068, t * 1.8 + i,
              cat.link ? C.gold : isPaid ? C.paidTop : C.recTop, proj)
          }
          const topPt = proj([cx3, 0.12 + lift + h3, cz3])
          hits.push({
            id: cat.id, label: cat.label, x: topPt.x, y: topPt.y + 14 * topPt.s, r: Math.max(18, 25 * topPt.s),
            wx: cx3, wz: cz3, weightKg: cat.weightKg, sharePct: cat.sharePct,
            insight: cat.insight, kind: cat.kind, link: cat.link
          })
          if (cat.link) {
            drawCometArc(ctx, [cx3, 0.32 + h3 * 0.65, cz3], [cx3 * 0.45, 1.56, cz3 * 0.45], [0, 1.04, 0], C.gold, [255, 250, 224], proj, t, 0, active, 2)
            drawReticle(ctx, topPt.x, topPt.y + 14 * topPt.s, 23 * topPt.s, 'rgba(248,196,68,0.88)', -t * 0.75)
          }
          if (i < 4 || active) {
            labelsToDraw.push({ x: topPt.x, y: topPt.y - 24, anchorY: topPt.y, text: cat.link ? cat.label + ' ›' : cat.label, sub: fmt(cat.weightKg, 1) + ' kg', color: isPaid ? '#ffd28a' : '#8ef7d2', active, z: topPt.z })
          }
        })
      }

      // Painter-sort all 3D faces back-to-front
      faces.sort((a, b) => b.z - a.z)
      for (const f of faces) f.draw()

      // Dual Nested 3D Polyhedral AI Quantum Brain: Outer Icosahedron + Inner Octahedron
      const centerY = 1.04 + Math.sin(t * 1.45) * 0.05
      const icoSpin = t * 0.48
      const icoR = 0.36
      const icoPts = ICO_V.map(v => {
        const rx = v[0] * Math.cos(icoSpin) - v[2] * Math.sin(icoSpin)
        const rz = v[0] * Math.sin(icoSpin) + v[2] * Math.cos(icoSpin)
        const ry = v[1] * Math.cos(0.32) - rz * Math.sin(0.32)
        const rz2 = v[1] * Math.sin(0.32) + rz * Math.cos(0.32)
        return proj([rx * icoR, centerY + ry * icoR, rz2 * icoR])
      })
      ctx.save()
      for (const [a, b] of ICO_E) {
        const depth = (icoPts[a].z + icoPts[b].z) * 0.5
        const alpha = clamp(0.68 - depth * 0.14, 0.24, 0.85)
        ctx.strokeStyle = rgba(C.cyan, alpha)
        ctx.lineWidth = alpha > 0.58 ? 1.15 : 0.72
        ctx.beginPath(); ctx.moveTo(icoPts[a].x, icoPts[a].y); ctx.lineTo(icoPts[b].x, icoPts[b].y); ctx.stroke()
      }
      ctx.restore()

      const innerSpin = -t * 0.92
      const oPts = OCTA_V.map(v => {
        const rx = v[0] * Math.cos(innerSpin) - v[2] * Math.sin(innerSpin)
        const rz = v[0] * Math.sin(innerSpin) + v[2] * Math.cos(innerSpin)
        return proj([rx * 0.21, centerY + v[1] * 0.21, rz * 0.21])
      })
      ctx.save()
      ctx.strokeStyle = rgba(C.gold, 0.88)
      ctx.lineWidth = 1.1
      for (const [a, b] of OCTA_E) {
        ctx.beginPath(); ctx.moveTo(oPts[a].x, oPts[a].y); ctx.lineTo(oPts[b].x, oPts[b].y); ctx.stroke()
      }
      ctx.restore()

      // 3 tilted counter-rotating gyroscopic rings + trailing 3-point comet photon beads
      drawRing3D(ctx, 0.98, centerY, 0.36, 0.16 * Math.sin(t * 0.7), proj, rgba(C.cyan, 0.52), 1.3)
      drawRing3D(ctx, 0.80, centerY, -0.26 * Math.cos(t * 0.58), 0.38, proj, 'rgba(248,196,68,0.56)', 1.15, [10, 6])
      drawRing3D(ctx, 0.62, centerY, 0.18, -0.32 * Math.sin(t * 0.8), proj, 'rgba(32,220,160,0.44)', 1, [4, 5])
      for (let i = 0; i < 3; i++) {
        const rr = [0.98, 0.80, 0.62][i]
        const baseAng = t * (i % 2 === 0 ? 1.45 : -1.75) + i * 2.1
        for (let trail = 2; trail >= 0; trail--) {
          const ang = baseAng - (i % 2 === 0 ? 1 : -1) * trail * 0.12
          const rx = Math.cos(ang) * rr, rz = Math.sin(ang) * rr
          const ry = i === 0 ? Math.sin(ang) * rr * 0.36 + Math.cos(ang) * rr * 0.16 * Math.sin(t * 0.7)
            : i === 1 ? Math.sin(ang) * rr * -0.26 * Math.cos(t * 0.58) + Math.cos(ang) * rr * 0.38
            : Math.sin(ang) * rr * 0.18 + Math.cos(ang) * rr * -0.32 * Math.sin(t * 0.8)
          const bp = proj([rx, centerY + ry, rz])
          ctx.beginPath()
          ctx.arc(bp.x, bp.y, trail === 0 ? 3.2 : 2.1 - trail * 0.4, 0, Math.PI * 2)
          ctx.fillStyle = rgba(i === 1 ? C.gold : i === 2 ? C.recTop : C.ice, trail === 0 ? 0.96 : 0.48 - trail * 0.15)
          ctx.fill()
        }
      }

      // Plasma core sphere + crisp central HUD plaque
      const corePt = proj([0, centerY, 0])
      const haloR = Math.max(28, baseScale * 0.48)
      const cg = ctx.createRadialGradient(corePt.x, corePt.y, 2, corePt.x, corePt.y, haloR)
      cg.addColorStop(0, 'rgba(255,244,196,0.80)')
      cg.addColorStop(0.28, 'rgba(41,208,255,0.44)')
      cg.addColorStop(0.65, 'rgba(18,112,240,0.16)')
      cg.addColorStop(1, 'rgba(10,88,208,0)')
      ctx.fillStyle = cg
      ctx.beginPath(); ctx.arc(corePt.x, corePt.y, haloR, 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.arc(corePt.x, corePt.y, Math.max(5.5, 7 * corePt.s), 0, Math.PI * 2)
      ctx.fillStyle = '#fff6d1'; ctx.fill()

      ctx.save()
      const coreText = m.hasTotal ? `${fmt(m.total, 1)} kg` : '—'
      const coreFs = Math.round(clamp(baseScale * 0.195, 12, 18.5))
      ctx.font = `700 ${coreFs}px "Bahnschrift","Segoe UI",sans-serif`
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      const tw = ctx.measureText(coreText).width + 20
      const th = 24
      ctx.fillStyle = 'rgba(4,12,28,0.90)'
      ctx.beginPath(); ctx.roundRect(corePt.x - tw / 2, corePt.y - th - 12, tw, th, 5); ctx.fill()
      ctx.strokeStyle = 'rgba(248,196,68,0.70)'
      ctx.lineWidth = 1.1; ctx.stroke()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(coreText, corePt.x, corePt.y - 24)
      ctx.restore()

      // Floating holographic leader-line labels
      const compact = w < 360
      const shown = compact ? labelsToDraw.filter((_, i) => labelsToDraw[i].active || i < 2) : labelsToDraw
      shown.sort((a, b) => b.z - a.z)
      for (const lbl of shown) {
        const lx = clamp(lbl.x, 48, w - 48)
        const ly = clamp(lbl.y, 24, h - 24)
        const lh = lbl.sub ? 29 : 18
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(lbl.x, clamp(lbl.anchorY, 4, h - 4))
        ctx.lineTo(lx, ly > lbl.anchorY ? Math.max(4, ly - lh / 2 - 4) : Math.min(h - 4, ly + 12))
        ctx.strokeStyle = lbl.active ? lbl.color : 'rgba(148,197,255,0.36)'
        ctx.lineWidth = 0.85; ctx.stroke()
        ctx.font = `${lbl.active ? 700 : 600} ${lbl.active ? 12 : 11}px "Segoe UI","Microsoft YaHei UI",sans-serif`
        ctx.textAlign = 'center'
        const lw = Math.max(ctx.measureText(lbl.text).width, lbl.sub ? ctx.measureText(lbl.sub).width : 0) + 14
        ctx.fillStyle = lbl.active ? 'rgba(8,24,52,0.96)' : 'rgba(4,12,28,0.90)'
        ctx.beginPath(); ctx.roundRect(lx - lw / 2, ly - lh / 2 - 4, lw, lh, 5); ctx.fill()
        ctx.strokeStyle = lbl.active ? lbl.color : 'rgba(148,197,255,0.30)'
        ctx.lineWidth = lbl.active ? 1.2 : 0.75; ctx.stroke()
        ctx.fillStyle = lbl.active ? '#ffffff' : '#dcecff'
        ctx.fillText(lbl.text, lx, ly - (lbl.sub ? 6 : 0))
        if (lbl.sub) {
          ctx.font = '600 10.5px "Bahnschrift","Segoe UI",sans-serif'
          ctx.fillStyle = lbl.color
          ctx.fillText(lbl.sub, lx, ly + 8)
        }
        ctx.restore()
      }

      // 4. Tactical Peripheral Canvas HUD
      // Double-line sci-fi corner viewfinder brackets
      const bl = 13, bp = 7
      const corners: [number, number, number, number][] = [
        [bp, bp, 1, 1], [w - bp, bp, -1, 1], [bp, h - bp, 1, -1], [w - bp, h - bp, -1, -1]
      ]
      for (const [x, y, dx, dy] of corners) {
        ctx.strokeStyle = 'rgba(41,208,255,0.56)'
        ctx.lineWidth = 1.3
        ctx.beginPath(); ctx.moveTo(x, y + dy * bl); ctx.lineTo(x, y); ctx.lineTo(x + dx * bl, y); ctx.stroke()
        ctx.strokeStyle = 'rgba(248,196,68,0.34)'
        ctx.lineWidth = 0.85
        ctx.beginPath(); ctx.moveTo(x + dx * 3, y + dy * (bl - 4)); ctx.lineTo(x + dx * 3, y + dy * 3); ctx.lineTo(x + dx * (bl - 4), y + dy * 3); ctx.stroke()
      }

      // Vertical elevation scale ticks on left & right edges
      if (w >= 520) {
        ctx.strokeStyle = 'rgba(120,188,248,0.22)'
        ctx.lineWidth = 0.9
        for (let i = 0; i < 9; i++) {
          const yy = h * 0.22 + (i / 8) * h * 0.56
          const tick = i % 2 === 0 ? 7 : 4
          ctx.beginPath(); ctx.moveTo(7, yy); ctx.lineTo(7 + tick, yy); ctx.stroke()
          ctx.beginPath(); ctx.moveTo(w - 7, yy); ctx.lineTo(w - 7 - tick, yy); ctx.stroke()
        }
      }

      // Top-left tactical telemetry & 30-day mini pulse spectrum (thresholded for laptop clearance)
      if (w >= 420 && h >= 285) {
        const azm = (((-cam.yaw * 180 / Math.PI) % 360) + 360) % 360
        const elv = Math.round(cam.pitch * 180 / Math.PI)
        ctx.save()
        ctx.beginPath(); ctx.arc(20, 20, 3, 0, Math.PI * 2)
        ctx.fillStyle = animating ? '#20dca0' : '#f8c444'; ctx.fill()
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
        ctx.font = '700 10px "Bahnschrift","Segoe UI",sans-serif'
        ctx.fillStyle = 'rgba(156,220,255,0.88)'
        ctx.fillText('NEURAL-TWIN // 全域实时拓扑', 28, 20)
        ctx.font = '600 9.5px "Bahnschrift","Segoe UI",sans-serif'
        ctx.fillStyle = 'rgba(148,188,228,0.72)'
        ctx.fillText(`AZM ${String(Math.round(azm)).padStart(3, '0')}°  ELV ${String(elv).padStart(2, '0')}°  ${cam.zoom.toFixed(2)}×  ${curLock ? 'LOCKED' : 'ORBIT'}`, 17, 34)

        if (w >= 500 && h >= 240 && m.dailyValues.length > 1) {
          const maxD = Math.max(1, ...m.dailyValues)
          const bars = m.dailyValues.slice(-30)
          const sx = 17, sy = 62, bw = 2, gap = 1
          for (let i = 0; i < bars.length; i++) {
            const bh = Math.max(2, (bars[i] / maxD) * 18)
            ctx.fillStyle = i >= bars.length - 7 ? 'rgba(41,208,255,0.85)' : 'rgba(92,158,228,0.42)'
            ctx.fillRect(sx + i * (bw + gap), sy - bh, bw, bh)
          }
          ctx.font = '600 9px "Bahnschrift","Segoe UI",sans-serif'
          ctx.fillStyle = 'rgba(148,200,248,0.74)'
          ctx.fillText(`7D 均 ${fmt(m.avg7d, 0)} kg/d`, sx + bars.length * (bw + gap) + 6, sy - 6)
        }
        ctx.restore()
      }

      // Top-right tactical azimuth radar minimap
      if (w >= 480 && h >= 230) {
        const rx = w - 34, ry = 34, rr = 20
        ctx.save()
        ctx.fillStyle = 'rgba(4,12,28,0.72)'
        ctx.beginPath(); ctx.arc(rx, ry, rr, 0, Math.PI * 2); ctx.fill()
        ctx.strokeStyle = 'rgba(41,208,255,0.38)'; ctx.lineWidth = 1; ctx.stroke()
        ctx.strokeStyle = 'rgba(148,197,255,0.18)'; ctx.lineWidth = 0.65
        ctx.beginPath(); ctx.moveTo(rx - rr, ry); ctx.lineTo(rx + rr, ry); ctx.moveTo(rx, ry - rr); ctx.lineTo(rx, ry + rr); ctx.stroke()
        // Camera viewing wedge
        const viewA = -cam.yaw - Math.PI / 2
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.arc(rx, ry, rr - 1, viewA - 0.36, viewA + 0.36); ctx.closePath()
        ctx.fillStyle = 'rgba(41,208,255,0.22)'; ctx.fill()
        // 4 live workshop blips
        FACTORY_COORDS.forEach(([bx, bz], i) => {
          const dept = m.depts[i]
          const br = 0.33
          const px = rx + bx * br * Math.cos(cam.yaw) - bz * br * Math.sin(cam.yaw)
          const py = ry + (bx * br * Math.sin(cam.yaw) + bz * br * Math.cos(cam.yaw))
          ctx.beginPath(); ctx.arc(px, py, 2, 0, Math.PI * 2)
          ctx.fillStyle = dept && dept.paidKg >= dept.recoveryKg ? '#ffbe66' : '#64f5c8'
          ctx.fill()
        })
        ctx.restore()
      }

      hitsRef.current = hits
      if (animating) {
        t += 0.016
        raf = requestAnimationFrame(render)
      }
    }

    const redrawOnce = () => {
      if (reduce || pausedRef.current) {
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(render)
      }
    }

    resize()
    render()
    const obs = new ResizeObserver(() => { resize(); if (reduce || pausedRef.current) render() })
    obs.observe(stage)

    const findHit = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      const mx = clientX - rect.left, my = clientY - rect.top
      let best: HitTarget | null = null, bestD = Infinity
      for (const hit of hitsRef.current) {
        const d = Math.hypot(mx - hit.x, my - hit.y)
        if (d <= hit.r && d < bestD) { best = hit; bestD = d }
      }
      return best
    }
    const onDown = (e: PointerEvent) => {
      dragRef.current = { active: true, moved: false, lx: e.clientX, ly: e.clientY }
      canvas.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (d.active) {
        const dx = e.clientX - d.lx, dy = e.clientY - d.ly
        if (Math.hypot(dx, dy) > 2) d.moved = true
        d.lx = e.clientX; d.ly = e.clientY
        camRef.current.tyaw += dx * 0.0085
        camRef.current.tpitch = clamp(camRef.current.tpitch + dy * 0.006, 0.16, 1.12)
        redrawOnce()
        return
      }
      const hit = findHit(e.clientX, e.clientY)
      const nextId = hit?.id ?? null
      if (nextId !== hoverIdRef.current) {
        hoverIdRef.current = nextId
        setHovered(hit)
        canvas.style.cursor = hit?.link ? 'pointer' : hit ? 'pointer' : 'grab'
        redrawOnce()
      }
    }
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current
      d.active = false
      if (!d.moved) {
        const hit = findHit(e.clientX, e.clientY)
        if (hit?.link) { location.hash = link; return }
        if (hit) {
          if (lockedIdRef.current === hit.id) {
            lockedIdRef.current = null
            setLockedId(null)
          } else {
            lockedIdRef.current = hit.id
            setLockedId(hit.id)
            camRef.current.tyaw = -Math.atan2(hit.wx, hit.wz) - 0.35
          }
          setHovered(hit)
          redrawOnce()
        } else {
          lockedIdRef.current = null
          setLockedId(null)
          setHovered(null)
          redrawOnce()
        }
      }
    }
    const onLeave = () => {
      dragRef.current.active = false
      hoverIdRef.current = null
      setHovered(null)
      canvas.style.cursor = 'grab'
      redrawOnce()
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      camRef.current.tzoom = clamp(camRef.current.tzoom - e.deltaY * 0.0008, 0.72, 1.48)
      redrawOnce()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); camRef.current.tyaw -= 0.18; redrawOnce() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); camRef.current.tyaw += 0.18; redrawOnce() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); camRef.current.tpitch = clamp(camRef.current.tpitch + 0.1, 0.16, 1.12); redrawOnce() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); camRef.current.tpitch = clamp(camRef.current.tpitch - 0.1, 0.16, 1.12); redrawOnce() }
      else if (e.key === 'r' || e.key === 'R') { resetView(); redrawOnce() }
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onLeave)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('keydown', onKey)
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      obs.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onLeave)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('keydown', onKey)
    }
  }, [link, mode, model, paused])

  const activeTarget = hovered ?? (lockedId ? hitsRef.current.find(h => h.id === lockedId) ?? null : null)

  return <section className="panel surface twin-panel" aria-labelledby={titleId}>
    <div className="panel-heading twin-head">
      <h2 id={titleId}>智慧固废 3D 决策中枢</h2>
      <div className="twin-modes" role="group" aria-label="3D 视图模式">
        {MODES.map(m => <button key={m.id} type="button" aria-pressed={mode === m.id}
          onClick={() => setMode(m.id)}>{m.label}</button>)}
      </div>
    </div>
    <div className="twin-stage" ref={stageRef}>
      <canvas ref={canvasRef} tabIndex={0} role="img"
        aria-label={`智慧固废 3D 决策中枢交互视图，总重量 ${model.hasTotal ? fmt(model.total, 1) + ' kg' : '暂无'}，付费处置 ${pct(model.paidShare, 1)}，变卖回收 ${pct(model.recShare, 1)}。支持拖曳旋转、滚轮缩放、点击锁定聚焦与方向键操作。`} />
      <div className="twin-tools">
        <button type="button" className="twin-btn" onClick={() => setPaused(v => !v)}>{paused ? '开启巡航' : '暂停巡航'}</button>
        <button type="button" className="twin-btn" onClick={resetView}>重置视角</button>
      </div>
      {activeTarget && <div className="twin-card" role="status" aria-live="polite">
        <b>{activeTarget.label}{activeTarget.link ? ' · 点击下钻产线' : lockedId === activeTarget.id ? ' · 已锁定聚焦' : ''}</b>
        <div><span>重量占比</span><strong>{fmt(activeTarget.weightKg, 1)} kg · {pct(activeTarget.sharePct, 1)}</strong></div>
        {activeTarget.paidKg !== undefined && <div><span>付费 / 回收</span><strong>{fmt(activeTarget.paidKg, 1)} / {fmt(activeTarget.recoveryKg, 1)} kg</strong></div>}
        {activeTarget.insight && <div><span>AI 诊断</span><strong>{activeTarget.insight}</strong></div>}
      </div>}
    </div>
    <div className="twin-foot">
      <span className="twin-pill paid">付费 {pct(model.paidShare, 1)}</span>
      <span className="twin-pill rec">回收 {pct(model.recShare, 1)}</span>
      {model.chips && <a className="twin-pill lever" href={link}>首要痛点 {model.chips.label} {pct(model.chips.sharePct, 1)} ›</a>}
      <span className="twin-hint">拖曳360° · 点击锁定</span>
    </div>
  </section>
}
