import { build, context } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { serve } from './preview.mjs'
const watch=process.argv.includes('--watch')
const shortHash=content=>createHash('sha256').update(content).digest('hex').slice(0,10)
const options={
  entryPoints:['src/main.tsx'],bundle:true,format:'iife',target:['chrome106','edge106','safari16'],
  outfile:'dist/app.js',minify:!watch,sourcemap:watch?'linked':false,charset:'utf8',
  jsx:'automatic',define:{'process.env.NODE_ENV':JSON.stringify(watch?'development':'production')},
  legalComments:'eof',logLevel:'info'
}
if(watch) {
  await mkdir('dist',{recursive:true})
  await copyFile('public/config.js','dist/config.js')
  await copyFile('index.html','dist/index.html')
  const ctx=await context(options)
  await ctx.watch()
  const {url}=await serve(Number(process.env.PORT||4173))
  console.log('Watching src. Refresh after changes: '+url)
} else {
  await rm('dist',{recursive:true,force:true})
  await mkdir('dist',{recursive:true})
  await copyFile('public/config.js','dist/config.js')
  await build(options)
  await copyFile('docs/THIRD-PARTY-NOTICES.txt','dist/THIRD-PARTY-NOTICES.txt')
  const [rawHtml,js,css]=await Promise.all([
    readFile('index.html','utf8'),
    readFile('dist/app.js','utf8'),
    readFile('dist/app.css','utf8')
  ])
  const jsName='app.'+shortHash(js)+'.js'
  const cssName='app.'+shortHash(css)+'.css'
  await Promise.all([
    writeFile('dist/'+jsName,js,'utf8'),
    writeFile('dist/'+cssName,css,'utf8'),
    rm('dist/app.js',{force:true}),
    rm('dist/app.css',{force:true})
  ])
  const deployedHtml=rawHtml
    .replace('./app.css','./'+cssName)
    .replace('./app.js','./'+jsName)
  await writeFile('dist/index.html',deployedHtml,'utf8')
  // A portable, immutable mock build; it never reads deployment configuration.
  const portable=rawHtml
    .replace('<link rel="stylesheet" href="./app.css">',()=>'<style>'+css+'</style>')
    .replace('<script src="./config.js"></script>','<script>window.WASTE_DASHBOARD_CONFIG={mode:"mock"}</script>')
    .replace('<script src="./app.js"></script>',()=>'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
  const licenses=await readFile('docs/THIRD-PARTY-NOTICES.txt','utf8')
  const destination=resolve('浪费统计看板-赛博科技版.html')
  await writeFile(destination, portable+'\n<!--\n'+licenses.replaceAll('--','—')+'\n-->\n','utf8')
  console.log('Dist assets: '+jsName+', '+cssName)
  console.log('Offline: '+destination)
}
