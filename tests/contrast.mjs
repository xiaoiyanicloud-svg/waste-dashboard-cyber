// Supplement axe's indeterminate contrast checks, especially SVG and the curved KPI background.
// Compare the foreground with the actual backdrop at pixels where removing the text changed the page.
export async function measureContrast(page,selectors) {
  if(!selectors.length)return {checked:0,minimum:null,failed:[],unchecked:[]}
  const boxes=await page.evaluate(selectors=>{
    const targets=new Set()
    for(const selector of selectors)for(const node of document.querySelectorAll(selector))targets.add(node)
    const list=[]
    for(const node of targets){
      const style=getComputedStyle(node)
      const svg=node instanceof SVGElement
      const color=(svg?style.fill:style.color).match(/\d+(\.\d+)?/g)
      if(!color||color.length<3)continue
      const r=node.getBoundingClientRect()
      list.push({label:node.textContent.slice(0,45),name:node.closest('[data-field]')?.dataset.field,
        x:Math.floor(r.x),y:Math.floor(r.y),right:Math.ceil(r.right),bottom:Math.ceil(r.bottom),
        rgb:color.slice(0,3).map(Number),svg})
      node.classList.add('qa-text-target')
    }
    return list
  },selectors)
  const normal=(await page.screenshot({animations:'disabled'})).toString('base64')
  const hidden=await page.addStyleTag({content:'.qa-text-target{-webkit-text-fill-color:transparent!important}svg .qa-text-target{fill:transparent!important}'})
  const backdrop=(await page.screenshot({animations:'disabled'})).toString('base64')
  await hidden.evaluate(e=>e.remove())
  return page.evaluate(async({normal,backdrop,boxes})=>{
    document.querySelectorAll('.qa-text-target').forEach(n=>n.classList.remove('qa-text-target'))
    const read=async(str)=>{
      const image=new Image()
      image.src='data:image/png;base64,'+str
      await image.decode()
      const canvas=document.createElement('canvas')
      canvas.width=image.width
      canvas.height=image.height
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      ctx.drawImage(image,0,0)
      return ctx.getImageData(0,0,image.width,image.height)
    }
    const [a,b]=await Promise.all([read(normal),read(backdrop)])
    const luminance=(r,g,b)=>{
      const lin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4
      return .2126*lin(r/255)+.7152*lin(g/255)+.0722*lin(b/255)
    }
    const entries=[]
    for(const t of boxes){
      const fg=luminance(...t.rgb)
      let min=22,changed=0
      for(let y=Math.max(0,t.y);y<Math.min(t.bottom,b.height);y++)for(let x=Math.max(0,t.x);x<Math.min(t.right,b.width);x++){
        const k=(y*b.width+x)*4
        if(Math.abs(a.data[k]-b.data[k])+Math.abs(a.data[k+1]-b.data[k+1])+Math.abs(a.data[k+2]-b.data[k+2])<80)continue
        const bg=luminance(b.data[k],b.data[k+1],b.data[k+2])
        const ratio=(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)
        min=Math.min(min,ratio)
        changed++
      }
      entries.push({name:t.name,label:t.label,ratio:changed?+min.toFixed(3):null})
    }
    const checked=entries.filter(n=>n.ratio!=null)
    return {checked:checked.length,minimum:checked.length?Math.min(...checked.map(r=>r.ratio)):null,
      failed:checked.filter(n=>n.ratio<4.5),unchecked:entries.filter(n=>n.ratio==null)}
  },{normal,backdrop,boxes})
}
