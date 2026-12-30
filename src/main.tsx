import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createSource, failureText } from './data/client.ts'
import type { DataSource } from './data/client.ts'
import { pages } from './data/contract.ts'
import type { Board, Catalog, Filter, Page, Snapshot } from './data/contract.ts'
import { defaults, parseRoute, routeFor } from './data/route.ts'
import { BoardContext } from './ui/base.tsx'
import { SolidBoard, LineBoard, ScrapBoard } from './ui/Boards.tsx'
import { Filters } from './ui/Filters.tsx'
import './theme.css'

declare global { interface Window { WASTE_DASHBOARD_CONFIG?:unknown } }
const nav={solid:'固废分析',line:'产线浪费',scrap:'Scrap 明细'}
const titles={solid:'废料统计看板',line:'产线浪费管理看板',scrap:'产线 Scrap 明细看板'}
function subscribe(listener:()=>void){
  window.addEventListener('hashchange',listener)
  return ()=>window.removeEventListener('hashchange',listener)
}
function Brand(){
  return <div className="brand" role="img" aria-label="PepsiCo">
    <svg aria-hidden="true" viewBox="0 0 54 36" fill="none">
      <path d="M1 21C8 9 24 0 51 3C38 23 20 45 1 21Z" fill="#ffbe29"/>
      <path d="M1 21C17 40 40 19 51 3" stroke="#e8910b" strokeWidth="2.8"/>
      <path d="M5 21C21 28 33 10 46 7" stroke="#fff2bd" strokeWidth="2.2"/>
    </svg><span>PepsiCo</span>
  </div>
}
function Failure({message,retry}:{message:string,retry:()=>void}){
  return <div className="surface board-error" role="alert"><h2>{message}</h2>
    <button className="primary" type="button" onClick={retry}>重新加载</button>
  </div>
}
class Boundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    return this.state.failed?<Failure message="页面暂时无法显示" retry={()=>location.reload()}/>:this.props.children
  }
}
function Loading({page}:{page:Page}){
  return <div className="loading" role="status">
    <span className="sr-only">正在读取看板数据</span>
    {page!=='scrap'&&<div className={'kpis '+(page==='line'?'five':'four')}>
      {Array.from({length:page==='line'?5:4},(_,i)=><div key={i} className="surface"/>)}
    </div>}
    <div className={page==='scrap'?'scrap-grid':'graph-grid'}>
      {Array.from({length:page==='scrap'?5:6},(_,i)=><div key={i} className={'surface '+(i===4&&page==='scrap'?'waterfalls':'')}/>)}
    </div>
  </div>
}
type RequestState={key:string,packet?:Snapshot<Page>,error?:string}
function Dashboard({source}:{source:DataSource}){
  const hash=useSyncExternalStore(subscribe,()=>location.hash)
  const {page,filter:raw}=useMemo(()=>parseRoute(hash),[hash])
  const [catalog,setCatalog]=useState<Catalog>()
  const [optionError,setOptionError]=useState('')
  const [reloadOptions,setReloadOptions]=useState(0)
  const [state,setState]=useState<RequestState>({key:''})
  const [attempt,setAttempt]=useState(0)
  const last=useRef<Filter>(defaults)
  const main=useRef<HTMLElement>(null)
  const needCatalog=page!=='solid'
  useEffect(()=>{
    if(!needCatalog||catalog)return
    const request=new AbortController()
    setOptionError('')
    source.catalog(request.signal).then(result=>{
      if(!request.signal.aborted)setCatalog(result)
    }).catch(e=>{if(!request.signal.aborted)setOptionError(failureText(e))})
    return ()=>request.abort()
  },[catalog,source,needCatalog,reloadOptions])
  const filter=useMemo(()=>({...raw,
    period:raw.period&&catalog&&!catalog.years.includes(Number(raw.period.slice(0,4)))?'':raw.period,
    inspection:raw.inspection&&catalog&&!catalog.inspections.some(i=>i.id===raw.inspection)?'':raw.inspection
  }),[catalog,raw])
  useEffect(()=>{
    if(page!=='solid')last.current={...filter,inspection:page==='line'?filter.inspection:last.current.inspection}
  },[page,filter])
  function href(target:Page) {
    const shared=page==='solid'?last.current:filter
    const inspection=page==='line'?filter.inspection:last.current.inspection
    return routeFor(target,{...shared,inspection})
  }
  const update=(patch:Partial<Filter>)=>{
    const next=routeFor(page,{...filter,...patch})
    if(next!==location.hash)location.hash=next
  }
  useEffect(()=>{
    document.title=(page==='solid'?'固废分析':titles[page]+' · '+filter.line)+' | 浪费统计看板 · 赛博科技版'
    window.scrollTo(0,0)
  },[page,filter.line])
  const key=routeFor(page,filter)+'#'+attempt
  const ready=!needCatalog||!!catalog
  useEffect(()=>{
    if(!ready)return
    const request=new AbortController()
    setState({key})
    source.board(page,filter,request.signal).then(packet=>{
      if(!request.signal.aborted)setState({key,packet})
    }).catch(e=>{
      if(!request.signal.aborted)setState({key,error:failureText(e)})
    })
    return ()=>request.abort()
  },[ready,source,page,filter,key])
  const retry=()=>{
    if(optionError){setOptionError('');setReloadOptions(v=>v+1)}
    setAttempt(v=>v+1)
  }
  const packet=key===state.key?state.packet:undefined
  const error=(needCatalog&&optionError)||(key===state.key&&state.error)
  const demo=source.mode==='mock'
  return <>
    <button type="button" className="skip" onClick={()=>main.current?.focus()}>跳到看板内容</button>
    <header className="masthead">
      <Brand/>
      <nav aria-label="主导航">
        {pages.map(p=><a key={p} href={href(p)} aria-current={p===page?'page':undefined}>{nav[p]}</a>)}
      </nav>
      {!demo&&packet&&<div className="source-note">
        <time dateTime={packet.asOf}>数据截至 {new Intl.DateTimeFormat('zh-CN',{
          timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false
        }).format(new Date(packet.asOf))}（北京时间）</time>
      </div>}
    </header>
    <main ref={main} tabIndex={-1} data-page={page} aria-label={titles[page]}>
      <div className="toolbar">
        <div className="page-title"><h1>{titles[page]}</h1>
          {page==='solid'&&<span>固废分析</span>}
          {page==='scrap'&&<span className="line-context">{filter.line}</span>}
        </div>
        {needCatalog&&catalog&&<Filters key={page} filter={filter} linePage={page==='line'}
          catalog={catalog} update={update}/>}
      </div>
      <div className="board" aria-busy={!packet&&!error} data-snapshot={packet?.snapshotId}>
        {error?<Failure message={error} retry={retry}/>:!packet?<Loading page={page}/>:
          <BoardContext.Provider value={{demo,issues:packet.issues,retry}}>
            <Boundary key={key}>
              {page==='solid'?<SolidBoard data={packet.values as Board<'solid'>} link={href('line')}/>:
               page==='line'?<LineBoard data={packet.values as Board<'line'>}/>:
               <ScrapBoard data={packet.values as Board<'scrap'>}/>}
            </Boundary>
          </BoardContext.Provider>}
      </div>
    </main>
  </>
}
function start(){
  try {return <Dashboard source={createSource(window.WASTE_DASHBOARD_CONFIG)}/>}
  catch(error){return <Failure message={failureText(error)} retry={()=>location.reload()}/>}
}
createRoot(document.getElementById('root')!).render(<Boundary>{start()}</Boundary>)
