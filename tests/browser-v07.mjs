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
  const world=async()=>(await family()).world.expedition
  const openWorld=async(expectedRegion='camp')=>{
    await page.click('#home-world')
    await page.locator('#worldbook').waitFor({state:'visible'})
    assert.equal(await page.locator('#worldbook').getAttribute('data-region'),expectedRegion)
  }
  const closeWorld=async()=>{
    if(await page.locator('#worldbook').isVisible())await page.click('#close-worldbook')
  }
  const waitWeather=async(expected)=>{
    await page.click('#world-wait')
    await page.waitForFunction(value=>document.querySelector('#worldbook')?.dataset.weather===value,expected)
  }
  const travel=async(id)=>{
    await page.click(`#world-map button[data-region-travel="${id}"]`)
    await page.waitForFunction(value=>document.querySelector('#worldbook')?.dataset.region===value,id)
  }
  const observe=async(species)=>{
    await page.click('#world-observe')
    await page.waitForFunction(name=>JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')).world.expedition.observed.includes(name),species)
  }
  const currentStep=async()=>{
    await page.click('#world-task-hint')
    return (await page.locator('.world-hint li').last().innerText()).trim()
  }

  await openWorld()
  assert.equal(await page.locator('#world-map button').count(),6)
  assert.equal(await page.locator('#world-sidequests .world-quest').count(),3)
  assert.match(await page.locator('#world-progress').innerText(),/1 \/ 6 区.*0 \/ 3 物种/s)

  // 雨天时营地通往高地的边关闭；经森林转高地在雾天可达
  await waitWeather('rain')
  assert.ok(await page.locator('#world-map button[data-region-travel="wind-highland"]').isDisabled())
  assert.match(await page.locator('#world-map button[data-region-travel="wind-highland"]').innerText(),/天气暂不通行/)
  await waitWeather('fog')
  await travel('forest')
  await travel('wind-highland')
  await observe('parasaurolophus')
  let state=await world()
  assert.ok(state.sideQuests.includes('highland-fog'))

  // 可回访旧区域
  await travel('forest')
  await travel('camp')
  state=await world()
  assert.ok(state.visited.includes('wind-highland'))
  assert.equal(state.region,'camp')

  // 晴天红岩暖石、雨天浅湾水纹
  await waitWeather('wind')
  await waitWeather('sunny')
  await travel('forest')
  await travel('red-rock')
  await observe('stegosaurus')
  await travel('tidal-bay')
  await waitWeather('rain')
  await observe('spinosaurus')
  state=await world()
  assert.deepEqual(new Set(state.sideQuests),new Set(['highland-fog','red-rock-sun','tidal-rain']))

  // 通过河谷补齐最后一区，主调查只结算一次
  await travel('river')
  state=await world()
  assert.equal(state.visited.length,6)
  assert.equal(state.observed.length,3)
  assert.equal(state.mainComplete,true)
  assert.match(await page.locator('#worldbook-status').innerText(),/群岛生态调查完成/)
  await travel('camp')
  state=await world()
  assert.equal(state.region,'camp')

  // 随机任务按提示逐步完成，证明存在可跟随的路线
  await page.click('#world-new-task')
  await page.waitForFunction(()=>Boolean(document.querySelector('#worldbook')?.dataset.task))
  const firstTask=(await world()).activeTask.id
  let solved=false
  for(let step=0;step<14;step++){
    if(!(await page.locator('#world-complete-task').isDisabled())){
      await page.click('#world-complete-task')
      solved=true;break
    }
    const next=await currentStep()
    if(next.includes('等下一段天气')){
      await page.click('#world-wait')
    }else if(next.startsWith('前往')){
      const name=next.slice(2)
      const region=await page.locator('#world-map button[data-region-travel]').evaluateAll((buttons,target)=>{
        const found=buttons.find(button=>button.innerText.includes(target))
        return found?.dataset.regionTravel??''
      },name)
      assert.ok(region,`路线提示 ${next} 应有对应区域`)
      await travel(region)
    }else assert.fail(`未知路线提示：${next}`)
  }
  assert.ok(solved,'随机任务必须能在提示路线内完成')
  await page.waitForFunction(()=>!document.querySelector('#worldbook')?.dataset.task)
  state=await world()
  assert.ok(state.completedTasks.includes(firstTask))
  const finalRegion=state.region

  // 图鉴扩展、成长结算、备份和刷新恢复
  const saved=await family()
  assert.equal(saved.world.discovered.length,4)
  assert.ok(saved.world.milestones.includes('island-survey'))
  assert.ok(saved.world.badges.includes('群岛生态员'))
  assert.equal(saved.world.companions[0].xp,20)
  assert.ok(saved.world.companions[0].skills.includes('群岛巡访'))
  assert.ok(saved.world.album.some(entry=>entry.id==='island-survey'))
  await closeWorld()
  await page.click('#home-growth')
  await page.click('[data-tab="book"]')
  const compendium=await page.locator('#growth-body').innerText()
  assert.match(compendium,/已发现 4 \/ 6/)
  for(const name of ['副栉龙','剑龙','棘龙'])assert.match(compendium,new RegExp(name))
  await page.click('[data-tab="album"]')
  assert.match(await page.locator('#growth-body').innerText(),/群岛生态调查/)
  await page.click('[data-tab="save"]')
  const downloadPromise=page.waitForEvent('download')
  await page.click('#export-backup')
  const download=await downloadPromise
  const backup=JSON.parse(await readFile(await download.path(),'utf8'))
  assert.equal(backup.data.world.expedition.mainComplete,true)
  assert.equal(backup.data.world.expedition.completedTasks.length,1)
  await page.click('#close-growth')
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openWorld(finalRegion)
  assert.match(await page.locator('#world-progress').innerText(),/6 \/ 6 区 · 3 \/ 3 物种/)

  // 两个窄视口不横向越界
  for(const viewport of [{width:320,height:568},{width:844,height:390}]){
    await page.setViewportSize(viewport)
    await page.locator('#worldbook').waitFor({state:'visible'})
    const layout=await page.evaluate(()=>{
      const dialog=document.querySelector('#worldbook'),scroll=document.querySelector('.world-scroll')
      const r=dialog.getBoundingClientRect()
      return {w:innerWidth,left:r.left,right:r.right,dialogScroll:dialog.scrollWidth,dialogClient:dialog.clientWidth,scrollScroll:scroll.scrollWidth,scrollClient:scroll.clientWidth,doc:document.documentElement.scrollWidth}
    })
    assert.ok(layout.left>=-1&&layout.right<=layout.w+1,JSON.stringify({viewport,layout}))
    assert.ok(layout.dialogScroll<=layout.dialogClient+2,JSON.stringify({viewport,layout}))
    assert.ok(layout.scrollScroll<=layout.scrollClient+2,JSON.stringify({viewport,layout}))
    assert.ok(layout.doc<=layout.w+1,JSON.stringify({viewport,layout}))
  }
  await page.setViewportSize({width:1120,height:760})
  await closeWorld()

  // 离线重载仍可进入群岛，进度保留
  await page.evaluate(()=>navigator.serviceWorker?.ready)
  await context.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await openWorld(finalRegion)
  assert.equal(await page.locator('#world-map button').count(),6)
  assert.match(await page.locator('#world-progress').innerText(),/6 \/ 6 区 · 3 \/ 3 物种/)
  await closeWorld()
  await context.setOffline(false)

  assert.deepEqual(errors,[])
  console.log('v0.7 island expedition, weather routes, random task, growth, backup, layout and offline OK')
}finally{
  await browser.close()
}
