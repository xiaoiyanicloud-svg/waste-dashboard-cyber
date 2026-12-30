import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { shifts } from '../data/contract.ts'

export const BoardContext = createContext<{demo:boolean,issues:Record<string,string>,retry:()=>void}>({
  demo:false,issues:{},retry:()=>{}
})
export function useBoard(){return useContext(BoardContext)}
export const palette = ['#29c7ff','#20dca0','#f4bd41','#928bf5','#e36a84','#3b94ff','#8ccf72','#cf7eb5','#6ca0dc','#2cc2b2','#e89254','#7e8ee0']
export const shiftColors = ['#29c7ff','#20dca0','#f4bd41']
export function colorFor(label:string,i:number,colors:string[]=palette) {
  const ix = shifts.findIndex(s=>s===label)
  return ix>=0 ? shiftColors[ix] : colors[i%colors.length]
}
const formats = new Map<number,Intl.NumberFormat>()
export function fmt(val:number|null|undefined, digits=1) {
  if(val==null || !Number.isFinite(val)) return '—'
  const format=formats.get(digits) ?? new Intl.NumberFormat('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
  formats.set(digits,format)
  return format.format(val)
}
export const compact=(n:number|null, digits=2) => n==null?'—':fmt(n,digits).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
export const pct=(n:number|null, digits=2) => n==null?'—':fmt(n,digits)+'%'
export const short=(s:string,len:number)=>s.length>len?s.slice(0,Math.max(1,len-1))+'…':s
export const cssVars=(values:Record<string,string|number>)=>values as CSSProperties
export function Chevron({direction='down'}:{direction?:'left'|'right'|'down'}){
  return <svg className={'chevron '+direction} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 6 8 10.5 12.5 6" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}
export function Mark({color}:{color:string}){
  return <i aria-hidden="true" className="mark" style={{background:color}}/>
}
export function Empty({children='暂无数据'}:{children?:ReactNode}){
  return <div className="empty">{children}</div>
}
export function Issue({name}:{name:string}) {
  const {issues,retry}=useBoard()
  return <div role="status" className="issue"><span>{issues[name]}</span>
    <button type="button" onClick={retry}>重试</button></div>
}

export function Panel({name,title,extra,children,className=''}:{
  name:string,title:string,extra?:ReactNode,children:ReactNode,className?:string
}){
  const {issues}=useBoard()
  const id=useId()
  return <section data-field={name} aria-labelledby={id} className={'panel surface '+className}>
    <div className="panel-heading"><h2 id={id}>{title}</h2>{extra}</div>
    {issues[name]?<Issue name={name}/>:children??<Empty/>}
  </section>
}
export function useSize() {
  const ref=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState({width:0,height:0})
  useLayoutEffect(()=>{
    const el=ref.current
    if(!el) return
    const read=()=>{
      const width=el.clientWidth,height=el.clientHeight
      setSize(prev=>prev.width===width&&prev.height===height?prev:{width,height})
    }
    read()
    const observer=new ResizeObserver(read)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  return {ref,...size}
}

type LegendItem={label:string,id:string}
export function Legend({items,colors,limit=7}:{items:LegendItem[],colors?:string[]|undefined,limit?:number}) {
  const [index,change]=useState(0)
  const count=Math.ceil(items.length/limit)
  const page=Math.max(0,Math.min(index,count-1))
  const offset=page*limit
  const heading=useId()
  useEffect(()=>change(0),[items])
  const content=items.slice(offset,offset+limit)
  return <div id={heading} className={'legend '+(items.length>3?'paged':'')}>
    {content.map((s,i)=><span key={s.id} title={s.label}>
      <Mark color={colorFor(s.label,i+offset,colors)}/><span>{s.label}</span>
    </span>)}
    {count>1&&<div className="pager">
      <button type="button" aria-controls={heading} disabled={page===0} aria-label="上一页图例" onClick={()=>change(page-1)}>
        <Chevron direction="left"/></button>
      <span aria-live="polite">{page+1} / {count}</span>
      <button type="button" aria-controls={heading} disabled={page===count-1} aria-label="下一页图例" onClick={()=>change(page+1)}>
        <Chevron direction="right"/></button>
    </div>}
  </div>
}
