import { useId, useState } from 'react'
import type { Breakdown, Group, Process, Ranking, Top, Waterfall } from '../data/contract.ts'
import { shifts } from '../data/contract.ts'
import { Chevron, colorFor, compact, cssVars, Empty, fmt, Issue, Mark, pct, shiftColors, useBoard } from './base.tsx'
import { parts } from './geometry.ts'

const ringPalettes = {
  inspection:['#eb8a3e','#3b94ff','#20dca0','#928bf5','#e06c88','#f4bd41'],
  vs:['#eb8a3e','#1e88ff'], loss:['#eb8a3e','#1e88ff','#20dca0','#928bf5','#f4bd41'],
  shift:shiftColors
}
export function Donut({data,variant}:{data:Breakdown|null,variant:keyof typeof ringPalettes}){
  const {demo}=useBoard()
  const [hover,setHover]=useState<number|null>(null)
  const wellId='well'+useId().replace(/:/g,'')
  const shift=variant==='shift',loss=variant==='loss'
  const illustrative=demo && !data && (loss||shift)
  if(!data?.length&&!illustrative)return <Empty/>
  const missingShift=demo&&shift&&data?.length===1&&data[0].sharePct===null
  const items:Breakdown = data ?? (shift?shifts.map(label=>({id:label,label,sharePct:null})):[])
  const values=illustrative?(shift?[33.81,22.16,44.03]:[65,35]):items.map(r=>r.sharePct??0)
  const colors=ringPalettes[variant]
  const sum=values.reduce((a,b)=>a+b,0)
  const valid=sum>0&&(illustrative || items.every(v=>v.sharePct!==null))
  let offset=0
  const middle=illustrative?(shift?'比例示意':'Other loss'):variant==='inspection'?'废薯片':shift?'班次分布':loss?'Other loss':''
  const highlighted=hover===null?undefined:items[hover]
  return <div className={'donut '+variant+(illustrative?' illustrative':'')+(items.length>6?' many':'')}>
    <div className="ring-wrap">
      <svg className="ring" aria-hidden="true" viewBox="0 0 220 220">
        <defs>
          <radialGradient id={wellId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#122a52" stopOpacity=".46"/>
            <stop offset="72%" stopColor="#071326" stopOpacity=".22"/>
            <stop offset="100%" stopColor="#030914" stopOpacity="0"/>
          </radialGradient>
        </defs>
        <circle cx="110" cy="110" r="103" fill="none" stroke="rgba(148,197,255,.20)" strokeWidth="1.5" strokeDasharray="1 5"/>
        <circle cx="110" cy="110" r="68" fill={'url(#'+wellId+')'} stroke="rgba(148,197,255,.14)" strokeWidth="1"/>
        <circle cx="110" cy="110" r="88" fill="none" stroke="rgba(148,197,255,.09)" strokeWidth="23"/>
        {valid&&values.map((v,i)=>{
          const length=v*100/sum
          const gap=length>=100?0:Math.min(.55,length*.16)
          const start=offset+gap/2
          offset+=length
          return <circle key={i} transform="rotate(-90 110 110)" cx="110" cy="110" r="88" pathLength="100"
            fill="none" strokeWidth={hover===i?27:23} stroke={colorFor(items[i]?.label??'',i,colors)}
            opacity={hover==null||hover===i?1:.38} strokeDasharray={(length-gap)+' '+(100-length+gap)}
            strokeDashoffset={-start} onPointerEnter={()=>{if(!illustrative)setHover(i)}} onPointerLeave={()=>setHover(null)}/>
        })}
      </svg>
      <div className="ring-center">
        {highlighted&&!illustrative?<><strong>{pct(highlighted.sharePct)}</strong><small>{highlighted.label}</small></>
          :<><strong>{valid?middle:missingShift?items[0].label:'—'}</strong>{illustrative&&loss&&<small>示意 · 分类待确认</small>}{missingShift&&<small>占比待确认</small>}</>}
      </div>
    </div>
    {items.length>0&&<div className="donut-labels">
      <ul>
        {items.map((item,i)=><li key={item.id} className={hover===i?'hovered':''}
          onPointerEnter={()=>setHover(i)} onPointerLeave={()=>setHover(null)}>
          <Mark color={colorFor(item.label,i,colors)}/>
          <span title={item.label}>{item.label}</span>
          <strong>{pct(item.sharePct)}</strong>
        </li>)}
      </ul>
      {(illustrative||missingShift)&&shift&&<p className="chart-note">原图使用早、中、晚班，与甲、乙、丙的对应关系待确认</p>}
    </div>}
  </div>
}

export function TopTable({data}:{data:Top}){
  if(!data.rows.length)return <Empty/>
  return <div className="ledger"><table aria-label="生产与仓库 TOP3 数据">
    <thead><tr><th scope="col">废料分类</th>
      <th scope="col">生产数据（t）<span>{data.productionPeriod}</span></th>
      <th scope="col">仓库数据（t）<span>{data.warehousePeriod}</span></th>
    </tr></thead>
    <tbody>{data.rows.map(r=><tr key={r.id}><th scope="row">{r.label}</th>
      {[r.productionT,r.warehouseT].map((v,i)=><td key={i} className={v===null?'missing':''}>{fmt(v,2)}</td>)}
    </tr>)}</tbody>
  </table></div>
}
export function RankingBars({data,link}:{data:Ranking,link:string}){
  const max=Math.max(0,...data.map(row=>row.weightKg??0))
  if(!data.length)return <Empty/>
  return <ol className="rank-list" aria-label="各分类废料重量，单位千克">
    {data.map(row=>{
      const chips=row.id==='chips'||row.label==='废薯片'
      const width=max?(row.weightKg??0)/max*100:0
      const type=row.treatment==='paid'?'付费处置':row.treatment==='recovery'?'变卖回收':'处置类型未提供'
      const content=<>
        <span className="rank-name">{row.label}{chips&&<Chevron direction="right"/>}</span>
        <span className="sr-only">{type}</span>
        <span className="bar-track"><i style={{width:width+'%'}} className={row.treatment??'unclassified'}/></span>
        <strong>{fmt(row.weightKg,1)}</strong>
      </>
      const title=row.label+' · '+type+' · '+fmt(row.weightKg,1)+' kg'
      return <li key={row.id}>
        {chips?<a className="rank-row" href={link} title={title+' · 进入二级专题'}>{content}<span className="sr-only">进入二级专题</span></a>
          :<div className="rank-row" title={title}>{content}</div>}
      </li>
    })}
  </ol>
}
export function ProcessBars({data}:{data:Process}){
  if(!data.length)return <Empty/>
  const highest=Math.max(...data.map(r=>r.weightKg??0),1)
  const power=10**Math.floor(Math.log10(highest))
  const max=Math.ceil(highest/power*2)/2*power
  return <div className="process">
    <p className="chart-note">按车间 / 工序环节统计总重量</p>
    <div className="process-rows">
      {data.map(r=><div key={r.id} className="process-row">
        <span>{r.label}</span>
        <span className="bar-track"><i style={{width:(r.weightKg??0)/max*100+'%',minWidth:r.weightKg?1:0}}/></span>
        <strong>{compact(r.weightKg)}</strong>
      </div>)}
    </div>
    <div className="process-axis" aria-hidden="true">
      {Array.from({length:6},(_,i)=><span key={i} style={{left:(i*20)+'%'}}>{compact(i/5*max)}</span>)}
    </div>
  </div>
}

export function Bridge({data,group,limit,mode='bar'}:{data:Waterfall|null,group:Group,limit:number,mode?:'bar'|'waterfall'}){
  const {issues}=useBoard()
  const name='waterfalls.'+group
  const color=group==='ALL'?'#3b8bff':group==='丙班'?'#f4bd41':shiftColors[shifts.indexOf(group)]
  const bars=data?[...data.steps,{id:'__total',label:'Scrap',sharePct:data.totalPct}]:[]
  const complete=data?.steps.every(step=>step.sharePct!=null)
  const stacked=mode==='waterfall'
  let cumulative=0
  return <section className="bridge" data-field={name} style={cssVars({'--team':color})} aria-label={group+'各工段浪费'}>
    <h3>{group}</h3>
    {issues[name]?<Issue name={name}/>:!data||!bars.length?<Empty/>:
      <div className="bridge-scroll">
        <div className="bridge-plot" style={{minWidth:bars.length>6?bars.length*59:undefined}}>
          {bars.map((row,i)=>{
            const total=i===bars.length-1,value=row.sharePct
            const base=total||!stacked||!complete?0:cumulative
            cumulative+=value??0
            const height=value!==null&&(total||!stacked||complete)?value/limit*100:0
            const text=total||!stacked?pct(value):value===null?'—':'+'+pct(value)
            return <div className={'bridge-col'+(total?' total':'')} key={i} title={row.label+' '+pct(value)+(stacked&&!total?'（累计 '+pct(cumulative)+'）':'')}>
              <div className="bridge-step" style={{bottom:base/limit*100+'%',height:height+'%'}}>
                {height>0&&<i/>}<strong>{text}</strong>
              </div>
              <div className="bridge-label">{parts(row.label).map((part,k)=><span key={k}>{part}</span>)}</div>
            </div>
          })}
        </div>
      </div>}
  </section>
}
