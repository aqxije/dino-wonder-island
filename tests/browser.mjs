import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const output=await mkdtemp(join(tmpdir(),'dino-v05-'))
console.log('Screenshots:',output)
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
  headless:false, args:['--window-position=-2400,-2400','--disable-background-networking']
})
try {
  const page=await browser.newPage({viewport:{width:1120,height:670},hasTouch:true})
  const errors=[]
  const voiceResponses=[]
  page.setDefaultTimeout(7500)
  await page.addInitScript(()=>{
    try{Object.defineProperty(Crypto.prototype,'randomUUID',{value:undefined,configurable:true})}catch{}
  })
  page.on('dialog',popup=>popup.accept())
  const shot=name=>page.screenshot({path:join(output,name+'.png')})
  page.on('pageerror', e=>{errors.push(e.message);console.log(e.message)})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,400))}})
  page.on('response',response=>{
    if(response.url().includes('/voice/female/')){
      voiceResponses.push(response.status())
      if(response.status()!==200)errors.push(`voice ${response.status()} ${response.url()}`)
    }
  })
  await page.addInitScript(()=>{
    window.__systemSpeechCalls=0
    try{
      if(window.speechSynthesis){
        window.speechSynthesis.speak=()=>{window.__systemSpeechCalls++}
      }
    }catch{}
  })
  await page.goto('http://127.0.0.1:4173/')
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  console.log(await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return {firstRenderMs:Math.round(performance.getEntriesByName('forest-first-render')[0].startTime),bytes:performance.getEntriesByType('resource').reduce((n,r)=>n+r.transferSize,0)+performance.getEntriesByType('navigation')[0].transferSize,
      renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
  }))
  const familyState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  const state=async()=>(await familyState())?.adventure??null
  const voice=()=>page.evaluate(()=>({
    text:document.documentElement.dataset.voiceText??'',
    mode:document.documentElement.dataset.voiceMode??'',
    state:document.documentElement.dataset.voiceState??'',
    files:(document.documentElement.dataset.voiceFiles??'').split('|').filter(Boolean),
  }))
  async function assertVoiceMatches(selector){
    const expected=(await page.locator(selector).innerText()).trim()
    await page.waitForFunction(text=>document.documentElement.dataset.voiceText===text,expected)
    await page.waitForFunction(()=>['playing','ended'].includes(document.documentElement.dataset.voiceState??''))
    const current=await voice()
    assert.equal(current.mode,'clips')
    assert.equal(current.text,expected)
    assert.ok(current.files.length>0&&current.files.every(file=>file.startsWith('/voice/female/')))
    return current
  }
  async function assertVoiceIdle(){
    await page.waitForFunction(()=>document.documentElement.dataset.voiceState==='idle')
    const current=await voice()
    assert.equal(current.text,'')
    assert.deepEqual(current.files,[])
  }
  async function assertNarration(selector){
    if((await page.inputValue('#sound'))==='on')return assertVoiceMatches(selector)
    return assertVoiceIdle()
  }
  async function chooseRole(role){
    await page.click('#team-role')
    await page.waitForSelector('#role-picker[open]')
    await page.click('#role-opt-'+role)
    assert.ok(!(await page.locator('#role-picker').isVisible()))
  }
  async function start(coop=false,level='normal',holdVoice=false,onCamp=null){
    await page.selectOption('#difficulty',level)
    await page.click(coop?'#coop-game':'#new-game')
    await assertNarration('#story-text')
    await page.click('#story-action')
    await assertNarration('#tip')
    if(holdVoice){
      await page.waitForTimeout(4600)
      assert.equal(await page.locator('#tip').evaluate(node=>getComputedStyle(node).opacity),'1')
      assert.ok(['playing','ended'].includes((await voice()).state))
    }
    await page.waitForTimeout(420)
    await shot(coop?'family-camp':'camp')
    await page.click('#look')
    assert.match(await page.innerText('#tip'),/营火/)
    await assertNarration('#tip')
    if(onCamp)await onCamp()
    await page.click('#depart')
    await assertNarration('#tip')
    await page.waitForTimeout(680)
  }
  async function restore(stage,offline=false){
    const snapshot=await state()
    assert.equal(snapshot.stage,stage)
    if(offline)await page.context().setOffline(true)
    await page.reload({waitUntil:'domcontentloaded'})
    await page.click('#continue-game',{timeout:17000})
    const resumed=await state()
    for(const key of ['stage','coop','difficulty','role','tracks','method','planks','stones','flipped','inspected','anchored','completed','badges','echoRound','mapIndex','path',
      'childRole','parentRole','activePlayer','leader','leaderConfirmed','contributors']){
      assert.deepEqual(resumed[key],snapshot[key],key)
    }
    console.log('restored',stage,offline?'offline':'local',snapshot.difficulty)
  }
  async function finish(level){
    await page.click('#find-family')
    await page.waitForSelector('#echo[open]')
    await assertNarration('#echo-info')
    for(let round=0;round<3;round++){
      await page.click('#listen')
      await page.waitForSelector('#listen:enabled')
      const pattern=[[0,1,2,0,2],[2,0,2,1,0,1],[1,2,0,1,0,2]][round]
      if(round===0){
        await shot('echo-'+level)
        await page.locator('#echo-keys button').nth(1).click()
        assert.match(await page.innerText('#echo-info'),/再听/)
      }
      for(const index of pattern.slice(0,{easy:2,normal:3,advanced:4}[level]+round)){
        await page.locator('#echo-keys button').nth(index).click()
      }
    }
    await page.waitForSelector('#story[open]')
    assert.equal((await state()).stage,'reunion')
    await shot('reunion-'+level)
    if(level==='normal'){
      await page.click('#story-exit')
      await page.click('#continue-game')
      assert.equal((await state()).stage,'reunion')
      await restore('reunion')
    }
    await page.click('#story-action')
    assert.equal((await state()).stage,'returned')
    assert.match(await page.innerText('#story-title'),/回家/)
    await shot('ending-'+level)
    await page.click('#story-action')
    await page.click('#pause')
    await page.click('#to-title')
    assert.ok(await page.isVisible('#home'))
    console.log('chapter complete',level)
  }
  await shot('home')
  await page.click('#home-settings')
  await page.waitForSelector('#offline:text("首章已缓存")')
  await page.click('#resume')
  assert.equal(await page.innerText('#home-profile-name'),'🧒 小探险家')
  await page.click('#home-growth')
  await page.waitForSelector('#growth[open]')
  assert.match(await page.innerText('#growth-body'),/豆豆 · 等级 1/)
  assert.match(await page.innerText('#growth-body'),/等待新发现/)
  await page.click('[data-tab="book"]')
  assert.match(await page.innerText('#growth-body'),/已发现 1 \/ 6/)
  await shot('growth-book-locked')
  await page.click('[data-tab="album"]')
  assert.match(await page.innerText('#growth-body'),/相册还空着/)
  await page.click('[data-tab="save"]')
  await page.fill('#profile-name','朵朵')
  await page.selectOption('#profile-kind','child')
  await page.click('#profile-form button[type="submit"]')
  assert.equal(await page.innerText('#home-profile-name'),'🌟 朵朵')
  assert.equal((await familyState()).profiles.length,3)
  await page.click('[data-profile="child"]')
  assert.equal(await page.innerText('#home-profile-name'),'🧒 小探险家')

  const downloadPromise=page.waitForEvent('download')
  await page.click('#export-backup')
  const download=await downloadPromise
  const preGameBackup=await readFile(await download.path())
  const exported=JSON.parse(preGameBackup.toString())
  assert.equal(exported.format,'dino-wonder-island-backup')
  assert.equal(exported.version,2)
  assert.equal(exported.data.profiles.length,3)

  const beforeBadImport=JSON.stringify(await familyState())
  await page.locator('#backup-file').setInputFiles({
    name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{'),
  })
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('有效 JSON'))
  assert.equal(JSON.stringify(await familyState()),beforeBadImport)
  assert.ok(!(await page.locator('#confirm-import').isVisible()))

  await page.locator('#backup-file').setInputFiles({
    name:'backup.json',mimeType:'application/json',buffer:preGameBackup,
  })
  await page.waitForSelector('#confirm-import')
  assert.match(await page.innerText('.import-confirm'),/朵朵/)
  await page.evaluate(()=>{
    const key='dino-wonder-island-family-v2'
    const other=JSON.parse(localStorage.getItem(key))
    other.activeProfileId='parent'
    localStorage.setItem(key,JSON.stringify(other))
  })
  await page.click('#confirm-import')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('另一页'))
  assert.equal((await familyState()).activeProfileId,'parent')
  await page.evaluate(raw=>localStorage.setItem('dino-wonder-island-family-v2',raw),beforeBadImport)
  await page.locator('#backup-file').setInputFiles({
    name:'backup.json',mimeType:'application/json',buffer:preGameBackup,
  })
  await page.waitForSelector('#confirm-import')
  await page.click('#cancel-import')
  assert.match(await page.innerText('#growth-status'),/取消导入/)
  assert.equal(JSON.stringify(await familyState()),beforeBadImport)
  await page.click('#close-growth')
  await page.waitForSelector('#growth',{state:'hidden'})
  await start(false,'normal',true)
  await shot('forest')
  const feedback=async regex=>assert.match(await page.locator('#tip').innerText(),regex)
  const measure=()=>page.evaluate(()=>new Promise(resolve=>{
    const gaps=[]
    let last, start
    const step=t=>{
      if(last)gaps.push(t-last)
      last=t;start??=t
      if(t-start<2100)requestAnimationFrame(step)
      else resolve({frames:gaps.length,ms:Math.round(t-start),fps:Math.round(gaps.length*1000/(t-start)),p95ms:Math.round(gaps.sort((a,b)=>a-b)[Math.floor(gaps.length*.95)])})
    }
    requestAnimationFrame(step)
  }))

  const interaction=measure()
  await page.mouse.click(656,410)
  await feedback(/豆豆开心/)
  console.log('Desktop interaction',await interaction)
  await page.click('#look')
  await feedback(/三趾印/)
  await restore('trail')
  await page.waitForTimeout(650)
  await page.mouse.click(705,251)
  await page.waitForTimeout(2350)
  await page.locator('#look').click()
  await feedback(/圆脚印/)
  await page.waitForTimeout(350)
  await shot('trail')
  await page.mouse.move(470,400)
  await page.mouse.down()
  await page.mouse.move(340,456,{steps:7})
  await page.mouse.up()
  await page.mouse.wheel(0,-240)
  await page.waitForTimeout(460)
  await shot('turn')
  await page.click('#reset')
  await page.keyboard.down('ArrowRight')
  console.log('Desktop movement',await measure())
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(920)
  await page.keyboard.up('ArrowDown')
  await page.waitForTimeout(500)
  await shot('return')
  await page.click('#pause')
  assert.ok(await page.locator('#menu').isVisible())
  await page.selectOption('#quality',{label:'流畅'})
  await page.click('#resume')
  await page.click('#pause')
  await page.evaluate(()=>{
    window.originalSet=Storage.prototype.setItem
    Storage.prototype.setItem=()=>{throw new DOMException('quota','QuotaExceededError')}
  })
  await page.click('#to-title')
  assert.ok(await page.isVisible('#menu #save-error'))
  assert.ok(!await page.isVisible('#home'))
  await page.evaluate(()=>{Storage.prototype.setItem=window.originalSet})
  await page.click('#resume')
  assert.ok(!await page.locator('#menu').isVisible())
  await page.waitForTimeout(340)
  await page.click('#pause')
  await page.selectOption('#quality',{label:'高清'})
  await page.click('#resume')
  await page.waitForTimeout(450)
  async function enterRiver(touch=false){
    const press=async selector=>touch?page.tap(selector):page.click(selector)
    assert.equal(await page.locator('#count').innerText(),'2/2')
    await press('#journal')
    await assertNarration('#page .book-cue')
    await press('#toe')
    assert.match(await page.innerText('#verdict'),/倒下的树/)
    await shot(touch?'choice-small':'choice')
    await press('#close-book')
    await press('#journal')
    await press('#round')
    await assertNarration('#page .book-cue')
    const walks=[
      [1,2,6,7,11,15],
      [1,2,3,4,9,8,13,12,11,10,15,20,21,22,23],
      [1,7,6,12,13,14,15,21,27,28,29,23,17,11,5],
      [6,12,13,14,8,9,10,4,5,11,17,23,22,21,20,26,25,24,30,31,32,33,34,35]
    ]
    if(touch){
      assert.equal(await page.locator('#map-grid .nearby').count(),2)
      await press('#cell-6')
      assert.match(await page.innerText('#map-info'),/相邻/)
      assert.equal(await page.locator('#map-grid .wrong').count(),1)
      assert.match(await page.locator('#map-info').getAttribute('class'),/error/)
      await shot('map-invalid-mobile')
    }
    await press('#cell-4')
    assert.equal(await page.locator('#map-grid .visited svg').count(),2)
    await press('#cell-5')
    assert.match(await page.innerText('#map-info'),/深水/)
    await press('#undo')
    const difficulty=(await state()).difficulty
    if(difficulty==='normal'){
      await press('#cell-1')
      await press('#close-book')
      await restore('trail')
      await press('#journal')
      await press('#round')
      assert.equal(await page.locator('#map-grid .visited').count(),2)
      await press('#undo')
    }
    for(const walk of walks.slice(0,{easy:2,normal:3,advanced:4}[difficulty])){
      await shot('map-'+difficulty)
      for(const step of walk)await press('#cell-'+step)
    }
    assert.equal((await state()).stage,'build')
    await page.waitForTimeout(420)
    await assertNarration('#feedback')
    await press('#rules')
    assert.match(await page.innerText('#page'),/紧挨着/)
    await assertNarration('#page .book-cue')
    await press('#close-book')
    await assertVoiceIdle()
    await shot(touch?'river-small':'river')
  }
  const checkMessage=async regex=>assert.match(await page.innerText('#feedback'),regex)
  async function verifySocketLayout(){
    for(const [width,height] of [[320,568],[390,844],[844,390]]){
      await page.setViewportSize({width,height})
      await page.waitForTimeout(500)
      const boxes=await page.locator('#sockets button').evaluateAll(buttons=>buttons.map(button=>{
        const r=button.getBoundingClientRect()
        return {id:button.id,x:r.x,y:r.y,w:r.width,h:r.height}
      }))
      assert.equal(boxes.length,6)
      for(let i=0;i<boxes.length;i++){
        const a=boxes[i]
        assert.ok(a.w>=32&&a.h>=32,`${width}x${height} ${a.id} target too small`)
        assert.ok(a.x>=0&&a.y>=0&&a.x+a.w<=width+1&&a.y+a.h<=height+1,`${width}x${height} ${a.id} out of viewport`)
        for(let j=i+1;j<boxes.length;j++){
          const b=boxes[j]
          const overlap=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y))
          assert.equal(overlap,0,`${width}x${height} ${a.id}/${b.id} overlap`)
        }
      }
      if(width===320)await shot('smallest-phone')
    }
    await page.setViewportSize({width:390,height:844})
    await page.waitForTimeout(500)
  }
  async function stones(touch=false){
    const press=async selector=>touch?page.tap(selector):page.click(selector)
    await press('#switch')
    await page.waitForTimeout(370)
    if(touch){
      await page.setViewportSize({width:844,height:390})
      await page.waitForTimeout(600)
      await shot('landscape')
      await press('#stone-1')
      await press('#stone-1')
      await verifySocketLayout()
    }
    await press('#stone-0')
    await press('#stone-4')
    await press('#stone-2')
    await press('#check')
    await checkMessage(/太远/)
    await press('#stone-4')
    await press('#stone-1')
    if(!touch){
      await page.waitForTimeout(2100)
      await shot('stones')
    }else{
      await shot('stones-small')
    }
    await press('#check')
    assert.ok(!await page.isVisible('#finish'))
    await page.waitForSelector('#finish',{timeout:12000})
    assert.match(await page.innerText('#discovery'),touch?/最佳搭档/:/两种办法/)
    await page.waitForTimeout(950)
    await shot(touch?'success-small':'success-both')
  }
  await enterRiver()
  const firstPrompt=await page.innerText('#feedback')
  await page.waitForTimeout(4500)
  assert.equal(await page.innerText('#feedback'),firstPrompt)
  assert.equal(await page.locator('.placed').count(),0)
  assert.ok(!await page.isVisible('#book'))
  await page.locator('#board-sun').focus()
  for(const id of ['sun','moon','leaf']){
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'board-'+id)
    await page.keyboard.press('Enter')
    if(id!=='leaf')await page.keyboard.press('Tab')
  }
  assert.equal(await page.locator('.placed').count(),3)
  for(const id of ['leaf','moon','sun']){
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'board-'+id)
    await page.keyboard.press('Enter')
    if(id!=='sun')await page.keyboard.press('Shift+Tab')
  }
  assert.equal(await page.locator('.placed').count(),0)
  await page.click('#help')
  assert.equal(await page.innerText('#page-title'),'豆豆的小提示 · 1 / 3')
  assert.match(await page.innerText('.hint-progress'),/第 1 \/ 3 步/)
  assert.equal(await page.innerText('#next-hint'),'看下一条提示（2/3）')
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'next-hint')
  await assertNarration('#page > p')
  await shot('hint-step')
  await page.click('#next-hint')
  assert.equal(await page.innerText('#page-title'),'豆豆的小提示 · 2 / 3')
  assert.equal(await page.innerText('#next-hint'),'看下一条提示（3/3）')
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'next-hint')
  await assertNarration('#page > p')
  await page.click('#close-book')
  assert.equal(await page.locator('.placed').count(),0)
  await page.click('#help')
  assert.equal(await page.innerText('#page-title'),'豆豆的小提示 · 1 / 3')
  await page.click('#next-hint')
  assert.equal(await page.innerText('#page-title'),'豆豆的小提示 · 2 / 3')
  await page.click('#next-hint')
  assert.equal(await page.innerText('#page-title'),'豆豆的小提示 · 3 / 3')
  assert.equal(await page.innerText('#next-hint'),'还是没头绪？看豆豆示范')
  await page.click('#next-hint')
  assert.match(await page.innerText('#page-title'),/示范/)
  assert.match(await page.innerText('.hint-progress'),/完整示范/)
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'next-hint')
  await assertNarration('#page > p')
  await page.waitForTimeout(1700)
  await shot('hint-demo')
  await page.click('#next-hint')
  for(const id of ['sun','split','moon'])await page.click('#board-'+id)
  await page.click('#check')
  await checkMessage(/裂纹/)
  await page.click('#board-split')
  await restore('build',true)
  await assertVoiceMatches('#feedback')
  await page.click('#pause')
  await assertVoiceIdle()
  assert.equal(await page.inputValue('#quality'),'高清')
  await page.click('#resume')
  await page.click('#switch')
  await page.click('#switch')
  assert.equal(await page.locator('.placed').count(),2)
  await page.click('#board-leaf')
  await page.click('#check')
  await checkMessage(/隔开/)
  await page.click('#board-moon')
  await page.click('#flip')
  await shot('inspect')
  await page.click('#flip')
  await page.click('#board-moon')
  await page.waitForTimeout(400)
  await shot('bridge')
  await page.click('#check')
  await page.waitForTimeout(1570)
  await shot('cross')
  await page.waitForSelector('#finish',{timeout:12000})
  assert.match(await page.innerText('#discovery'),/工程师/)
  await page.click('#another')
  await page.click('#switch')
  await stones()
  await finish('normal')
  await page.context().setOffline(false)
  await page.setViewportSize({width:390,height:844})
  await page.reload()
  await page.locator('#loading').waitFor({state:'hidden'})
  await shot('phone-home')
  await page.click('#home-settings')
  await page.selectOption('#sound','off')
  await page.selectOption('#focus-mode','on')
  await page.click('#resume')
  await start(false,'easy')
  await page.waitForTimeout(650)
  await shot('phone')
  await page.tap('#look')
  await feedback(/三趾印/)
  await page.touchscreen.tap(305,319)
  await page.waitForTimeout(1900)
  await page.tap('#look')
  await feedback(/圆脚印/)
  await page.waitForTimeout(580)
  await shot('touch')
  const session=await page.context().newCDPSession(page)
  const pinch=(type,delta)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[
    {x:195-delta,y:390,id:1},{x:195+delta,y:390,id:2}
  ]})
  await pinch('touchStart',42)
  await pinch('touchMove',57)
  await pinch('touchEnd',0)
  await page.waitForTimeout(450)
  await shot('pinch')
  await page.tap('#reset')
  await page.tap('#pause')
  assert.ok(await page.locator('#menu').isVisible())
  await page.tap('#resume')
  await enterRiver(true)
  await stones(true)
  await page.tap('#another')
  for(const id of ['leaf','sun','moon'])await page.tap('#board-'+id)
  await page.tap('#check')
  await page.tap('#pause')
  assert.ok(await page.isVisible('#menu'))
  await page.tap('#resume')
  await page.waitForSelector('#finish',{timeout:12000})
  assert.match(await page.innerText('#discovery'),/两种办法/)
  await finish('easy')
  await page.click('#home-settings')
  await page.selectOption('#sound','on')
  await page.selectOption('#focus-mode','off')
  await page.click('#resume')
  await page.setViewportSize({width:1120,height:670})
  await start(true,'advanced',false,async()=>{
    assert.equal((await state()).stage,'camp')
    assert.equal(await page.innerText('.team-guide-kicker'),'亲子同行 · 按 ① → ② → ③ → ④ 做')
    assert.equal(await page.innerText('#team-guide-title'),'第 1 步 · 确认谁操作')
    assert.match(await page.innerText('#team-guide-copy'),/现在轮到孩子.*① 换人.*② 职业/)
    assert.deepEqual(await page.locator('#team button').allInnerTexts(),[
      '① 当前：孩子 · 换人',
      '② 职业：探险家',
      '③ 分工笔记',
      '④ 队长：孩子',
    ])
    await page.click('#team-note')
    assert.equal(await page.innerText('#role-book-title'),'第 3 步 · 孩子的探险家线索')
    assert.match(await page.innerText('#role-book-text'),/脚印的形状/)
    assert.doesNotMatch(await page.innerText('#role-book-text'),/桥|图纸|石头/)
    await page.click('#close-role-book')
  })
  assert.equal((await state()).stage,'trail')
  assert.ok(await page.locator('#team').isVisible())
  assert.equal(await page.innerText('#team-guide-title'),'第 1 步 · 确认谁操作')
  await page.click('#look')
  await page.mouse.click(705,251)
  await page.waitForTimeout(2500)
  await page.click('#look')
  await enterRiver()
  assert.ok(await page.locator('#team').isVisible())
  assert.equal(await page.innerText('#team-guide-title'),'第 1 步 · 确认谁操作')
  await page.click('#check')
  await checkMessage(/翻面/)
  await assertVoiceMatches('#feedback')
  await page.click('#team-role')
  await page.waitForSelector('#role-picker[open]')
  assert.equal(await page.innerText('#team-guide-title'),'第 2 步 · 选择职业')
  assert.match(await page.innerText('#team-guide-copy'),/现在轮到孩子（探险家）/)
  assert.match(await page.innerText('#role-copy'),/第 2 步.*分工.*③ 分工笔记/)
  await assertVoiceIdle()
  assert.equal(await page.locator('#role-options button').count(),6)
  await shot('role-picker')
  await page.keyboard.press('Escape')
  assert.ok(await page.locator('#role-picker').isVisible())
  assert.ok(!(await page.locator('#menu').isVisible()))
  await page.click('#close-role-picker')
  await chooseRole('observer')
  assert.equal(await page.innerText('#team-role'),'② 职业：观察员')
  assert.equal(await page.innerText('#team-guide-title'),'第 3 步 · 看分工线索')
  assert.match(await page.innerText('#team-guide-copy'),/现在轮到孩子（观察员）.*③ 分工笔记/)
  await assertVoiceMatches('#feedback')
  await page.click('#team-note')
  assert.equal(await page.innerText('#team-guide-title'),'第 4 步 · 小队长确认')
  assert.match(await page.innerText('#team-guide-copy'),/现在轮到孩子（观察员）.*由孩子担任小队长/)
  assert.equal(await page.innerText('#role-book-title'),'第 3 步 · 孩子的观察员线索')
  assert.match(await page.innerText('#role-book-text'),/裂纹/)
  assert.match(await page.innerText('#role-book-foot'),/说给家长听.*① 换人.*④ 队长/)
  await assertVoiceMatches('#role-book-text')
  await shot('role-note')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#role-book',{state:'hidden'})
  await assertVoiceIdle()
  await page.click('#board-sun')
  await checkMessage(/观察员/)
  await assertVoiceMatches('#feedback')

  await page.click('#role')
  assert.equal(await page.innerText('#role'),'① 当前：家长 · 换人')
  assert.equal(await page.innerText('#team-role'),'② 职业：领航员')
  assert.equal(await page.innerText('#team-guide-title'),'第 2 步 · 选择职业')
  await page.click('#team-note')
  assert.equal(await page.innerText('#team-guide-title'),'第 4 步 · 小队长确认')
  assert.match(await page.innerText('#role-book-text'),/图纸说/)
  await page.click('#close-role-book')
  await page.click('#anchor')
  await checkMessage(/翻面/)
  await page.click('#leader-go')
  await checkMessage(/换人/)

  await page.click('#role')
  assert.equal(await page.innerText('#team-role'),'② 职业：观察员')
  await page.click('#flip')
  await page.click('#flip')
  await page.click('#board-sun')
  await checkMessage(/观察员/)
  await chooseRole('engineer')
  for(const id of ['sun','leaf','moon'])await page.click('#board-'+id)
  await page.click('#anchor')
  await checkMessage(/工程师/)
  await page.click('#role')
  assert.equal(await page.innerText('#team-role'),'② 职业：领航员')
  await page.click('#anchor')
  await page.click('#check')
  await checkMessage(/小队长确认/)
  await page.click('#leader-go')
  await checkMessage(/换人/)
  await page.click('#team-leader')
  assert.equal(await page.innerText('#team-leader'),'④ 队长：家长')
  await page.click('#leader-go')
  await checkMessage(/小队长确认/)
  await assertVoiceMatches('#feedback')
  assert.equal(await page.innerText('#leader-go'),'队长已确认 ✓')
  await page.click('#team-leader')
  assert.equal(await page.innerText('#team-leader'),'④ 队长：孩子')
  assert.equal(await page.innerText('#leader-go'),'队长确认出发')
  assert.equal((await state()).leaderConfirmed,false)
  await page.click('#team-leader')
  await page.click('#leader-go')

  const savedTeam=await state()
  assert.equal(savedTeam.childRole,'engineer')
  assert.equal(savedTeam.parentRole,'navigator')
  assert.equal(savedTeam.activePlayer,'parent')
  assert.equal(savedTeam.leader,'parent')
  assert.equal(savedTeam.leaderConfirmed,true)
  assert.deepEqual(savedTeam.contributors,['child','parent'])
  await restore('build')
  await shot('coop')
  assert.ok(await page.locator('#team').isVisible())
  assert.equal(await page.innerText('#team-guide-title'),'第 1 步 · 确认谁操作')
  assert.equal(await page.innerText('#role'),'① 当前：家长 · 换人')
  assert.equal(await page.innerText('#team-role'),'② 职业：领航员')
  assert.equal(await page.innerText('#team-leader'),'④ 队长：家长')
  assert.equal(await page.innerText('#leader-go'),'队长已确认 ✓')

  for(const [width,height] of [[320,568],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(350)
    await page.click('#team-note')
    await page.waitForSelector('#role-book[open]')
    assert.equal(await page.innerText('#team-guide-title'),'第 4 步 · 小队长确认')
    await page.click('#close-role-book')
    await page.waitForSelector('#role-book',{state:'hidden'})
    const layout=await page.evaluate(()=>{
      const box=selector=>{
        const r=document.querySelector(selector).getBoundingClientRect()
        return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}
      }
      return {team:box('#team'),guide:box('#team .team-guide'),workshop:box('#workshop'),tools:box('header .tools'),
        guideOverflow:document.querySelector('#team .team-guide').scrollWidth-document.querySelector('#team .team-guide').clientWidth,
        buttons:[...document.querySelectorAll('#team button')].map(button=>{
          const r=button.getBoundingClientRect()
          return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,height:r.height}
        })}
    })
    const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*
      Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))
    assert.ok(layout.team.left>=0&&layout.team.right<=width+1&&layout.team.top>=0&&layout.team.bottom<=height+1,
      `${width}x${height} team panel outside viewport`)
    assert.equal(layout.guideOverflow,0,`${width}x${height} team guide overflows`)
    assert.ok(layout.guide.left>=0&&layout.guide.right<=width+1,`${width}x${height} team guide outside viewport`)
    assert.ok(layout.workshop.left>=0&&layout.workshop.right<=width+1&&
      layout.workshop.top>=0&&layout.workshop.bottom<=height+1,`${width}x${height} workshop outside viewport`)
    assert.equal(overlap(layout.team,layout.workshop),0,`${width}x${height} team covers workshop`)
    assert.equal(overlap(layout.team,layout.tools),0,`${width}x${height} team covers header tools`)
    for(const button of layout.buttons){
      assert.ok(button.height>=44,`${width}x${height} team button shorter than 44px`)
      assert.ok(button.left>=0&&button.right<=width+1&&button.top>=0&&button.bottom<=height+1,
        `${width}x${height} team button outside viewport`)
    }
    const leaderButton=await page.locator('#leader-go').boundingBox()
    assert.ok(leaderButton&&leaderButton.height>=44,`${width}x${height} leader confirm shorter than 44px`)
    if(width===320)await shot('coop-smallest-phone')
    if(width===844)await shot('coop-landscape')
    await page.click('#team-role')
    await page.waitForSelector('#role-picker[open]')
    const roleDialog=await page.evaluate(()=>{
      const dialog=document.querySelector('#role-picker').getBoundingClientRect()
      const buttons=[...document.querySelectorAll('#role-options button')].map(button=>{
        const r=button.getBoundingClientRect()
        return {left:r.left,top:r.top,right:r.right,bottom:r.bottom}
      })
      return {dialog:{left:dialog.left,top:dialog.top,right:dialog.right,bottom:dialog.bottom},buttons}
    })
    assert.ok(roleDialog.dialog.left>=0&&roleDialog.dialog.right<=width+1&&
      roleDialog.dialog.top>=0&&roleDialog.dialog.bottom<=height+1,`${width}x${height} role dialog outside viewport`)
    assert.ok(roleDialog.buttons.every(button=>button.left>=0&&button.right<=width+1&&
      button.top>=0&&button.bottom<=height+1),`${width}x${height} role option outside viewport`)
    if(width===320)await shot('role-picker-small')
    await page.click('#close-role-picker')
  }
  await page.setViewportSize({width:1120,height:670})
  await page.waitForTimeout(350)
  await page.click('#pause')
  await page.click('#to-title')
  assert.ok(await page.isVisible('#home'))
  await page.click('#continue-game')
  assert.equal(await page.innerText('#team-guide-title'),'第 1 步 · 确认谁操作')
  assert.equal(await page.innerText('#role'),'① 当前：家长 · 换人')
  assert.equal(await page.innerText('#team-role'),'② 职业：领航员')
  assert.equal(await page.innerText('#team-leader'),'④ 队长：家长')
  assert.equal(await page.innerText('#leader-go'),'队长已确认 ✓')
  const resumedTeam=await state()
  for(const key of ['childRole','parentRole','activePlayer','leader','leaderConfirmed','contributors'])
    assert.deepEqual(resumedTeam[key],savedTeam[key],key)
  await page.click('#check')
  await page.waitForFunction(()=>document.querySelector('#team').hidden)
  await page.waitForSelector('#finish',{timeout:12000})
  assert.equal(await page.locator('#team').isVisible(),false)
  await finish('advanced')
  await page.click('#home-growth')
  await page.waitForSelector('#growth[open]')
  assert.match(await page.innerText('#growth-body'),/带回营地的一枚新蛋/)
  await shot('growth-camp')
  await page.click('#open-hatch')
  await shot('growth-hatch')
  await page.click('[data-habitat="water"]')
  assert.match(await page.innerText('#growth-status'),/温暖、干燥/)
  await page.click('[data-habitat="warm"]')
  assert.match(await page.innerText('#growth-status'),/米粒破壳/)
  const grown=await familyState()
  assert.equal(grown.world.egg,'hatched')
  assert.equal(grown.world.companions.length,2)
  assert.equal(grown.world.discovered.length,3)
  assert.ok(grown.world.album.some(entry=>entry.id==='hatch-ankylosaurus'))
  await page.click('[data-tab="book"]')
  assert.match(await page.innerText('#growth-body'),/已发现 3 \/ 6/)
  assert.match(await page.innerText('#growth-body'),/真实知识/)
  await shot('growth-book-complete')
  await page.click('[data-tab="album"]')
  assert.match(await page.innerText('#growth-body'),/豆豆回家啦/)
  assert.match(await page.innerText('#growth-body'),/米粒破壳啦/)
  await shot('growth-album')
  await page.click('[data-tab="save"]')
  await shot('growth-save')
  assert.match(await page.innerText('[data-profile="child"]'),/2 枚个人徽章/)
  await page.click('[data-profile="player-3"]')
  assert.equal(await page.innerText('#home-profile-name'),'🌟 朵朵')
  assert.match(await page.innerText('[data-profile="player-3"]'),/0 枚个人徽章/)
  await page.click('[data-profile="child"]')
  assert.equal(await page.innerText('#home-profile-name'),'🧒 小探险家')

  for(const [width,height] of [[320,568],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(300)
    await page.click('[data-tab="camp"]')
    const dialogLayout=await page.evaluate(()=>{
      const rect=selector=>{
        const r=document.querySelector(selector).getBoundingClientRect()
        return {left:r.left,top:r.top,right:r.right,bottom:r.bottom}
      }
      const dialog=document.querySelector('#growth')
      return {
        dialog:rect('#growth'),tabs:rect('#growth-tabs'),close:rect('#close-growth'),
        scrollWidth:dialog.scrollWidth,clientWidth:dialog.clientWidth,
        bodyScrollWidth:document.querySelector('#growth-body').scrollWidth,
        bodyClientWidth:document.querySelector('#growth-body').clientWidth,
      }
    })
    for(const [name,box] of Object.entries({dialog:dialogLayout.dialog,tabs:dialogLayout.tabs,close:dialogLayout.close})){
      assert.ok(box.left>=0&&box.right<=width+1&&box.top>=0&&box.bottom<=height+1,
        `${width}x${height} growth ${name} outside viewport`)
    }
    assert.ok(dialogLayout.scrollWidth<=dialogLayout.clientWidth+1,`${width}x${height} growth horizontal overflow`)
    assert.ok(dialogLayout.bodyScrollWidth<=dialogLayout.bodyClientWidth+1,
      `${width}x${height} growth body horizontal overflow`)
    if(width===320)await shot('growth-small')
  }
  await page.setViewportSize({width:1120,height:670})
  await page.waitForTimeout(300)
  await page.click('[data-tab="save"]')
  await page.locator('#backup-file').setInputFiles({
    name:'before-chapter.json',mimeType:'application/json',buffer:preGameBackup,
  })
  await page.waitForSelector('#confirm-import')
  await page.click('#confirm-import')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('备份已恢复'))
  const imported=await familyState()
  assert.equal(imported.world.egg,'locked')
  assert.equal(imported.world.album.length,0)
  assert.equal(imported.adventure,null)
  assert.ok(!(await page.locator('#continue-game').isVisible()))
  await page.click('#restore-rollback')
  await page.waitForSelector('#confirm-import')
  await page.click('#confirm-import')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('备份已恢复'))
  const rolledBack=await familyState()
  assert.equal(rolledBack.world.egg,'hatched')
  assert.equal(rolledBack.adventure.stage,'returned')
  assert.ok(await page.locator('#continue-game').isVisible())
  await page.click('#close-growth')
  await page.waitForSelector('#growth',{state:'hidden'})
  const postGameAdventure=await state()
  await page.click('#continue-game')
  await page.click('#story-action')
  await page.evaluate(()=>{
    const key='dino-wonder-island-family-v2'
    const newer=JSON.parse(localStorage.getItem(key))
    newer.adventure.revision='another-tab'
    localStorage.setItem(key,JSON.stringify(newer))
  })
  await page.click('#pause')
  await page.click('#to-title')
  assert.equal((await state()).revision,'another-tab')
  assert.match(await page.innerText('#save-error'),/另一页/)
  assert.equal(await page.evaluate(()=>window.__systemSpeechCalls),0)
  assert.ok(voiceResponses.length>20,`expected bundled voice clips, got ${voiceResponses.length}`)
  assert.ok(voiceResponses.every(status=>status===200))
  assert.deepEqual(errors,[])
  const migratedContext=await browser.newContext({viewport:{width:1120,height:670},hasTouch:true})
  const migratedPage=await migratedContext.newPage()
  await migratedPage.addInitScript(legacy=>{
    if(location.hostname==='127.0.0.1')localStorage.setItem('dino-wonder-island-save-v1',JSON.stringify(legacy))
  },postGameAdventure)
  await migratedPage.goto('http://127.0.0.1:4173/')
  await migratedPage.locator('#loading').waitFor({state:'hidden',timeout:20000})
  assert.ok(await migratedPage.locator('#continue-game').isVisible())
  const migrated=await migratedPage.evaluate(()=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  assert.equal(migrated.version,2)
  assert.equal(migrated.adventure.stage,'returned')
  assert.ok(migrated.world.album.some(entry=>entry.id==='chapter-dodo-home'))
  assert.ok(await migratedPage.evaluate(()=>Boolean(localStorage.getItem('dino-wonder-island-legacy-v1-backup'))))
  await migratedContext.close()
  const corruptContext=await browser.newContext({viewport:{width:1120,height:670},hasTouch:true})
  const corruptPage=await corruptContext.newPage()
  corruptPage.on('dialog',popup=>popup.accept())
  await corruptPage.addInitScript(()=>{
    if(location.hostname==='127.0.0.1')localStorage.setItem('dino-wonder-island-family-v2','{broken')
  })
  await corruptPage.goto('http://127.0.0.1:4173/')
  await corruptPage.locator('#loading').waitFor({state:'hidden',timeout:20000})
  assert.ok(!(await corruptPage.locator('#continue-game').isVisible()))
  await corruptPage.click('#home-growth')
  await corruptPage.click('[data-tab="save"]')
  assert.match(await corruptPage.innerText('#growth-status'),/存档损坏/)
  await corruptPage.click('#close-growth')
  await corruptPage.click('#new-game')
  await corruptPage.waitForSelector('#story[open]')
  assert.equal(await corruptPage.evaluate(()=>localStorage.getItem('dino-wonder-island-family-v2')),'{broken')
  assert.match(await corruptPage.innerText('#save-error'),/存档损坏/)
  await corruptContext.close()
  const disabled=await browser.newPage()
  await disabled.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl2'?null:original.call(this,type,...args)
    }
  })
  await disabled.goto('http://127.0.0.1:4173/')
  assert.match(await disabled.locator('#loading').innerText(),/WebGL 2/)
  console.log('Browser interactions and WebGL fallback OK')
}finally{await browser.close()}
