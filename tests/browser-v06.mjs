import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
  headless:true,
  args:['--disable-background-networking'],
})
try{
  const context=await browser.newContext({viewport:{width:1120,height:720},acceptDownloads:true})
  const page=await context.newPage()
  const errors=[]
  page.setDefaultTimeout(10000)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})

  const state=()=>page.locator('#challenge').evaluate(node=>({...node.dataset}))
  const openChallenge=async()=>{
    await page.click('#home-challenge')
    await page.locator('#challenge').waitFor({state:'visible'})
    await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='home')
  }
  const closeChallenge=async()=>{
    if(await page.locator('#challenge').isVisible())await page.click('#close-challenge')
  }
  const startTask=async(id)=>{
    await page.click(`button[data-challenge="${id}"]`)
    await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='active')
  }
  const solveTwin=async()=>{
    const sample=(await page.locator('.challenge-scene-item span').first().innerText()).trim()
    const choices=page.locator('[data-choice]')
    let solved=false
    for(let index=0;index<await choices.count();index++){
      if((await choices.nth(index).locator('span').innerText()).trim()===sample){
        await choices.nth(index).click();solved=true;break
      }
    }
    assert.ok(solved,'找到与样本相同的双胞胎花纹')
    await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='complete')
  }
  const backToLibrary=async()=>{
    await page.click('#challenge-back-home')
    await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='home')
  }
  const readProfile=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))

  assert.equal(await page.locator('#home-challenge').innerText(),'专注挑战')
  await openChallenge()
  assert.equal(await page.locator('button[data-challenge]').count(),10)
  assert.equal(await page.locator('[data-station]').count(),3)
  assert.equal((await state()).profile,'child')
  assert.equal(await page.locator('#challenge-lock').isChecked(),false)

  // 六档、观察站和“当前题冻结”边界
  await page.selectOption('#challenge-level','observer')
  await startTask('twin-patterns')
  assert.equal((await state()).taskLevel,'observer')
  assert.match(await page.locator('.challenge-task-head').innerText(),/小小观察员/)
  await page.selectOption('#challenge-level','master')
  assert.equal((await state()).taskLevel,'observer','修改偏好不会暗改当前题')
  assert.match(await page.locator('.challenge-task-head').innerText(),/小小观察员/)
  await page.selectOption('#challenge-level','observer')
  await solveTwin()
  assert.equal((await state()).recommendedLevel,'explorer')
  assert.match(await page.locator('#challenge-status').innerText(),/下一道观察题.*森林探险家/)
  assert.equal((await state()).recordCount,'1')

  // 记录进入当前玩家，不串到另一位玩家
  await backToLibrary()
  await closeChallenge()
  await page.click('#home-growth')
  await page.click('[data-tab="record"]')
  let recordText=await page.locator('#growth-body').innerText()
  assert.match(recordText,/小探险家.*行为记录/)
  assert.match(recordText,/找到双胞胎/)
  assert.match(recordText,/1.*完成活动/s)
  assert.match(recordText,/不打分/)
  await page.click('#close-growth')

  await page.click('#home-profile')
  await page.click('[data-profile="parent"]')
  await page.click('#close-growth')
  await page.click('#home-growth')
  await page.click('[data-tab="record"]')
  assert.match(await page.locator('#growth-body').innerText(),/还没有挑战记录/)
  await page.click('#close-growth')
  await page.click('#home-profile')
  await page.click('[data-profile="child"]')
  await page.click('#close-growth')

  // 手动锁定：独立完成只记事实，不改变下一题
  await openChallenge()
  assert.equal((await state()).level,'observer')
  assert.match(await page.locator('button[data-challenge="twin-patterns"]').innerText(),/森林探险家/)
  await page.check('#challenge-lock')
  await startTask('twin-patterns')
  assert.equal((await state()).taskLevel,'explorer')
  await solveTwin()
  assert.equal((await state()).recommendedLevel,'explorer')
  assert.equal((await state()).recordCount,'2')
  await backToLibrary()
  await page.uncheck('#challenge-lock')

  // 记忆题：记住前图，再根据前后差异作答
  await startTask('guard-eggs')
  const eggSlots=await page.locator('.challenge-scene-item').evaluateAll(items=>items.filter(item=>item.querySelector('span')?.textContent?.trim()==='🥚').map(item=>item.dataset.scene))
  await page.click('#challenge-remember')
  const remaining=await page.locator('.challenge-scene-item').evaluateAll(items=>items.filter(item=>item.querySelector('span')?.textContent?.trim()==='🥚').map(item=>item.dataset.scene))
  const missingId=eggSlots.find(id=>!remaining.includes(id))
  assert.ok(missingId)
  const missing=Number(missingId.split('-')[1])
  assert.ok(missing>0)
  await page.locator('[data-choice]').filter({hasText:`第 ${missing} 个草窝`}).click()
  await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='complete')
  assert.equal((await state()).recommendedLevel,'explorer')
  assert.equal((await state()).recordCount,'3')
  await backToLibrary()

  // 回声题：用等价图示顺序复现音高序列
  await startTask('valley-echo')
  const sequence=await page.locator('.challenge-echo .challenge-sequence').first().locator('span[data-tone]').evaluateAll(nodes=>nodes.map(node=>node.dataset.tone))
  assert.ok(sequence.length>=2)
  for(const tone of sequence)await page.click(`.challenge-echo button[data-tone="${tone}"]`)
  await page.click('#challenge-submit-sequence')
  await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='complete')
  assert.equal((await state()).recommendedLevel,'researcher')
  assert.equal((await state()).recordCount,'4')

  // 观察站没有计时与奖励，只记一次观察行为
  await backToLibrary()
  await page.click('#challenge-modes [data-mode="station"]')
  await page.click('[data-station="parasaurolophus-watch"]')
  await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='active')
  for(let step=0;step<7&&await page.locator('[data-choice]').count()===0;step++)await page.click('#challenge-observe')
  assert.ok(await page.locator('[data-choice]').count()>0)
  await page.locator('[data-choice]').filter({hasText:'北边安静查看泥地'}).click()
  await page.waitForFunction(()=>document.querySelector('#challenge')?.dataset.state==='complete')
  assert.equal((await state()).recommendedLevel,'explorer')
  assert.equal((await state()).recordCount,'5')
  assert.match(await page.locator('#challenge-status').innerText(),/观察记录已保存/)
  assert.match(await page.locator('.challenge-result').innerText(),/不改难度/)
  await page.click('#close-challenge')

  // 存档、备份与刷新恢复携带挑战偏好和历史
  const saved=await readProfile()
  const child=saved.profiles.find(profile=>profile.id==='child')
  const parent=saved.profiles.find(profile=>profile.id==='parent')
  assert.equal(child.challenge.history.length,5)
  assert.equal(parent.challenge.history.length,0)
  assert.deepEqual(child.challenge.preferences.byDimension,{observation:'explorer',memory:'researcher'})
  await page.click('#home-growth')
  await page.click('[data-tab="record"]')
  assert.match(await page.locator('#growth-body').innerText(),/5.*完成活动/s)
  await page.click('[data-tab="save"]')
  const downloadPromise=page.waitForEvent('download')
  await page.click('#export-backup')
  const download=await downloadPromise
  const backup=JSON.parse(await readFile(await download.path(),'utf8'))
  assert.equal(backup.data.profiles.find(profile=>profile.id==='child').challenge.history.length,5)
  await page.click('#close-growth')
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openChallenge()
  assert.equal(await page.locator('#challenge').getAttribute('data-profile'),'child')
  assert.equal(await page.locator('#challenge-level').inputValue(),'observer')
  await closeChallenge()

  // 窄屏与横屏都留在视口内
  for(const viewport of [{width:320,height:568},{width:844,height:390}]){
    await page.setViewportSize(viewport)
    await openChallenge()
    const box=await page.evaluate(()=>{
      const dialog=document.querySelector('#challenge')
      const rect=dialog.getBoundingClientRect()
      return {innerWidth,left:rect.left,right:rect.right,scrollWidth:dialog.scrollWidth,clientWidth:dialog.clientWidth,docWidth:document.documentElement.scrollWidth}
    })
    assert.ok(box.left>=-1&&box.right<=box.innerWidth+1,JSON.stringify({viewport,box}))
    assert.ok(box.scrollWidth<=box.clientWidth+2,JSON.stringify({viewport,box}))
    assert.ok(box.docWidth<=box.innerWidth+1,JSON.stringify({viewport,box}))
    await closeChallenge()
  }

  // 离线重载后任务库仍可用
  await page.setViewportSize({width:1120,height:720})
  await page.evaluate(()=>navigator.serviceWorker?.ready)
  await context.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openChallenge()
  assert.equal(await page.locator('button[data-challenge]').count(),10)
  await closeChallenge()
  await context.setOffline(false)

  assert.deepEqual(errors,[])
  console.log('v0.6 challenge, observation station, records, persistence, layout and offline OK')
}finally{
  await browser.close()
}
