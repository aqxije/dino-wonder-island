import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const output = await mkdtemp(join(tmpdir(), 'dino-v13-'))
console.log('Screenshots:', output)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--disable-background-networking'],
})

try {
  const context = await browser.newContext({
    viewport: { width: 1120, height: 760 },
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors = []
  page.setDefaultTimeout(12000)
  page.on('dialog', popup => popup.accept())
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const shot = name => page.screenshot({ path: join(output, `${name}.png`) })
  const family = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  const progressText = () => page.innerText('#gamehall-progress')
  const assertLayout = async (width, height, label) => {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(140)
    const layout = await page.evaluate(() => {
      const dialog = document.querySelector('#gamehall')
      const scroll = document.querySelector('.gamehall-scroll')
      const rect = dialog.getBoundingClientRect()
      const short = [...dialog.querySelectorAll('button')]
        .filter(button => {
          const style = getComputedStyle(button)
          const box = button.getBoundingClientRect()
          return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 &&
            (box.width < 44 || box.height < 44)
        })
        .map(button => {
          const box = button.getBoundingClientRect()
          return { id: button.id, text: button.textContent?.trim().slice(0, 24), width: box.width, height: box.height }
        })
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
        scrollOverflow: scroll.scrollWidth - scroll.clientWidth,
        documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
        short,
      }
    })
    assert.ok(layout.left >= -1 && layout.right <= width + 1 && layout.top >= -1 && layout.bottom <= height + 1,
      `${label} dialog outside ${width}x${height}: ${JSON.stringify(layout)}`)
    assert.ok(layout.dialogOverflow <= 1 && layout.scrollOverflow <= 1 && layout.documentOverflow <= 1,
      `${label} horizontal overflow ${width}x${height}: ${JSON.stringify(layout)}`)
    assert.deepEqual(layout.short, [], `${label} short controls ${width}x${height}`)
  }

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await page.click('#home-gamehall')
  await page.waitForSelector('#gamehall[open]')
  assert.equal(await progressText(), '0 / 24 关完成')
  assert.equal(await page.locator('#gamehall-turn').getAttribute('role'), 'status')
  assert.equal(await page.locator('#gamehall-turn').getAttribute('aria-live'), 'polite')
  assert.equal(await page.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-routine-v1')).sessionActive), true)
  assert.deepEqual(await page.locator('.gamehall-card strong').allInnerTexts(), [
    '恐龙侦探社', '远古记忆牌', '迁徙迷宫', '轮流猜猜看',
  ])
  assert.equal(await page.locator('#gamehall-modes [aria-pressed="true"]').innerText(), '单人探索')

  for (const [width, height] of [[1120, 760], [390, 844], [320, 568], [844, 390]]) {
    await assertLayout(width, height, 'overview')
    if (width === 1120) await shot('gamehall-desktop')
    if (width === 390) await shot('gamehall-phone')
    if (width === 844) await shot('gamehall-landscape')
  }
  await page.setViewportSize({ width: 1120, height: 760 })

  // 恐龙侦探社先验证原三关，再逐关核对巡游线索。
  await page.click('[data-gamehall-game="detective"]')
  await page.waitForSelector('#gamehall-stage:not([hidden])')
  assert.equal(await page.locator('.gamehall-clue:not(.locked)').count(), 1)
  await page.click('[data-detective-clue]')
  assert.equal(await page.locator('.gamehall-clue:not(.locked)').count(), 2)
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-detective-suspect')),true)
  for (const [width, height] of [[1120, 760], [390, 844], [320, 568], [844, 390]]) {
    await assertLayout(width, height, 'detective')
    if (width === 320) await shot('detective-phone')
  }
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.click('[data-detective-suspect="stegosaurus"]')
  assert.match(await page.innerText('.gamehall-message'), /不相符|已经排除/)
  assert.equal(await page.locator('[data-detective-suspect="stegosaurus"]').isDisabled(), true)
  assert.equal(await page.evaluate(()=>{
    const active=document.activeElement
    return Boolean(active&&(active.hasAttribute('data-detective-suspect')||active.hasAttribute('data-detective-clue'))&&!active.disabled)
  }),true)
  await page.click('[data-detective-suspect="triceratops"]')
  assert.equal(await progressText(), '1 / 24 关完成')
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-gamehall-next')),true)
  await page.click('[data-gamehall-next]')
  await page.click('[data-detective-clue]')
  await page.click('[data-detective-suspect="stegosaurus"]')
  await page.click('[data-gamehall-next]')
  await page.click('[data-detective-clue]')
  await page.click('[data-detective-suspect="spinosaurus"]')
  assert.equal(await progressText(), '3 / 24 关完成')
  assert.doesNotMatch(await page.innerText('#gamehall-status'), /全部完成/)
  for (const [index, id] of ['pip','mist','pip'].entries()) {
    await page.click('[data-gamehall-next]')
    await page.tap(`[data-detective-suspect="${id}"]`)
    assert.match(await page.innerText('.gamehall-message'), /再看一条/)
    assert.equal(await page.isEnabled(`[data-detective-suspect="${id}"]`),true)
    assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-detective-clue')),true)
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('.gamehall-clue:not(.locked)').count(),2)
    if(index===2){
      await assertLayout(390,844,'parade')
      await shot('parade')
      await page.setViewportSize({width:1120,height:760})
    }
    await page.click(`[data-detective-suspect="${id}"]`)
  }
  assert.match(await page.innerText('#gamehall-status'), /六关全部完成/)
  assert.equal(await page.innerText('#gamehall-turn'), '单人探索')
  await page.click('[data-gamehall-mode="duo"]')
  assert.equal(await page.locator('.gamehall-complete').isVisible(), true)
  assert.equal(await progressText(), '6 / 24 关完成')
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')

  // 远古记忆牌：先故意配错，确认翻回流程，再收齐三关。
  await page.click('#gamehall-back')
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-gamehall-game')),true)
  await page.click('[data-gamehall-game="memory"]')
  await page.waitForSelector('[data-memory-card="egg-a"]')
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')
  for (const [width, height] of [[1120, 760], [390, 844], [320, 568], [844, 390]]) {
    await assertLayout(width, height, 'memory')
    if (width === 390) await shot('memory-phone')
  }
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.click('[data-memory-card="egg-a"]')
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-memory-card')),true)
  await page.click('[data-memory-card="track-a"]')
  assert.equal(await page.locator('[data-memory-clear]').isVisible(), true)
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-memory-clear')),true)
  assert.match(await page.innerText('.gamehall-message'), /不是一对/)
  await page.click('[data-memory-clear]')
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：家长')
  for (const [index, pair] of ['egg', 'track', 'leaf'].entries()) {
    await page.click(`[data-memory-card="${pair}-a"]`)
    await page.click(`[data-memory-card="${pair}-b"]`)
    if (index === 0) assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')
  }
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-gamehall-next')),true)
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.locator('.gamehall-scroll').evaluate(element => { element.scrollTop = element.scrollHeight })
  await page.click('[data-gamehall-next]')
  await page.waitForTimeout(550)
  assert.ok(await page.locator('.gamehall-scroll').evaluate(element => element.scrollTop) < 120)
  await page.setViewportSize({ width: 1120, height: 760 })
  const round2Order = await page.locator('[data-memory-card]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-memory-card')))
  for (const pair of ['egg', 'track', 'leaf', 'stone']) {
    await page.click(`[data-memory-card="${pair}-a"]`)
    await page.click(`[data-memory-card="${pair}-b"]`)
  }
  await page.click('[data-gamehall-replay]')
  const replayedOrder = await page.locator('[data-memory-card]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-memory-card')))
  assert.notDeepEqual(replayedOrder, round2Order)
  for (const pair of ['egg', 'track', 'leaf', 'stone']) {
    await page.click(`[data-memory-card="${pair}-a"]`)
    await page.click(`[data-memory-card="${pair}-b"]`)
  }
  await page.click('[data-gamehall-next]')
  for (const pair of ['egg', 'track', 'leaf', 'stone', 'sun']) {
    await page.click(`[data-memory-card="${pair}-a"]`)
    await page.click(`[data-memory-card="${pair}-b"]`)
  }
  assert.equal(await progressText(), '9 / 24 关完成')
  for (const [i, order] of [['leaf','egg','track'],['stone','track','egg','leaf'],['sun','leaf','stone','track','egg']].entries()){
    await page.click('[data-gamehall-next]')
    if(i===0){
      await page.tap('[data-memory-card="egg-a"]')
      await page.tap('[data-memory-card="egg-b"]')
      assert.match(await page.innerText('.gamehall-message'),/先找月桂叶/)
      await page.tap('[data-memory-clear]')
    }
    if(i===2){
      await assertLayout(320,568,'memory queue')
      await assertLayout(390,844,'memory queue')
      await shot('queue')
    }
    for(const pair of order){
      assert.equal(await page.locator('.memory-queue .wanted').count(),1)
      await page.tap(`[data-memory-card="${pair}-a"]`)
      await page.tap(`[data-memory-card="${pair}-b"]`)
    }
  }
  assert.equal(await progressText(), '12 / 24 关完成')
  await page.setViewportSize({width:1120,height:760})

  // 迁徙迷宫：验证深水、退一步和三条可解路线。
  await page.click('#gamehall-back')
  await page.click('[data-gamehall-game="maze"]')
  await page.waitForSelector('.gamehall-maze-grid')
  for (const [width, height] of [[1120, 760], [390, 844], [320, 568], [844, 390], [720, 360], [568, 320]]) {
    await assertLayout(width, height, 'maze')
    if (width === 844) await shot('maze-landscape')
  }
  await page.setViewportSize({ width: 1120, height: 760 })
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')
  await page.click('[data-maze-move="right"]')
  assert.match(await page.innerText('.gamehall-message'), /深水/)
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')
  await page.click('[data-maze-hint]')
  assert.match(await page.innerText('.gamehall-hint'), /起点右边/)
  await page.click('[data-maze-move="down"]')
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：家长')
  for (const direction of ['right', 'right', 'right', 'down', 'down']) {
    await page.click(`[data-maze-move="${direction}"]`)
  }
  await page.click('[data-gamehall-next]')
  assert.equal(await page.innerText('#gamehall-turn'), '现在轮到：孩子')
  for (const direction of ['down', 'down', 'right', 'right', 'down', 'down', 'right', 'right']) {
    await page.click(`[data-maze-move="${direction}"]`)
  }
  await page.click('[data-gamehall-next]')
  await page.click('[data-maze-move="down"]')
  await page.click('[data-maze-undo]')
  assert.match(await page.innerText('.gamehall-maze-count'), /已收月叶 0 \/ 3/)
  for (const direction of ['down', 'right', 'right', 'down', 'down', 'right', 'right', 'left', 'left', 'left', 'left', 'down']) {
    await page.click(`[data-maze-move="${direction}"]`)
  }
  assert.equal(await progressText(), '15 / 24 关完成')
  const arrow = {u:'up',d:'down',l:'left',r:'right'}
  for(const [i, path] of ['dduurrrrddlddr','rldddduurrruurlddddr','durrrrdlddrdulllld'].entries()){
    await page.click('[data-gamehall-next]')
    if(i===0){
      await page.tap('[data-maze-cell="0,1"]')
      await page.tap('[data-maze-cell="0,2"]')
      assert.match(await page.innerText('.gamehall-message'), /还差 1 片/)
      await page.click('[data-maze-undo]')
    }
    if(i===2){
      for(const [w,h] of [[320,568],[390,844],[720,360],[844,390]]) await assertLayout(w,h,'gates')
      const board=await page.locator('.gamehall-maze-grid').boundingBox()
      const scroll=await page.locator('.gamehall-scroll').boundingBox()
      assert.ok(board.y>=scroll.y && board.y+board.height<=scroll.y+scroll.height)
      await shot('gates')
      await page.setViewportSize({width:1120,height:760})
    }
    for(const d of path) await page.click(`[data-maze-move="${arrow[d]}"]`)
    assert.equal(await progressText(), `${16+i} / 24 关完成`)
  }

  // 轮流猜猜看：双人出题、交接、猜题，并由两位玩家交替出题。
  await page.click('#gamehall-back')
  await page.click('[data-gamehall-game="guess"]')
  await page.click('[data-gamehall-mode="duo"]')
  assert.equal(await page.innerText('#gamehall-turn'), '出题人：孩子')
  await page.click('[data-guess-secret="triceratops"]')
  assert.match(await page.innerText('.gamehall-secret-card'), /孩子的秘密恐龙：三角龙/)
  for (const [width, height] of [[1120, 760], [390, 844], [320, 568], [844, 390]]) {
    await assertLayout(width, height, 'guess-handoff')
    if (width === 390) await shot('guess-handoff-phone')
  }
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.click('[data-guess-handoff]')
  assert.equal(await page.innerText('#gamehall-turn'), '猜题人：家长')
  assert.match(await page.innerText('.gamehall-guess-clues'), /三只角和大头盾/)
  assert.equal(await page.evaluate(()=>document.activeElement?.hasAttribute('data-guess-answer')),true)
  await page.click('[data-guess-answer="stegosaurus"]')
  assert.match(await page.innerText('.gamehall-message'), /还不是它/)
  await page.click('[data-guess-answer="triceratops"]')
  assert.equal(await page.innerText('#gamehall-turn'), '猜题人：家长')
  await page.click('#gamehall-back')
  await page.click('[data-gamehall-game="guess"]')
  assert.equal(await page.innerText('#gamehall-turn'), '出题人：家长')
  await page.click('[data-guess-secret="parasaurolophus"]')
  await page.click('[data-guess-handoff]')
  assert.equal(await page.innerText('#gamehall-turn'), '猜题人：孩子')
  await page.click('[data-guess-answer="parasaurolophus"]')
  await page.click('[data-gamehall-next]')
  assert.equal(await page.innerText('#gamehall-turn'), '出题人：孩子')
  await page.click('[data-guess-secret="spinosaurus"]')
  await page.click('[data-guess-handoff]')
  await page.click('[data-guess-answer="spinosaurus"]')
  assert.equal(await progressText(), '21 / 24 关完成')
  for(const [n,id] of ['ray','bud','mist'].entries()){
    await page.click('[data-gamehall-next]')
    assert.equal(await page.innerText('#gamehall-turn'), n===1?'出题人：孩子':'出题人：家长')
    await page.tap(`[data-guess-secret="${id}"]`)
    await page.tap('[data-guess-handoff]')
    assert.equal(await page.locator('.gamehall-secret-card').count(),0)
    if(n===2){
      await assertLayout(320,568,'guess')
      await assertLayout(390,844,'guess')
      assert.equal(await page.locator('.gamehall-guess-clues b').count(),2)
      await shot('parade-guess')
    }
    await page.tap(`[data-guess-answer="${id}"]`)
  }
  await page.setViewportSize({width:1120,height:760})
  assert.equal(await progressText(), '24 / 24 关完成')
  assert.match(await page.innerText('#gamehall-status'), /六关全部完成/)
  await shot('gamehall-complete')

  const completed = await family()
  for (const id of ['detective', 'memory', 'maze', 'guess']) {
    assert.deepEqual(completed.world.gamehall.records[id].completedRounds, Array(6).fill(true))
  }
  await page.click('#close-gamehall')
  assert.equal(await page.locator('#gamehall').evaluate(dialog => dialog.open), false)

  // 刷新后进度仍在，备份结构随家庭存档保存。
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await page.click('#home-gamehall')
  await page.waitForSelector('#gamehall[open]')
  assert.equal(await progressText(), '24 / 24 关完成')
  assert.equal(await page.locator('.gamehall-card-dots i.done').count(), 24)
  assert.equal((await family()).world.gamehall.records.maze.completedRounds.every(Boolean), true)

  // 已缓存的游戏厅可以离线进入，旧备份继续第 4 关。
  await page.evaluate(()=>navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.locator('#loading').waitFor({state:'hidden',timeout:20000})
  await page.click('#home-gamehall')
  assert.equal(await progressText(), '24 / 24 关完成')
  await page.click('[data-gamehall-game="guess"]')
  for(const [i,id] of ['tide','plum','peak'].entries()){
    await page.click(`[data-gamehall-round="${i+3}"]`)
    await page.click(`[data-guess-answer="${id}"]`)
    assert.ok(await page.isVisible('.gamehall-complete'))
  }
  await page.click('#close-gamehall')
  await context.setOffline(false)
  const legacy=structuredClone(completed)
  legacy.world.gamehall.version=1
  for(const record of Object.values(legacy.world.gamehall.records)) record.completedRounds=record.completedRounds.slice(0,3)
  await page.click('#home-growth')
  await page.click('[data-tab="save"]')
  await page.locator('#backup-file').setInputFiles({
    name:'family.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({format:'dino-wonder-island-backup',version:2,exportedAt:new Date().toISOString(),data:legacy})),
  })
  await page.click('#confirm-import')
  await page.click('#close-growth')
  await page.click('#home-gamehall')
  assert.equal(await progressText(), '12 / 24 关完成')
  await page.click('[data-gamehall-game="detective"]')
  assert.equal(await page.getAttribute('.gamehall-round.active','data-gamehall-round'),'3')
  await page.click('[data-detective-clue]')
  await page.click('[data-detective-suspect="pip"]')
  assert.equal(await progressText(), '13 / 24 关完成')

  // 家庭节奏仍能阻止新游戏厅场次；专注模式开启时入口保持可用。
  const guardContext = await browser.newContext({ viewport: { width: 1120, height: 760 }, hasTouch: true })
  const guardPage = await guardContext.newPage()
  guardPage.on('dialog', popup => popup.accept())
  const guardFamily = JSON.parse(JSON.stringify(completed))
  guardFamily.routine = { sessionMinutes: 0, dailyMinutes: 30, breakMinutes: 0, allowNextSession: true }
  await guardPage.addInitScript(family => {
    if (!localStorage.getItem('dino-wonder-island-family-v2')) {
      localStorage.setItem('dino-wonder-island-family-v2', JSON.stringify(family))
    }
    if (!localStorage.getItem('dino-wonder-island-routine-v1')) {
      const now = Date.now(), date = new Date(now)
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      localStorage.setItem('dino-wonder-island-routine-v1', JSON.stringify({
        version: 1, day, todaySeconds: 1800, sessionSeconds: 0, sessionsToday: 1,
        sessionActive: false, sessionWarnLimit: 0, dailyWarnLimit: 0, breakUntil: 0, updatedAt: now,
      }))
    }
    if (!localStorage.getItem('dino-settings')) {
      localStorage.setItem('dino-settings', JSON.stringify({ quality: '1', sound: true, focus: true }))
    }
  }, guardFamily)
  await guardPage.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await guardPage.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await guardPage.click('#home-gamehall')
  await guardPage.waitForSelector('#routine-notice.show, #routine-notice:popover-open')
  assert.equal(await guardPage.locator('#gamehall').evaluate(dialog => dialog.open), false)
  assert.match(await guardPage.innerText('#routine-notice-title'), /今天的建议时长到了/)
  await guardPage.click('#routine-notice-close')
  await guardPage.evaluate(() => {
    const usage = JSON.parse(localStorage.getItem('dino-wonder-island-routine-v1'))
    usage.todaySeconds = 0
    usage.dailyWarnLimit = 0
    localStorage.setItem('dino-wonder-island-routine-v1', JSON.stringify(usage))
  })
  await guardPage.reload({ waitUntil: 'domcontentloaded' })
  await guardPage.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await guardPage.click('#home-gamehall')
  await guardPage.waitForSelector('#gamehall[open]')
  await guardContext.close()

  assert.deepEqual(errors, [])
  console.log('v0.14 gamehall 24 rounds, old backup, offline, four mini-games, persistence, touch and layouts OK')
} finally {
  await browser.close()
}
