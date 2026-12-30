import { readFile,writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const read=file=>readFile(file,'utf8')
const json=async file=>JSON.parse(await read(file))
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const tap=await read('artifacts/unit.tap')
const tests=[...tap.matchAll(/^ok \d+ - (.*)$/gm)].map(m=>m[1].trim())
const results=await json('artifacts/acceptance.json')
const audit=await json('artifacts/audit.json')
const browsers=Object.entries(results.browsers)
const hold=await readFile('浪费统计看板-赛博科技版.html')
const digest=createHash('sha256').update(hold).digest('hex')
const datetime=new Intl.DateTimeFormat('zh-CN',{dateStyle:'long',timeStyle:'medium',timeZone:'Asia/Shanghai'}).format(new Date(results.finished))
const count=browsers.reduce((sum,[,b])=>sum+b.layouts,0)
const a11y=browsers.flatMap(([,r])=>Object.values(r.a11y))
const contrast=a11y.reduce((sum,r)=>sum+r.contrast.checked,0)
const minRatio=Math.min(...a11y.map(r=>r.contrast.minimum??21))
assert.ok(tests.length>0&&/^# fail 0\s*$/m.test(tap)&&/^# skipped 0\s*$/m.test(tap))
assert.equal(audit.metadata.vulnerabilities.total,0)
assert.equal(results.failures.length,0)
assert.equal(browsers.length,2)
assert.equal(count,results.sizes.length*3*browsers.length)
assert(a11y.every(r=>!r.violations.length&&!r.contrast.failed.length&&!r.contrast.unchecked.length))
assert(browsers.every(([,b])=>b.touch&&b.http&&b.offline&&b.deployed))
const images=[]
for(const [i,name,detail] of [
  ['solid','固废分析','4 个指标、5 张图和 1 张表。按原稿保留 12 类排名、两组 MTD 对比、部门堆叠图及 30 天趋势。'],
  ['line','产线浪费管理','5 个独立指标与 6 张图表。检测项、工序、其他损耗和其他固废分别读取。'],
  ['scrap','产线 Scrap 明细','三班占比、班次趋势、PAE% 和超重% 趋势，以及 ALL、甲、乙、丙四组瀑布图。']
]){
  const png=await readFile('artifacts/chrome-'+i+'-1920.png')
  assert.equal(png.readUInt32BE(16),1920)
  assert.equal(png.readUInt32BE(20),1080)
  images.push(`<figure><figcaption><b>${name}</b>${detail}</figcaption><img alt="${name} Chrome 实际页面" width="1920" height="1080" src="data:image/png;base64,${png.toString('base64')}"></figure>`)
}
const rows=(await read('docs/SCOPE.md')).split('\n').filter(v=>/^\| [SLC]\d\d /.test(v)).map(r=>r.split('|').slice(1,4).map(t=>t.trim().replaceAll(String.fromCharCode(96),'')))
assert.equal(rows.length,29)
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>浪费统计看板 · 赛博科技版验收报告</title>
<style>
*{box-sizing:border-box}html{color-scheme:dark;background:#030a18;color:#eef7ff;font:16px/1.7 "Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif;font-variant-numeric:tabular-nums;background-image:radial-gradient(60% 45% at 15% 0%,rgba(0,115,255,.22),transparent 65%),radial-gradient(50% 40% at 88% 4%,rgba(0,217,255,.14),transparent 62%),linear-gradient(rgba(56,178,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(56,178,255,.045) 1px,transparent 1px);background-size:100% 100%,100% 100%,44px 44px,44px 44px}
body{margin:0 auto;padding:32px 20px 60px;max-width:1140px}header{padding:32px 36px;border-radius:16px;background:linear-gradient(90deg,#00d9ff 0%,#2d96ff 42%,#ffbe29 78%,#e8294a 100%) top / 100% 3px no-repeat,linear-gradient(122deg,#002863 0%,#0049a6 55%,#006299 100%);color:white;box-shadow:0 16px 38px rgba(0,6,24,.6),0 0 28px rgba(0,130,255,.25)}
header div{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;color:#dceeff;font-size:14px}
header strong{border-left:5px solid #ffbe29;line-height:1.2;padding-left:13px;color:white;letter-spacing:.04em}
h1,h2,p,figure,figcaption{margin:0}h1{font-size:clamp(24px,3.5vw,36px);margin:18px 0 5px;line-height:1.35}
header p{max-width:850px;color:#eaf4ff}section,figure,details{margin-top:20px;padding:25px 31px;background:linear-gradient(156deg,rgba(10,27,59,.92),rgba(5,14,34,.96));box-shadow:0 10px 26px rgba(0,6,20,.5),0 0 0 1px rgba(56,178,255,.22);border-radius:12px}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;padding:22px 30px}.metrics div{color:#9bc4ea;font-size:14px}.metrics b{display:block;font-size:30px;line-height:1.3;color:#5ceaff;font-family:"Bahnschrift","DIN Alternate","Segoe UI",sans-serif}
h2,summary{font-size:20px;font-weight:650;margin-bottom:12px;color:#f0f8ff}summary{cursor:pointer;margin:0}details[open] summary{margin-bottom:14px}
table{width:100%;text-align:left;border-collapse:collapse;font-size:15px}th,td{padding:11px;border-bottom:1px solid rgba(76,158,245,.20);vertical-align:top;overflow-wrap:anywhere}
th{color:#d3e9ff;background:rgba(0,92,185,.28)}td:first-child{font-weight:600;min-width:103px;color:#f2f9ff}tr:last-child td{border:0}
.note,small,footer{color:#9bc4ea;font-size:14px}.note{margin-top:11px}ul{padding-left:20px;margin:10px 0 0}li{margin-bottom:6px;color:#d6e9fc}
figure{padding:0;overflow:hidden}figcaption{display:block;padding:18px 25px;color:#a5cbef;font-size:14px;border-bottom:1px solid rgba(76,158,245,.22)}
figcaption b{display:block;font-size:19px;color:#f4faff}img{width:100%;height:auto;display:block}
.pass{color:#35f2b6;font-weight:600}footer{padding:23px 4px;overflow-wrap:anywhere}code{font:13px Consolas,monospace;word-break:break-all;color:#8ee8ff}
@media(max-width:680px){body{padding:12px}header,section,details,figcaption{padding:17px}.metrics{grid-template-columns:1fr 1fr;padding:17px}.metrics b{font-size:24px}table{font-size:13px}th,td{padding:7px}td:first-child{min-width:54px}header div{gap:6px}section,figure,details{margin-top:13px}}
@media print{html{background:white;color:#142742}body{padding:0}figure,section{break-inside:avoid;background:white;box-shadow:none;border:1px solid #cbd5e1}header{background:white;color:#123ea9;box-shadow:none;border:1px solid #123ea9}header div,header p,header strong{color:#123ea9}details:not([open]){display:none}}
</style></head>
<body>
<header><div><strong>百事食品　/　浪费统计看板（赛博科技版）</strong><span>${datetime}　北京时间</span></div>
<h1>赛博科技版前端验收通过</h1><p>三页看板保持原有全部原子功能不变，已完成百事食品品牌×赛博未来科技风重构，并在本机 Chrome 和 Edge 完成自动化回归。原版本未作任何修改。</p></header>
<section class="metrics"><div><b>29 / 29</b>展示模块</div><div><b>${tests.length} / ${tests.length}</b>数据与契约测试</div><div><b>${count} / ${count}</b>页面与尺寸组合</div><div><b>0</b>依赖审计发现项</div></section>
<section><h2>交付范围与验证结果</h2><table>
<thead><tr><th>检查项</th><th>证据与结论</th></tr></thead>
<tbody>
<tr><td>模块完整性</td><td>按 10、11、8 项核对实际页面字段，检查了 9 个指标、19 张图和 1 张表。完整列表可在下方展开。</td></tr>
<tr><td>页面联动</td><td>点击废薯片、产线切换、年 / 月 / 日、班次、检测项、图例翻页、返回与刷新恢复、键盘读图和触屏模拟均通过。</td></tr>
<tr><td>接口容错</td><td>验证零值、空值、非法数字、部分缺失、断点、批次隔离、过期请求、未登录（401）、无权限（403）、SSO 跳转（3xx）、请求编号透传、超时、错误 JSON 和恢复重试。正式模式不回填演示数据，顶栏明确标注北京时间。</td></tr>
<tr><td>浏览器</td><td>${browsers.map(([id,b])=>esc(id==='chrome'?'Chrome':'Edge')+' '+esc(b.version)+'　'+b.layouts+' 组通过').join('<br>')}</td></tr>
<tr><td>布局</td><td>从 320 到 2560 像素宽（含扣除浏览器顶栏与任务栏的 1920×930、1536×700、1366×640、1280×590 等办公本可视高度），检查模块数量、横向溢出、文字裁切与坐标碰撞。常见 16∶9 桌面分辨率单屏展示，窄屏纵向排列。</td></tr>
<tr><td>可读性</td><td>两款浏览器的三页默认视图在自动扫描中没有检出违规。对扫描无法判定的 ${contrast} 处文本补查像素背景，最低对比度 ${minRatio.toFixed(2)}∶1。结果未涵盖全部辅助技术和真实设备。</td></tr>
<tr><td>部署</td><td>单文件版离线运行，未发出外部 HTTP 请求。静态站点产物启用内容哈希指纹（<code>app.&lt;hash&gt;.js/css</code>），按严格 CSP 与缓存策略加载；生产 Nginx / IIS 配置见 <code>docs/DEPLOY.md</code>。真实数据源需要配置和联调。</td></tr>
</tbody></table><p class="note">测试尺寸　${results.sizes.map(([w,h])=>w+'×'+h).join('　')}</p></section>
<section><h2>生产接入前的确认事项</h2>
<ul>
<li>正式接口地址、权限/SSO 策略、官方授权品牌 Logo 资产、统计周期及产线五项指标的正式单位或分母。赛博演示版已升级为全口径闭合账本（<code>sample-v2-reconciled</code>）：全厂 30 天（11/16–12/15）= <code>9,176.6 kg</code>，付费+回收=总数，MTD 环保+回收=近 15 天，<code>TOP3</code> 源自真实排行前 3 与部门堆叠，<code>PCS0 + STAX-1 = 全厂</code>，工序合计 = 30 天废薯片，两张趋势图与 <code>PAE%</code>/<code>超重%</code> 均为真实时间窗口，所有瀑布图分项 = 总计且 <code>ALL</code> 为三班加权平均。仍属示例数据；<code>http</code> 模式严格按接口返回值或空值“—”展示。</li>
<li>MTD 环保对比与回收对比已恢复原稿的“部门1–部门4”及对应系列名（废土豆/皮渣/废淀粉、废薯片/塑料/废纸箱），同时保留差异化演示数值并与近 15 天总重严格闭合；正式口径与物料归属仍须以工厂字典与真实接口核定。</li>
<li>标准命名与映射：<code>TOP3</code> 已严格对齐排行前 3（废薯片、废纸箱纸板、薯片袋）并消除“罐线纸筒/提线纸筒”差异；检测项暂沿用原稿字典字面，<code>甲/乙/丙</code>与<code>STAX-1/PCS0</code>真实映射须由工厂确认。</li>
<li>Other loss 已由全厂 11 项非废薯片固废按真实品类归并（包材与纸箱、编织袋与塑料、粉料与废淀粉、卷芯纸筒木料、废油损耗，合计 100.00%）。</li>
</ul><p class="note">示例数据用于操作演示，不能用于生产结算。前端验收不代表工厂现场验收或生产授权。</p></section>
<details><summary>29 项页面与数据字段</summary>
<table><thead><tr><th>编号</th><th>展示项</th><th>字段</th></tr></thead><tbody>
${rows.map(([id,txt,key])=>'<tr><td>'+esc(id)+'</td><td>'+esc(txt)+'</td><td><code>'+esc(key)+'</code></td></tr>').join('')}
</tbody></table></details>
<details><summary>数据与契约测试记录</summary>
${tests.map(test=>'<p><span class="pass">通过　</span>'+esc(test)+'</p>').join('')}</details>
${images.join('\n')}
<footer>实际页面截图来自 Chrome，分辨率 1920 × 1080。源代码包的 artifacts 目录提供两款浏览器的原始记录及截图。<br>
离线演示文件 SHA-256　<code>${digest}</code></footer>
</body></html>`
await writeFile('验收报告-赛博科技版.html',html,'utf8')
console.log(JSON.stringify({count,tests:tests.length,contrast,minRatio,digest,bytes:Buffer.byteLength(html)}))
