import { chromium } from 'playwright-core'
import { mkdir,writeFile } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
export const evidence=resolve('artifacts')
export const offline=pathToFileURL(resolve('浪费统计看板-赛博科技版.html')).href
export async function launch(channel) {
  return chromium.launch({channel,headless:true,args:['--disable-background-networking','--no-first-run']})
}
export async function tick(p) {
  await p.evaluate(async()=>{
    await document.fonts.ready
    for(let i=0;i<3;i++)await new Promise(done=>requestAnimationFrame(done))
  })
}
export async function openBoard(p,url,route){
  await p.goto(url+'#/'+route)
  await p.locator('main[data-page="'+route.split('?')[0]+'"] .board[data-snapshot]').waitFor({timeout:8000})
  await tick(p)
}
export async function inspectLayout(p){
  return p.evaluate(()=>{
    const viewport={w:innerWidth,h:innerHeight}
    const actual={w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight}
    const clipped=[]
    const rects=[]
    const panelSelector='.panel,.bridge,.metric,.waterfalls,.toolbar,.kpis,.graph-grid,.scrap-grid,.donut,.bridge-plot,.panel-heading'
    for (const el of document.querySelectorAll(panelSelector+',.plot,.bridge-scroll,.ledger,.rank-list,.rank-name,.metric-value,.donut-labels,.legend>span>span,.donut-labels li>span,.bridge-step,.filters,.legend,.page-title,.process-rows')){
      if(!el.clientWidth||!el.clientHeight)continue
      const dx=el.scrollWidth-el.clientWidth,dy=el.scrollHeight-el.clientHeight
      const label=el.closest('[data-field]')?.dataset.field
      if((dx>1||dy>1)&&!el.matches('.bridge-step,.plot,.bridge-plot,.filters'))clipped.push({
        label,part:el.className,dx,dy,content:el.textContent.slice(0,24)
      })
    }
    for(const el of document.querySelectorAll('[data-field]')){
      const {x,y,width,height}=el.getBoundingClientRect()
      rects.push({field:el.dataset.field,x,y,width,height})
    }
    const collision=[]
    for(const plot of document.querySelectorAll('.plot svg')){
      const host=plot.getBoundingClientRect()
      const items=[...plot.querySelectorAll('text')].map(el=>({txt:el.textContent,r:el.getBoundingClientRect()}))
      for(let i=0;i<items.length;i++){
        const {txt,r}=items[i]
        if(r.left<host.left-3||r.right>host.right+3||r.top<host.top-3||r.bottom>host.bottom+3)collision.push([plot.closest('[data-field]').dataset.field,txt,'bounds'])
        for(let j=i+1;j<items.length;j++){
          const b=items[j].r
          if(Math.min(r.right,b.right)-Math.max(r.left,b.left)>1&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>2){
            collision.push([plot.closest('[data-field]').dataset.field,txt,items[j].txt])
          }
        }
      }
    }
    return {viewport,actual,clipped,collision,rects}
  })
}
export async function auditLayout(channel='chrome',sizes=[[1920,1080],[1440,900],[1366,768],[1280,720],[1024,768],[820,1180],[390,844],[320,680]]) {
  await mkdir(evidence,{recursive:true})
  const browser=await launch(channel)
  const problems=[]
  const result=[]
  try{
    const p=await browser.newPage({locale:'zh-CN',timezoneId:'Asia/Shanghai'})
    p.on('pageerror',e=>problems.push(e.message))
    p.on('console',msg=>{if(['error','warning'].includes(msg.type()))problems.push(msg.text())})
    for(const route of ['solid','line','scrap']){
      await openBoard(p,offline,route)
      for(const [width,height] of sizes){
        await p.setViewportSize({width,height})
        await tick(p)
        const check=await inspectLayout(p)
        result.push({route,...check})
        const {clipped,collision,actual,rects}=check
        if(clipped.length||collision.length||actual.w>width||(width>=1250&&actual.h>height+2)){
          console.log(route,width,actual,JSON.stringify({clipped:clipped.slice(0,5),collision:collision.slice(0,4)}))
        }
        if([[1920,1080],[1366,768],[390,844],[320,680]].some(([w,h])=>w===width&&h===height)){
          await p.screenshot({path:join(evidence,channel+'-'+route+'-'+width+'.png'),fullPage:true,animations:'disabled'})
        }
        if(route==='line'&&width===1536&&height===700){
          await p.screenshot({path:join(evidence,channel+'-'+route+'-1536x700.png'),fullPage:true,animations:'disabled'})
        }
        if(!rects.length)throw Error('No modules')
      }
    }
    console.log(channel,'checked',result.length,'scenarios. Browser errors',JSON.stringify(problems))
    await writeFile(join(evidence,channel+'-layout.json'),JSON.stringify({problems,result},null,2))
    return {problems,result}
  }finally{await browser.close()}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await auditLayout(process.argv[2]||'chrome')
