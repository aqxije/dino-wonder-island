import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
  headless:true,
  args:['--disable-background-networking'],
})
try{
  const context=await browser.newContext({viewport:{width:1120,height:760},acceptDownloads:true})
  const page=await context.newPage()
  const errors=[]
  page.setDefaultTimeout(10000)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})

  const family=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  const openCreator=async()=>{
    await page.click('#home-creator')
    await page.locator('#creator').waitFor({state:'visible'})
  }
  const closeCreator=async()=>{
    if(await page.locator('#creator').isVisible())await page.click('#close-creator')
  }

  // 初始编辑、唯一机关示例与放置工具
  await openCreator()
  assert.equal(await page.locator('#creator-grid .creator-cell').count(),35)
  assert.equal(await page.locator('#creator-palette button[data-tool]').count(),8)
  assert.equal(await page.locator('#creator-name').inputValue(),'豆豆的机关小路')
  await page.click('#creator-validate')
  assert.match(await page.locator('#creator-status').innerText(),/最少 6 步/)
  await page.click('#creator-palette button[data-tool="rock"]')
  await page.locator('#creator-grid .creator-cell').nth(1).click()
  await page.fill('#creator-name','小探险家的机关桥')
  await page.click('#creator-save')
  await page.waitForFunction(()=>document.querySelector('#creator')?.dataset.mode==='library')
  assert.equal(await page.locator('.creator-card').count(),1)
  assert.match(await page.locator('#creator-status').innerText(),/其他家庭成员可以试玩/)

  let saved=await family()
  let level=saved.world.creations[0]
  assert.equal(level.title,'小探险家的机关桥')
  assert.equal(level.authorId,'child')
  assert.equal(level.tiles[1],'rock')
  assert.equal(level.plays,0)
  assert.equal(level.completions,0)
  const creationId=level.id
  const createdAt=level.createdAt

  // 另一位家庭成员不能编辑，但可以试玩
  await closeCreator()
  await page.click('#home-profile')
  await page.click('[data-profile="parent"]')
  await page.click('#close-growth')
  await openCreator()
  assert.equal(await page.locator('.creator-card').count(),1)
  assert.equal(await page.locator('[data-play-creation]').count(),1)
  assert.equal(await page.locator('[data-edit-creation]').count(),0)
  await page.click('[data-play-creation]')
  await page.waitForFunction(()=>document.querySelector('#creator')?.dataset.mode==='play')
  assert.equal(await page.locator('#creator-play-grid .creator-cell').count(),35)
  assert.match(await page.locator('#creator-play-title').innerText(),/同行家长试玩/)
  saved=await family();level=saved.world.creations[0]
  assert.equal(level.plays,1)
  assert.equal(level.completions,0)

  // 按示例路线收齐叶片、启动开关并经过机关桥
  await page.click('#creator-play-controls [data-move="right"]')
  assert.match(await page.locator('#creator-play-status').innerText(),/机关桥还没有打开|叶片/)
  for(let step=0;step<5;step++)await page.click('#creator-play-controls [data-move="right"]')
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')).world.creations[0].completions===1)
  assert.match(await page.locator('#creator-play-status').innerText(),/完成啦/)
  assert.ok(await page.locator('#creator-play-controls [data-move]').first().isDisabled())
  await page.keyboard.press('ArrowRight')
  saved=await family();level=saved.world.creations[0]
  assert.equal(level.plays,1)
  assert.equal(level.completions,1)

  await page.click('#creator-play-back')
  assert.match(await page.locator('.creator-card-meta').innerText(),/试玩 1 次.*完成 1 次/s)

  // 创作者可以回到原作品编辑，保存后统计与创建时间保留
  await closeCreator()
  await page.click('#home-profile')
  await page.click('[data-profile="child"]')
  await page.click('#close-growth')
  await openCreator()
  assert.equal(await page.locator('[data-edit-creation]').count(),1)
  await page.click('[data-edit-creation]')
  await page.waitForFunction(()=>document.querySelector('#creator')?.dataset.mode==='edit')
  assert.equal(await page.locator('#creator-name').inputValue(),'小探险家的机关桥')
  await page.fill('#creator-name','小探险家的机关桥·改')
  await page.click('#creator-save')
  await page.waitForFunction(()=>document.querySelector('#creator')?.dataset.mode==='library')
  saved=await family()
  assert.equal(saved.world.creations.length,1)
  level=saved.world.creations[0]
  assert.equal(level.id,creationId)
  assert.equal(level.title,'小探险家的机关桥·改')
  assert.equal(level.createdAt,createdAt)
  assert.equal(level.plays,1)
  assert.equal(level.completions,1)

  // 缺少起终点的空白画布不能通过也不能保存
  await page.click('#creator-modes [data-creator-mode="edit"]')
  await page.click('#creator-blank')
  await page.click('#creator-validate')
  assert.match(await page.locator('#creator-status').innerText(),/起点|终点/)
  await page.click('#creator-save')
  assert.match(await page.locator('#creator-status').innerText(),/还没有通过验证|需要.*起点/)
  assert.equal((await family()).world.creations.length,1)
  await page.click('#creator-example')
  await page.click('#creator-validate')
  assert.match(await page.locator('#creator-status').innerText(),/验证通过/)
  await closeCreator()

  // 窄屏编辑与横屏作品库均不横向溢出
  for(const viewport of [{width:320,height:568},{width:844,height:390}]){
    await page.setViewportSize(viewport)
    await openCreator()
    if(await page.locator('#creator').getAttribute('data-mode')==='library')await page.click('[data-edit-creation]')
    const layout=await page.evaluate(()=>{
      const dialog=document.querySelector('#creator'),view=document.querySelector('#creator-edit')
      const r=dialog.getBoundingClientRect()
      return {w:innerWidth,left:r.left,right:r.right,dialogScroll:dialog.scrollWidth,dialogClient:dialog.clientWidth,viewScroll:view.scrollWidth,viewClient:view.clientWidth,doc:document.documentElement.scrollWidth}
    })
    assert.ok(layout.left>=-1&&layout.right<=layout.w+1,JSON.stringify({viewport,layout}))
    assert.ok(layout.dialogScroll<=layout.dialogClient+2,JSON.stringify({viewport,layout}))
    assert.ok(layout.viewScroll<=layout.viewClient+2,JSON.stringify({viewport,layout}))
    assert.ok(layout.doc<=layout.w+1,JSON.stringify({viewport,layout}))
    await closeCreator()
  }
  await page.setViewportSize({width:1120,height:760})

  // 备份、刷新与离线恢复保留作品及试玩统计
  await page.click('#home-growth')
  await page.click('[data-tab="save"]')
  const downloadPromise=page.waitForEvent('download')
  await page.click('#export-backup')
  const download=await downloadPromise
  const backup=JSON.parse(await readFile(await download.path(),'utf8'))
  assert.equal(backup.data.world.creations.length,1)
  assert.equal(backup.data.world.creations[0].plays,1)
  assert.equal(backup.data.world.creations[0].completions,1)
  await page.click('#close-growth')
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openCreator()
  assert.equal(await page.locator('.creator-card').count(),1)
  assert.match(await page.locator('.creator-card').innerText(),/小探险家的机关桥·改/)
  await closeCreator()

  await page.evaluate(()=>navigator.serviceWorker?.ready)
  await context.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openCreator()
  assert.equal(await page.locator('.creator-card').count(),1)
  await closeCreator()
  await context.setOffline(false)

  assert.deepEqual(errors,[])
  console.log('v0.8 family creation, validation, cross-player play, edit, backup, layout and offline OK')
}finally{
  await browser.close()
}
