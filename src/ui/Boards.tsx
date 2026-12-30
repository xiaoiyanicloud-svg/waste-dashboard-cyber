import { useState } from 'react'
import type { ReactNode } from 'react'
import { groups } from '../data/contract.ts'
import type { Board, Matrix } from '../data/contract.ts'
import { Chart } from './Chart.tsx'
import { Bridge, Donut, ProcessBars, RankingBars, TopTable } from './Distribution.tsx'
import { TwinCore } from './TwinCore.tsx'
import { fmt, Issue, Mark, Panel, pct, useBoard } from './base.tsx'

function Contour(){
  return <svg className="contour" aria-hidden="true" viewBox="0 0 190 132" fill="none">
    {Array.from({length:14},(_,i)=>
      <path key={i} stroke={i%4===0?'#f4bd41':'#78d7ff'} strokeOpacity={i%4===0?'.42':'.30'} strokeWidth={i%4===0?'1':'.8'}
        d={`M${7+i*5.85} ${118-i*1.75} C${37+i*3.4} ${39-i*.3} ${115+i*.5} ${3+i*1.7} 180 ${34+i*4.6} C${138+i*.7} ${117-i*1.1} ${52+i*4.1} ${134-i*2} ${7+i*5.85} ${118-i*1.75}`}/>)}
  </svg>
}
type MetricProps={
  title:string,name:string,number:string,unit?:string,primary?:boolean,children?:ReactNode,definition?:string|undefined
}
function Metric({name,title,number,unit,primary,children,definition}:MetricProps){
  const {issues,demo}=useBoard()
  const absent=number==='—'
  return <section data-field={name} className={'surface metric'+(primary?' hero':'')}
    title={definition||(absent&&demo?'原稿未提供数值或计算口径':title)}>
    {primary&&<Contour/>}<h2>{title}</h2>
    {issues[name]?<Issue name={name}/>:<>
      <div className={'metric-value'+(number.length>11?' small-value':'')}>
        <strong>{number}</strong>{unit&&<span>{unit}</span>}
      </div>
      {children&&<div className="metric-foot">{children}</div>}
    </>}
  </section>
}
function ShareBar({value,color}:{value:number|null,color:string}){
  return <>占比 <b>{pct(value,1)}</b><span className="share-track" aria-hidden="true">
    <i style={{width:(value??0)+'%',background:color}}/></span></>
}
function MatrixPanel({name,title,data,kind,colors,className=''}:{
  name:string,title:string,data:Matrix|null,kind:'stack'|'daily'|'series'|'pae'|'overweight',
  colors?:string[],className?:string
}){
  const mtd=name.endsWith('MtdByDept')
  const unit=data?.unit??''
  const caption=[mtd?'MTD':'',unit==='%'&&title.includes('%')?'':unit].filter(Boolean).join(' · ')
  return <Panel name={name} title={title} extra={caption&&<span className="unit">{caption}</span>}
    className={'chart-panel '+kind+' '+className}>
    {data&&<Chart data={data} kind={kind} label={title} colors={colors}/>}
  </Panel>
}
const paid=['#d96528','#f0963e','#f5cb75']
const recovered=['#0f9e79','#2bd4a4','#96efd5']
const departments=['#2f8bff','#20c9a6','#7fa8d9','#928bf5','#38bdf8','#f4bd41',
  '#eb8a3e','#e06c88','#68d3b8','#5b85e0','#a2be78','#c28cc4']
export function SolidBoard({data:d,link}:{data:Board<'solid'>,link:string}){
  const mom=d.monthlyWeight?.momPct
  return <>
    <div className="kpis four">
      <Metric name="monthlyWeight" title="本月废料总重量" number={fmt(d.monthlyWeight?.weightKg)} unit="kg" primary>
        <span>{mom==null?'—':(mom>0?'↑ ':mom<0?'↓ ':'')+pct(Math.abs(mom),1)}</span>环比上月
      </Metric>
      <Metric name="categoryCount" title="废料分类数" number={fmt(d.categoryCount,0)} unit="类">覆盖全部在用分类</Metric>
      <Metric name="paidDisposal" title="付费环保处置" number={fmt(d.paidDisposal?.weightKg)} unit="kg">
        <ShareBar value={d.paidDisposal?.sharePct??null} color="var(--orange)"/>
      </Metric>
      <Metric name="resaleRecovery" title="变卖回收（浪费品）" number={fmt(d.resaleRecovery?.weightKg)} unit="kg">
        <ShareBar value={d.resaleRecovery?.sharePct??null} color="var(--green)"/>
      </Metric>
    </div>
    <div className="solid-grid">
      <MatrixPanel name="disposalMtdByDept" data={d.disposalMtdByDept} title="环保处置对比" kind="stack" colors={paid} className="solid-disposal"/>
      <TwinCore data={d} link={link}/>
      <Panel name="top3" title="TOP3 数据" className="solid-top3">{d.top3&&<TopTable data={d.top3}/>}</Panel>
      <MatrixPanel name="recoveryMtdByDept" data={d.recoveryMtdByDept} title="回收处置对比" kind="stack" colors={recovered} className="solid-recovery"/>
      <MatrixPanel name="deptCategoryStacks" data={d.deptCategoryStacks} title="部门 × 分类废料分布（堆叠）" kind="stack" colors={departments} className="solid-stacks"/>
      <Panel name="categoryRanking" title="各分类废料重量排行" className="rank-panel solid-rank"
        extra={<div className="rank-key"><span><Mark color="var(--orange)"/>付费处置</span>
          <span><Mark color="var(--green)"/>变卖回收</span><span className="unit">kg</span></div>}>
        {d.categoryRanking&&<RankingBars data={d.categoryRanking} link={link}/>}
      </Panel>
      <MatrixPanel name="wasteLast30Days" data={d.wasteLast30Days} title="近 30 天废料重量趋势" kind="daily" className="solid-daily"/>
    </div>
  </>
}
const ratios=[
  ['potatoStarchSharePct','废土豆/淀粉总浪费占比'],
  ['beforeFryerSharePct','Before Fryer 废薯占比'],
  ['afterSsnSharePct','After SSN 废薯占比'],
  ['otherLossSharePct','Loss-Other 总浪费占比']
] as const
export function LineBoard({data:d}:{data:Board<'line'>}){
  return <>
    <div className="kpis five">
      <Metric name="totalWaste" title="Total Waste" number={fmt(d.totalWaste?.value,2)}
        unit={d.totalWaste?.unit??''} primary definition={d.totalWaste?.definition}/>
      {ratios.map(([name,title])=><Metric key={name} name={name} title={title}
        number={fmt(d[name]?.value,2)} unit="%" definition={d[name]?.definition}/>)}
    </div>
    <div className="graph-grid">
      <Panel name="chipByInspection" title="废薯片 · 检测项分布">
        <Donut data={d.chipByInspection} variant="inspection"/>
      </Panel>
      <Panel name="chipByProcess" title="各工序浪费分布（废薯片）" extra={<span className="unit">kg</span>}>
        {d.chipByProcess&&<ProcessBars data={d.chipByProcess}/>}
      </Panel>
      <MatrixPanel name="wasteTrends" data={d.wasteTrends} title="各项浪费趋势" kind="series"/>
      <Panel name="otherLossBreakdown" title="浪费结构占比（Other loss）">
        <p className="chart-note">除废薯片之外的浪费</p>
        <Donut data={d.otherLossBreakdown} variant="loss"/>
      </Panel>
      <Panel name="chipVsOtherSolid" title="废薯片 vs 其他固废">
        <Donut data={d.chipVsOtherSolid} variant="vs"/>
      </Panel>
      <MatrixPanel name="chipLast30Days" data={d.chipLast30Days} title="废薯片近 30 天趋势" kind="daily"/>
    </div>
  </>
}
export function ScrapBoard({data:d}:{data:Board<'scrap'>}){
  const [bridgeMode,setBridgeMode]=useState<'bar'|'waterfall'>('bar')
  const max=Math.max(.01,...groups.map(g=>{
    const row=d[`waterfalls.${g}`]
    return Math.max(row?.totalPct??0,row?.steps.reduce((s,v)=>s+(v.sharePct??0),0)??0)
  }))
  return <div className="scrap-grid">
    <Panel name="shiftShares" title="三个班（甲、乙、丙）浪费占比" extra={<span className="minor">随筛选联动</span>}>
      <Donut data={d.shiftShares} variant="shift"/>
    </Panel>
    <MatrixPanel name="shiftWasteTrend" data={d.shiftWasteTrend} title="班次浪费趋势" kind="series" className="shift-trend"/>
    <MatrixPanel name="paeTrend" data={d.paeTrend} title="PAE% 趋势" kind="pae"/>
    <MatrixPanel name="overweightTrend" data={d.overweightTrend} title="超重% 趋势" kind="overweight"/>
    <section className={'surface waterfalls '+(bridgeMode==='bar'?'flat-mode':'')}>
      <div className="waterfalls-head">
        <h2>各工段浪费</h2>
        <span className="bridge-tip">{bridgeMode==='bar'?'均自 0% 基线起算，柱高按真实占比等比缩放':'累计瀑布：柱高为本项增量，顶部为叠加位置'}</span>
        <div className="twin-modes bridge-modes" role="group" aria-label="工段图视图模式">
          <button type="button" aria-pressed={bridgeMode==='bar'} onClick={()=>setBridgeMode('bar')}>对比柱图</button>
          <button type="button" aria-pressed={bridgeMode==='waterfall'} onClick={()=>setBridgeMode('waterfall')}>累加瀑布</button>
        </div>
      </div>
      <div className="bridges">
        {groups.map(g=><Bridge key={g} group={g} limit={max} data={d[`waterfalls.${g}`]} mode={bridgeMode}/>)}
      </div>
    </section>
  </div>
}
