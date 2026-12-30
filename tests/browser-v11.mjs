import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const output=await mkdtemp(join(tmpdir(),'dino-v11-'))
console.log('Screenshots:',output)
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
  headless:true,
  args:['--disable-background-networking'],
})

try{
  const context=await browser.newContext({
    viewport:{width:1120,height:760},
    hasTouch:true,
    acceptDownloads:true,
  })
  const page=await context.newPage()
  const errors=[]
  page.setDefaultTimeout(12000)
  page.on('dialog',popup=>popup.accept())
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{
    if(message.type()==='error')errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})

  const family=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  const usage=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dino-wonder-island-routine-v1')||'null'))
  const setUsage=async patch=>{
    await page.evaluate(next=>{
      const now=Date.now(),date=new Date(now)
      const day=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
      localStorage.setItem('dino-wonder-island-routine-v1',JSON.stringify({
        version:1,day,todaySeconds:0,sessionSeconds:0,sessionsToday:0,sessionActive:false,
        sessionWarnLimit:0,dailyWarnLimit:0,breakUntil:0,updatedAt:now,...next,
      }))
    },patch)
  }
  const openGrowth=async tab=>{
    if(await page.locator('#growth').evaluate(node=>node.open))await page.click('#close-growth')
    await page.click('#home-growth')
    await page.waitForSelector('#growth[open]')
    await page.click(`[data-tab="${tab}"]`)
  }
  const saveRoutine=async({session,daily,breakMinutes,allow})=>{
    await openGrowth('routine')
    await page.selectOption('#routine-session',String(session))
    await page.selectOption('#routine-daily',String(daily))
    await page.selectOption('#routine-break',String(breakMinutes))
    await page.locator('#routine-next').setChecked(allow)
    await page.click('#routine-save')
    await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('节奏建议已保存'))
    await page.click('#close-growth')
  }
  const closeNotice=async()=>{
    if(await page.locator('#routine-notice').isVisible()){
      await page.click('#routine-notice-close')
      await page.waitForFunction(()=>{
        const node=document.querySelector('#routine-notice')
        return !node?.classList.contains('show')&&!node?.matches(':popover-open')
      })
    }
  }
  const controlHeight=async selector=>{
    const box=await page.locator(selector).boundingBox()
    assert.ok(box&&box.height>=44,`${selector} height ${box?.height}`)
  }

  // 默认全部关闭：家长面板可读，旧活动不被阻挡。
  for(const [width,height]of[[1120,760],[390,844],[320,568],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(80)
    const shortHome=await page.locator('#home button:visible, #home select:visible').evaluateAll(nodes=>
      nodes.filter(node=>node.getBoundingClientRect().height<44).map(node=>({id:node.id,h:node.getBoundingClientRect().height})))
    assert.deepEqual(shortHome,[],`${width}x${height} short home controls`)
    const clippedHome=await page.locator('#home button:visible').evaluateAll(nodes=>
      nodes.filter(node=>node.scrollWidth>node.clientWidth+1||node.scrollHeight>node.clientHeight+1)
        .map(node=>({id:node.id,text:node.textContent,sw:node.scrollWidth,cw:node.clientWidth,sh:node.scrollHeight,ch:node.clientHeight})))
    assert.deepEqual(clippedHome,[],`${width}x${height} clipped home buttons`)
    const trialLines=await page.locator('#home-trials').evaluate(node=>{
      const range=document.createRange()
      range.selectNodeContents(node)
      return {lines:range.getClientRects().length,whiteSpace:getComputedStyle(node).whiteSpace}
    })
    assert.deepEqual(trialLines,{lines:1,whiteSpace:'nowrap'},`${width}x${height} home trials label`)
  }
  await page.setViewportSize({width:1120,height:760})
  for(const corrupt of['','{']){
    await page.evaluate(value=>localStorage.setItem('dino-wonder-island-routine-v1',value),corrupt)
    await openGrowth('routine')
    const recoveredUsage=await usage()
    assert.equal(recoveredUsage.version,1)
    assert.equal(recoveredUsage.todaySeconds,0)
    assert.equal(recoveredUsage.sessionActive,false)
  }
  assert.equal(await page.locator('#routine-session').inputValue(),'0')
  assert.equal(await page.locator('#routine-daily').inputValue(),'0')
  assert.equal(await page.locator('#routine-break').inputValue(),'0')
  assert.equal(await page.locator('#routine-next').isChecked(),true)
  assert.match(await page.locator('#routine-summary').innerText(),/尚未开始/)
  assert.match(await page.locator('.routine-intro').innerText(),/不中断正在完成的一步.*不.*上传网络/s)
  await page.locator('#routine-form select').first().focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'routine-daily')
  await page.click('#close-growth')
  await page.tap('#home-challenge')
  await page.waitForSelector('#challenge[open]')
  await controlHeight('#close-challenge')
  await page.click('#close-challenge')
  await page.tap('#home-creator')
  await page.waitForSelector('#creator[open]')
  await controlHeight('#close-creator')
  await page.click('#close-creator')

  // 保存、备份与刷新保留设置。
  await saveRoutine({session:5,daily:30,breakMinutes:0,allow:false})
  let saved=await family()
  assert.deepEqual(saved.routine,{sessionMinutes:5,dailyMinutes:30,breakMinutes:0,allowNextSession:false})
  await openGrowth('save')
  const downloadPromise=page.waitForEvent('download')
  await page.click('#export-backup')
  const backup=JSON.parse(await readFile(await (await downloadPromise).path(),'utf8'))
  assert.deepEqual(backup.data.routine,saved.routine)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openGrowth('routine')
  assert.equal(await page.locator('#routine-session').inputValue(),'5')
  assert.equal(await page.locator('#routine-daily').inputValue(),'30')
  assert.equal(await page.locator('#routine-next').isChecked(),false)
  await page.click('#close-growth')

  // 单场限制：结束一场后阻止下一场，家长允许后恢复。
  await setUsage({sessionsToday:0,sessionActive:false,breakUntil:0})
  await page.tap('#home-challenge')
  await page.waitForSelector('#challenge[open]')
  await page.click('#close-challenge')
  await openGrowth('routine')
  await page.tap('#routine-finish')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('这一场已经结束'))
  assert.equal(await page.locator('#routine-notice').isVisible(),false)
  await page.click('#close-growth')
  await page.locator('#home-challenge').focus()
  await page.keyboard.press('Enter')
  await page.waitForSelector('#routine-notice.show, #routine-notice:popover-open')
  assert.match(await page.locator('#routine-notice-title').innerText(),/今天先玩到这里/)
  assert.equal(await page.locator('#challenge').evaluate(node=>node.open),false)
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'routine-notice-close')
  const blockedNotice=await page.locator('#routine-notice').boundingBox()
  const homeAction=await page.locator('#home-challenge').boundingBox()
  const overlap=blockedNotice&&homeAction&&Math.max(0,Math.min(blockedNotice.x+blockedNotice.width,homeAction.x+homeAction.width)-Math.max(blockedNotice.x,homeAction.x))*Math.max(0,Math.min(blockedNotice.y+blockedNotice.height,homeAction.y+homeAction.height)-Math.max(blockedNotice.y,homeAction.y))
  assert.equal(overlap,0)
  await closeNotice()
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'home-challenge')
  await saveRoutine({session:5,daily:30,breakMinutes:0,allow:true})
  await page.tap('#home-challenge')
  await page.waitForSelector('#challenge[open]')
  await page.click('#close-challenge')

  // 休息间隔：结束本场后阻止新活动；休息到期后恢复。
  await openGrowth('routine')
  await page.selectOption('#routine-break','5')
  await page.click('#routine-save')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('节奏建议已保存'))
  await page.tap('#routine-finish')
  await page.waitForFunction(()=>/休息 5 分钟/.test(document.querySelector('#routine-notice-text')?.textContent??''))
  await page.waitForSelector('#routine-notice.show, #routine-notice:popover-open')
  await page.waitForFunction(()=>document.querySelector('#routine-notice')?.parentElement===document.querySelector('#growth'))
  const inDialogNotice=await page.locator('#routine-notice').boundingBox()
  const routineFormBox=await page.locator('#routine-form').boundingBox()
  assert.ok(inDialogNotice&&routineFormBox&&inDialogNotice.y+inDialogNotice.height<=routineFormBox.y+1)
  const closeGrowthBox=await page.locator('#close-growth').boundingBox()
  const noticeCloseBox=await page.locator('#routine-notice-close').boundingBox()
  const dialogOverlap=closeGrowthBox&&noticeCloseBox&&Math.max(0,Math.min(closeGrowthBox.x+closeGrowthBox.width,noticeCloseBox.x+noticeCloseBox.width)-Math.max(closeGrowthBox.x,noticeCloseBox.x))*Math.max(0,Math.min(closeGrowthBox.y+closeGrowthBox.height,noticeCloseBox.y+noticeCloseBox.height)-Math.max(closeGrowthBox.y,noticeCloseBox.y))
  assert.equal(dialogOverlap,0)
  assert.equal(await page.locator('#routine-notice').isVisible(),true)
  await page.click('#close-growth')
  await page.tap('#home-trials')
  await page.waitForSelector('#routine-notice.show, #routine-notice:popover-open')
  assert.match(await page.locator('#routine-notice-title').innerText(),/休息时间/)
  assert.match(await page.locator('#routine-notice-text').innerText(),/先休息一会儿/)
  assert.equal(await page.locator('#trials').evaluate(node=>node.open),false)
  for(const [width,height]of[[1120,760],[390,844],[320,568],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(100)
    const box=await page.locator('#routine-notice').boundingBox()
    assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,`${width}x${height} notice bounds`)
    assert.ok((await page.locator('#routine-notice-close').boundingBox()).height>=44)
    if(width===390)await page.screenshot({path:join(output,'routine-notice.png')})
  }
  await page.setViewportSize({width:1120,height:760})
  await page.evaluate(()=>{
    const story=document.querySelector('#story')
    story.classList.add('reunion')
    story.querySelector('#story-title').textContent='找到家人啦！'
    story.querySelector('#story-text').textContent='豆豆和妈妈团聚了。一起回萌芽营地吧！'
    story.querySelector('#story-action').textContent='带豆豆回营'
    story.showModal()
  })
  await page.waitForFunction(()=>document.querySelector('#routine-notice')?.parentElement===document.querySelector('#story'))
  const reunionNotice=await page.evaluate(()=>{
    const story=document.querySelector('#story'),notice=document.querySelector('#routine-notice')
    const style=getComputedStyle(notice)
    return {
      columnStart:style.gridColumnStart,columnEnd:style.gridColumnEnd,
      overflow:story.scrollWidth-story.clientWidth,
    }
  })
  assert.equal(reunionNotice.columnStart,'1')
  assert.equal(reunionNotice.columnEnd,'-1')
  assert.ok(reunionNotice.overflow<=1,JSON.stringify(reunionNotice))
  await page.evaluate(()=>{
    const story=document.querySelector('#story')
    story.close()
    story.classList.remove('reunion')
  })
  await page.waitForFunction(()=>document.querySelector('#routine-notice')?.parentElement===document.body)
  await page.click('#home-settings')
  await page.waitForSelector('#menu[open]')
  await page.waitForFunction(()=>document.querySelector('#routine-notice')?.parentElement===document.querySelector('#menu'))
  assert.equal(await page.locator('#routine-notice').isVisible(),true)
  await page.click('#resume')
  await page.waitForFunction(()=>!document.querySelector('#menu')?.open)
  await page.waitForFunction(()=>document.querySelector('#routine-notice')?.parentElement===document.body)
  assert.equal(await page.locator('#routine-notice').isVisible(),true)
  await closeNotice()
  const breakEnd=Date.now()-1000
  await page.evaluate(until=>{
    const value=JSON.parse(localStorage.getItem('dino-wonder-island-routine-v1'))
    value.breakUntil=until
    localStorage.setItem('dino-wonder-island-routine-v1',JSON.stringify(value))
  },breakEnd)
  await page.tap('#home-trials')
  await page.waitForSelector('#trials[open]')
  await controlHeight('#close-trials')
  await closeNotice()
  await page.click('#close-trials')

  // 离开页面同样结束本场；重载后休息门卫生效。
  await page.tap('#home-challenge')
  await page.waitForSelector('#challenge[open]')
  await page.click('#close-challenge')
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await page.tap('#home-challenge')
  await page.waitForSelector('#routine-notice.show, #routine-notice:popover-open')
  assert.match(await page.locator('#routine-notice-title').innerText(),/休息时间/)
  assert.equal(await page.locator('#challenge').evaluate(node=>node.open),false)
  await closeNotice()
  await page.evaluate(until=>{
    const value=JSON.parse(localStorage.getItem('dino-wonder-island-routine-v1'))
    value.breakUntil=until
    localStorage.setItem('dino-wonder-island-routine-v1',JSON.stringify(value))
  },Date.now()-1000)

  // 单次建议时长只提醒、不强制关闭当前游戏，且只提醒一次。
  await setUsage({
    todaySeconds:299,sessionSeconds:299,sessionsToday:1,sessionActive:true,
    sessionWarnLimit:0,dailyWarnLimit:0,breakUntil:0,
  })
  await page.tap('#home-trials')
  await page.waitForFunction(()=>/这一场已经玩了 5 分钟/.test(document.querySelector('#routine-notice-text')?.textContent??''),null,{timeout:5000})
  assert.equal(await page.locator('#routine-notice').isVisible(),true)
  assert.equal(await page.locator('#trials').evaluate(node=>node.open),true)
  await closeNotice()
  await page.click('#close-trials')

  // 每日建议时长同样温和提醒，不关闭正在进行的活动。
  await setUsage({
    todaySeconds:1799,sessionSeconds:0,sessionsToday:2,sessionActive:true,
    sessionWarnLimit:0,dailyWarnLimit:0,breakUntil:0,
  })
  await page.tap('#home-world')
  await page.waitForFunction(()=>/今天累计已经到建议时长/.test(document.querySelector('#routine-notice-text')?.textContent??''),null,{timeout:5000})
  await controlHeight('#close-worldbook')
  assert.equal(await page.locator('#worldbook').evaluate(node=>node.open),true)
  await closeNotice()

  // 对话框内入口被守卫后，即使先关闭承载提示的对话框，焦点也不落回隐藏按钮。
  await setUsage({
    todaySeconds:1800,sessionSeconds:0,sessionsToday:2,sessionActive:false,
    sessionWarnLimit:0,dailyWarnLimit:30,breakUntil:0,
  })
  await page.click('#world-trials')
  await page.waitForSelector('#routine-notice.show, #routine-notice:popover-open')
  assert.equal(await page.locator('#trials').evaluate(node=>node.open),false)
  await page.click('#close-worldbook')
  await page.waitForFunction(()=>document.querySelector('#routine-notice')?.parentElement===document.body)
  await closeNotice()
  assert.equal(await page.evaluate(()=>document.activeElement?.closest('dialog:not([open])')===null),true)
  await setUsage({todaySeconds:0,sessionSeconds:0,sessionsToday:0,sessionActive:false,breakUntil:0})

  // 节奏设置面板与摘要多尺寸可用。
  await openGrowth('routine')
  for(const [width,height]of[[1120,760],[390,844],[320,568],[844,390]]){
    await page.setViewportSize({width,height})
    await page.waitForTimeout(120)
    const layout=await page.evaluate(()=>{
      const dialog=document.querySelector('#growth')
      const panel=document.querySelector('.routine-panel')
      const rect=dialog.getBoundingClientRect()
      return {
        left:rect.left,bottom:rect.bottom,right:rect.right,
        dialogOverflow:dialog.scrollWidth-dialog.clientWidth,
        panelOverflow:panel.scrollWidth-panel.clientWidth,
        doc:document.documentElement.scrollWidth,
      }
    })
    assert.ok(layout.left>=-1&&layout.right<=width+1&&layout.bottom<=height+1,JSON.stringify({width,height,layout}))
    assert.ok(layout.dialogOverflow<=1&&layout.panelOverflow<=1&&layout.doc<=width+1,JSON.stringify({width,height,layout}))
    const short=await page.locator('#growth .routine-panel button:visible, #growth .routine-panel select:visible, #growth .routine-panel .routine-check:visible').evaluateAll(nodes=>
      nodes.filter(node=>node.getBoundingClientRect().height<44).map(node=>({id:node.id,h:node.getBoundingClientRect().height})))
    assert.deepEqual(short,[],`${width}x${height} short controls`)
    const shortTabs=await page.locator('#growth-tabs button:visible').evaluateAll(nodes=>
      nodes.filter(node=>node.getBoundingClientRect().height<44).map(node=>({text:node.textContent,h:node.getBoundingClientRect().height})))
    assert.deepEqual(shortTabs,[],`${width}x${height} short tabs`)
    await controlHeight('#close-growth')
    if(width===390)await page.screenshot({path:join(output,'routine-phone.png')})
    if(width===844)await page.screenshot({path:join(output,'routine-landscape.png')})
  }
  await page.setViewportSize({width:1120,height:760})
  await page.screenshot({path:join(output,'routine-settings-desktop.png')})
  await page.click('#close-growth')

  await page.evaluate(()=>navigator.serviceWorker?.ready)
  await context.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openGrowth('routine')
  assert.equal(await page.locator('#routine-session').inputValue(),'5')
  assert.equal(await page.locator('#routine-next').isChecked(),true)
  await page.click('#close-growth')
  await context.setOffline(false)

  // 合法备份导入后，节奏设置随家庭存档恢复。
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  const imported=JSON.parse(JSON.stringify(backup))
  imported.data.routine={sessionMinutes:15,dailyMinutes:45,breakMinutes:10,allowNextSession:true}
  await openGrowth('save')
  await page.locator('#backup-file').setInputFiles({
    name:'routine-backup.json',
    mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(imported)),
  })
  await page.waitForSelector('#confirm-import')
  await page.click('#confirm-import')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('备份已恢复'))
  await page.click('#close-growth')
  await openGrowth('routine')
  assert.equal(await page.locator('#routine-session').inputValue(),'15')
  assert.equal(await page.locator('#routine-daily').inputValue(),'45')
  assert.equal(await page.locator('#routine-break').inputValue(),'10')
  assert.equal(await page.locator('#routine-next').isChecked(),true)
  await page.click('#close-growth')

  assert.deepEqual(errors,[])
  console.log('v0.11 family routine, guards, reminders, persistence, layouts and offline OK')
}finally{
  await browser.close()
}
