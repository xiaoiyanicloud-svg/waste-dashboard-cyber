import * as z from 'zod'

// The deployed dashboard also works under a CSP without unsafe-eval.
z.config({ jitless: true })

export const pages = ['solid', 'line', 'scrap'] as const
export const lines = ['STAX-1', 'PCS0'] as const
export const shifts = ['甲班', '乙班', '丙班'] as const
export const groups = ['ALL', ...shifts] as const
export type Page = typeof pages[number]
export type Group = typeof groups[number]
export type Filter = {
  line: typeof lines[number]
  period: string
  shift: '' | typeof shifts[number]
  inspection: string
}

const label = z.string().trim().min(1).max(100)
const amount = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER)
const weight = amount.nullable()
const pct = z.number().min(0).max(100).nullable()
const measurement = z.object({ value: weight, unit: label, definition: label.optional() })
const share = z.object({ value: pct, definition: label.optional() })
const summary = z.object({ weightKg: weight, sharePct: pct })
const category = z.object({ id: label, label })
const unique = (rows: {id: string}[]) => new Set(rows.map(r => r.id)).size === rows.length
const optionList = z.array(category).max(500).refine(unique)
export const catalogSchema = z.object({
  years: z.array(z.number().int().min(1900).max(9999)).min(1).max(250)
    .refine(v => new Set(v).size === v.length),
  inspections: optionList
})
export type Catalog = z.infer<typeof catalogSchema>

// Null points are gaps, not zero. Matrix rows share the same ordered set of labels.
const matrix = z.object({
  labels: z.array(label).max(500),
  unit: z.string().max(24),
  series: z.array(category.extend({ values: z.array(weight).max(500) })).max(60).refine(unique)
}).refine(d => d.series.every(row => row.values.length === d.labels.length), '坐标数量不匹配')
const daily = matrix.refine(d => d.labels.length <= 30 && d.series.length <= 1 && d.unit === 'kg')
const trendPct = matrix.refine(d => d.series.length <= 1 && d.unit === '%')
const breakdown = z.array(category.extend({ sharePct: pct })).max(150).refine(unique)
  .refine(rows => !rows.length || rows.some(r => r.sharePct === null) ||
    Math.abs(rows.reduce((t, r) => t + (r.sharePct ?? 0), 0) - 100) <= 0.5 ||
    rows.every(r => r.sharePct === 0), '占比合计异常')
const steps = z.object({
  steps: z.array(category.extend({ sharePct: pct })).max(40).refine(unique),
  totalPct: pct
})
const top = z.object({
  productionPeriod: label,
  warehousePeriod: label,
  rows: z.array(category.extend({ productionT: weight, warehouseT: weight })).max(500).refine(unique)
})
const ranking = z.array(category.extend({
  weightKg: weight, treatment: z.enum(['paid','recovery']).nullable()
})).max(500).refine(unique)
const process = z.array(category.extend({ weightKg: weight })).max(150).refine(unique)

export const fields = {
  solid: {
    monthlyWeight: z.object({ weightKg: weight, momPct: z.number().nullable() }),
    categoryCount: z.number().int().nonnegative(),
    paidDisposal: summary,
    resaleRecovery: summary,
    disposalMtdByDept: matrix,
    recoveryMtdByDept: matrix,
    top3: top,
    deptCategoryStacks: matrix,
    categoryRanking: ranking,
    wasteLast30Days: daily
  },
  line: {
    totalWaste: measurement,
    potatoStarchSharePct: share,
    beforeFryerSharePct: share,
    afterSsnSharePct: share,
    otherLossSharePct: share,
    chipByInspection: breakdown,
    chipByProcess: process,
    wasteTrends: matrix,
    otherLossBreakdown: breakdown,
    chipVsOtherSolid: breakdown,
    chipLast30Days: daily
  },
  scrap: {
    shiftShares: breakdown,
    shiftWasteTrend: matrix,
    paeTrend: trendPct,
    overweightTrend: trendPct,
    'waterfalls.ALL': steps,
    'waterfalls.甲班': steps,
    'waterfalls.乙班': steps,
    'waterfalls.丙班': steps
  }
} as const

export type Matrix = z.infer<typeof matrix>
export type Breakdown = z.infer<typeof breakdown>
export type Waterfall = z.infer<typeof steps>
export type Ranking = z.infer<typeof ranking>
export type Process = z.infer<typeof process>
export type Top = z.infer<typeof top>
export type Board<P extends Page> = {
  [K in keyof typeof fields[P]]: z.infer<typeof fields[P][K]> | null
}
export type Snapshot<P extends Page> = {
  values: Board<P>
  issues: Record<string, string>
  snapshotId: string
  asOf: string
}
export const envelope = z.object({
  snapshotId: label,
  asOf: z.iso.datetime({ offset: true }),
  data: z.record(z.string(), z.unknown())
})
export type Envelope = z.infer<typeof envelope>
export const fieldNames = (page: Page) => Object.keys(fields[page])
export function pickValue(data: Record<string, unknown>, field: string): unknown {
  const [root, child] = field.split('.')
  if (!child) return data[root]
  const children = data[root]
  if (children === null) return null
  return children && typeof children === 'object' ? (children as Record<string, unknown>)[child] : undefined
}
export function setValue(data: Record<string,unknown>, key: string, value: unknown) {
  const [root, child] = key.split('.')
  if (!child) data[root] = value
  else {
    const children = (data[root] ??= {}) as Record<string,unknown>
    children[child] = value
  }
}
// Only a failed field becomes unavailable. Invalid numbers never reach chart geometry.
export function decode<P extends Page>(page: P, input: unknown,
  transportIssues: Record<string,string> = {}): Snapshot<P> {
  const packet = envelope.parse(input)
  const schemas: Record<string, z.ZodType> = fields[page]
  const values: Record<string,unknown> = {}
  const issues = {...transportIssues}
  for (const [key, schema] of Object.entries(schemas)) {
    const value = pickValue(packet.data, key)
    if (issues[key] || value === null) {
      values[key] = null
      continue
    }
    const result = schema.safeParse(value)
    values[key] = result.success ? result.data : null
    if (!result.success) issues[key] = value === undefined ? '接口缺少字段' : '数据格式异常'
  }
  return { values: values as Board<P>, issues, snapshotId: packet.snapshotId, asOf: packet.asOf }
}
