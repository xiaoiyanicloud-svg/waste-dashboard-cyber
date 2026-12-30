import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
const mimes={html:'text/html',js:'text/javascript',css:'text/css',txt:'text/plain'}
const allowed=/^(index\.html|config\.js|THIRD-PARTY-NOTICES\.txt|app(?:\.[0-9a-f]{10})?\.(?:js|css))$/
export async function serve(port=4173) {
  const server=createServer(async (req,res)=>{
    const path=req.url.split('?')[0]
    const file=path==='/'?'index.html':path.slice(1)
    if(!allowed.test(file) || !['HEAD','GET'].includes(req.method)){res.writeHead(404).end();return}
    const immutable=/^app\.[0-9a-f]{10}\.(?:js|css)$/.test(file)
    try{
      const body=await readFile(fileURLToPath(new URL('../dist/'+file,import.meta.url)))
      res.writeHead(200,{
        'Content-Type':mimes[file.split('.').at(-1)]+'; charset=utf-8',
        'Content-Length':body.byteLength,
        'Cache-Control':immutable?'public, max-age=31536000, immutable':'no-store',
        'X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'"
      })
      res.end(req.method==='HEAD'?undefined:body)
    }catch{res.writeHead(503).end('Build the dashboard first.')}
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)})
  return {server,url:'http://127.0.0.1:'+server.address().port+'/'}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {url}=await serve(Number(process.env.PORT||4173))
  console.log('Preview: '+url)
}
