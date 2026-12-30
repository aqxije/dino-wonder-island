import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLanServer } from '../scripts/lan-server.mjs'

const root=fileURLToPath(new URL('../dist/',import.meta.url))
const output=await mkdtemp(join(tmpdir(),'dino-v09-'))
console.log('Screenshots:',output)
const service=createLanServer({
  root,
  port:0,
  host:'0.0.0.0',
  offlineGraceMs:250,
  initialOfflineMs:3000,
  pollOfflineMs:2200,
  heartbeatMs:300,
})
await service.start()
const base=service.address

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
  headless:false,
  args:['--window-position=-2400,-2400','--disable-background-networking'],
})

const contextA=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true})
const contextB=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true})
const pageA=await contextA.newPage()
const pageB=await contextB.newPage()
await pageB.addInitScript(()=>{
  Object.defineProperty(window,'EventSource',{value:undefined,configurable:true})
})
const errors=[]
for(const [label,page]of[['A',pageA],['B',pageB]]){
  page.setDefaultTimeout(20000)
  page.on('dialog',popup=>popup.accept())
  page.on('pageerror',error=>errors.push(`${label} pageerror: ${error.message}`))
  page.on('console',message=>{
    if(message.type()!=='error')return
    if(/ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR/.test(message.text()))return
    if(/Failed to load resource: the server responded with a status of (400|409)/.test(message.text()))return
    errors.push(`${label} console: ${message.text()}`)
  })
}
const roomKey='dino-wonder-island-lan-session-v1'
const shot=(page,name)=>page.screenshot({path:join(output,name+'.png')})
const roomSession=page=>page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),roomKey)
const waitConnected=page=>page.waitForFunction(()=>{
  const text=document.querySelector('#lan-connection')?.textContent??''
  return text.startsWith('已连接')
})

try{
  await pageA.goto(base)
  await pageA.locator('#loading').waitFor({state:'hidden',timeout:30000})
  const lanEntry=await pageA.locator('#home-lan').boundingBox()
  assert.ok(lanEntry&&lanEntry.height>=44,'home LAN entry target is too short')
  await pageA.tap('#home-lan')
  await pageA.waitForSelector('#lanroom[open]')
  assert.ok(await pageA.isVisible('#lan-entry'))
  assert.match(await pageA.innerText('#lan-sub'),/同一个家庭 Wi|同一 Wi|家庭存档/)
  await pageA.fill('#lan-name','小树')
  await pageA.tap('#lan-create')
  await pageA.waitForSelector('#lan-lobby:not([hidden])')
  const code=(await pageA.innerText('#lan-code-display')).trim()
  assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/)
  const invite=await pageA.inputValue('#lan-url')
  assert.ok(invite.includes(`?lan=${code}`))
  assert.ok(pageA.url().includes(`?lan=${code}`))
  assert.equal(new URL(pageA.url()).hostname,'127.0.0.1')
  assert.equal(await pageA.locator('#lan-start').isDisabled(),true)
  await shot(pageA,'lan-lobby-host')
  await pageA.reload({waitUntil:'domcontentloaded'})
  await pageA.locator('#loading').waitFor({state:'hidden',timeout:30000})
  await pageA.waitForSelector('#lan-lobby:not([hidden])')
  assert.equal((await pageA.innerText('#lan-code-display')).trim(),code)

  await pageB.goto(invite)
  await pageB.locator('#loading').waitFor({state:'hidden',timeout:30000})
  await pageB.waitForSelector('#lanroom[open]')
  assert.equal(await pageB.inputValue('#lan-code'),code)
  await pageB.fill('#lan-name','阿岩')
  await pageB.fill('#lan-code',`${code.slice(0,3)}-${code.slice(3)}`)
  assert.equal(await pageB.inputValue('#lan-code'),code)
  let dropFirstJoin=true
  await pageB.route('**/api/lan/rooms/*/join',async route=>{
    if(!dropFirstJoin){await route.continue();return}
    dropFirstJoin=false
    const response=await route.fetch()
    assert.equal(response.status(),201)
    await route.fulfill({
      status:201,
      contentType:'application/json',
      body:'{"code":',
    })
  })
  await pageB.tap('#lan-join')
  await pageB.waitForFunction(()=>/服务返回的数据不完整/.test(document.querySelector('#lan-status')?.textContent??''))
  await pageB.reload({waitUntil:'domcontentloaded'})
  await pageB.locator('#loading').waitFor({state:'hidden',timeout:30000})
  await pageB.waitForSelector('#lanroom[open]')
  assert.equal(await pageB.inputValue('#lan-code'),code)
  await pageB.tap('#lan-join')
  await pageB.waitForSelector('#lan-lobby:not([hidden])')
  await pageB.waitForFunction(()=>document.querySelectorAll('#lan-players .lan-player').length===2)
  await pageA.waitForFunction(()=>document.querySelectorAll('#lan-players .lan-player').length===2)
  await pageA.waitForFunction(()=>!document.querySelector('#lan-start').disabled)
  assert.equal(await pageB.locator('#lan-start').isDisabled(),true)
  assert.match(await pageB.innerText('#lan-start'),/等待房主/)
  assert.match(await pageA.innerText('#lan-players'),/小树/)
  assert.match(await pageA.innerText('#lan-players'),/阿岩/)

  const third=await fetch(`${base}api/lan/rooms/${code}/join`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'第三位'}),
  })
  assert.equal(third.status,409)
  assert.match((await third.json()).error,/坐满/)
  const anonymous=await fetch(`${base}api/lan/rooms/${code}/snapshot`)
  assert.equal(anonymous.status,401)

  await pageA.locator('#lan-swap-role').waitFor({state:'visible'})
  await pageA.waitForFunction(()=>!document.querySelector('#lan-swap-role').disabled)
  await pageA.tap('#lan-swap-role')
  await pageA.waitForFunction(()=>document.querySelector('.lan-player.me .lan-player-role')?.textContent?.includes('工程师'))
  await pageB.waitForFunction(()=>document.querySelector('.lan-player.me .lan-player-role')?.textContent?.includes('领航员'))
  await pageB.waitForFunction(()=>!document.querySelector('#lan-swap-role').disabled)
  await pageB.tap('#lan-swap-role')
  await pageA.waitForFunction(()=>document.querySelector('.lan-player.me .lan-player-role')?.textContent?.includes('领航员'))

  await pageA.tap('#lan-start')
  await pageA.waitForSelector('#lan-game:not([hidden])')
  await pageB.waitForSelector('#lan-game:not([hidden])')
  await waitConnected(pageA)
  await waitConnected(pageB)
  assert.match(await pageA.innerText('#lan-role-label'),/领航员/)
  assert.match(await pageB.innerText('#lan-role-label'),/工程师/)
  const clueA=await pageA.innerText('#lan-clue')
  const clueB=await pageB.innerText('#lan-clue')
  assert.match(clueA,/月亮纹不能放在第一格/)
  assert.match(clueA,/太阳纹和树叶纹要挨在一起/)
  assert.doesNotMatch(clueA,/裂纹|藤蔓/)
  assert.match(clueB,/藤蔓纹木板有一道裂纹/)
  assert.doesNotMatch(clueB,/月亮纹不能放在第一格|太阳纹和树叶纹要挨在一起/)
  assert.equal(await pageA.locator('.lan-crack').count(),0)
  assert.equal(await pageB.locator('.lan-crack').count(),1)
  assert.equal(await pageA.locator('#lan-confirm').isDisabled(),true)
  assert.match(await pageA.innerText('#lan-confirm'),/等待工程师/)
  assert.equal(await pageA.locator('[data-board="sun"]').isDisabled(),true)
  assert.equal(await pageB.locator('#lan-confirm').isDisabled(),true)
  await shot(pageA,'lan-navigator')
  await shot(pageB,'lan-engineer')

  const sessionA=await roomSession(pageA)
  const sessionB=await roomSession(pageB)
  const current=await (await fetch(`${base}api/lan/rooms/${code}/snapshot?token=${encodeURIComponent(sessionA.token)}`)).json()
  const deniedNavigator=await fetch(`${base}api/lan/rooms/${code}/actions`,{
    method:'POST',headers:{'Content-Type':'application/json','X-Lan-Token':sessionA.token},
    body:JSON.stringify({actionId:'browser-permission-a',expectedRevision:current.snapshot.revision,action:{type:'toggle-board',board:'sun'}}),
  })
  assert.equal(deniedNavigator.status,403)
  const deniedEngineer=await fetch(`${base}api/lan/rooms/${code}/actions`,{
    method:'POST',headers:{'Content-Type':'application/json','X-Lan-Token':sessionB.token},
    body:JSON.stringify({actionId:'browser-permission-b',expectedRevision:current.snapshot.revision,action:{type:'confirm'}}),
  })
  assert.equal(deniedEngineer.status,403)

  for(const [width,height]of[[1280,720],[320,568],[390,844],[844,390]]){
    await pageB.setViewportSize({width,height})
    await pageB.waitForTimeout(180)
    const box=await pageB.locator('#lanroom').boundingBox()
    assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,`${width}x${height} dialog bounds`)
    const overflow=await pageB.locator('#lan-game').evaluate(node=>node.scrollWidth-node.clientWidth)
    assert.ok(overflow<=1,`${width}x${height} horizontal overflow ${overflow}`)
    const small=await pageB.locator('#lanroom button:visible').evaluateAll(buttons=>buttons.filter(button=>button.getBoundingClientRect().height<44).map(button=>({id:button.id,h:button.getBoundingClientRect().height})))
    assert.deepEqual(small,[],`${width}x${height} short buttons`)
    if(width===1280)await shot(pageB,'lan-desktop')
    if(width===320)await shot(pageB,'lan-small')
    if(width===844)await shot(pageB,'lan-landscape')
  }
  await pageB.setViewportSize({width:390,height:844})

  await pageB.tap('[data-board="sun"]')
  await pageA.waitForFunction(()=>document.querySelector('#lan-slots')?.textContent?.includes('太阳纹'))
  await pageB.reload({waitUntil:'domcontentloaded'})
  await pageB.locator('#loading').waitFor({state:'hidden',timeout:30000})
  await pageB.waitForSelector('#lan-game:not([hidden])')
  assert.match(await pageB.innerText('#lan-role-label'),/工程师/)
  assert.match(await pageB.innerText('#lan-slots'),/太阳纹/)
  await waitConnected(pageB)

  await contextB.setOffline(true)
  await pageA.waitForFunction(()=>/等待搭档重连|暂时离线|保留/.test(document.querySelector('#lan-connection')?.textContent+document.querySelector('#lan-message')?.textContent),{timeout:12000})
  await contextB.setOffline(false)
  await waitConnected(pageB)
  await pageA.waitForFunction(()=>document.querySelector('#lan-connection')?.textContent==='已连接',{timeout:12000})
  assert.match(await pageB.innerText('#lan-slots'),/太阳纹/)

  await pageB.tap('[data-board="leaf"]')
  await pageB.tap('[data-board="vine"]')
  await pageA.waitForFunction(()=>/藤蔓纹/.test(document.querySelector('#lan-slots')?.textContent??''))
  await pageA.waitForFunction(()=>!document.querySelector('#lan-confirm').disabled)
  await pageA.tap('#lan-confirm')
  await pageA.waitForFunction(()=>/裂纹/.test(document.querySelector('#lan-status')?.textContent??''))
  await pageB.waitForFunction(()=>/还没通过/.test(document.querySelector('#lan-message')?.textContent??''))
  assert.doesNotMatch(await pageB.innerText('#lan-message'), /裂纹|月亮纹不能|太阳纹和树叶纹/)
  assert.ok(await pageA.isVisible('#lan-game'))
  await pageB.tap('[data-board="vine"]')
  await pageB.tap('[data-board="moon"]')
  await pageA.waitForFunction(()=>{
    const text=document.querySelector('#lan-slots')?.textContent??''
    return text.includes('太阳纹')&&text.includes('树叶纹')&&text.includes('月亮纹')&&!text.includes('藤蔓纹')
  })
  await pageA.tap('#lan-confirm')
  await pageA.waitForSelector('#lan-complete:not([hidden])')
  await pageB.waitForSelector('#lan-complete:not([hidden])')
  assert.match(await pageA.innerText('#lan-complete'),/木桥搭稳/)
  assert.match(await pageB.innerText('#lan-complete'),/小树/)
  assert.equal(await pageA.locator('#lan-new').isVisible(),true)
  await shot(pageA,'lan-complete')

  await pageA.tap('#lan-new')
  await pageA.waitForSelector('#lan-entry:not([hidden])')
  assert.equal(await pageA.inputValue('#lan-name'),'小树')
  assert.deepEqual(errors,[])
  console.log('v0.9 LAN family room, reconnection, privacy, access control and responsive layout OK')
}finally{
  await browser.close()
  await service.close()
}
