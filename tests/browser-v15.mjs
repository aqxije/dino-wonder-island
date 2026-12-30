import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const output = await mkdtemp(join(tmpdir(), 'dino-v15-'))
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
  await page.clock.install({ time: new Date('2026-12-30T12:00:00.000Z') })
  const shot = name => page.screenshot({ path: join(output, `${name}.png`) })
  const family = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  const routine = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-routine-v1')))
  const distance = async () =>
    Number(await page.locator('.action-meter progress').getAttribute('value'))

  const assertLayout = async (width, height, label) => {
    await page.setViewportSize({ width, height })
    await page.clock.runFor(90)
    const layout = await page.evaluate(() => {
      const dialog = document.querySelector('#actionpark')
      const scroll = document.querySelector('.action-scroll')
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
          return {
            id: button.id,
            text: button.textContent?.trim().slice(0, 24),
            width: box.width,
            height: box.height,
          }
        })
      const arena = document.querySelector('.action-arena')?.getBoundingClientRect()
      const controls = document.querySelector('.action-controls')?.getBoundingClientRect()
      const scrollRect = scroll.getBoundingClientRect()
      const closeRect = document.querySelector('#close-action').getBoundingClientRect()
      const overlaps = [...dialog.querySelectorAll('#action-modes button')]
        .map(button => button.getBoundingClientRect())
        .filter(box =>
          box.left < closeRect.right && box.right > closeRect.left &&
          box.top < closeRect.bottom && box.bottom > closeRect.top)
        .length
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
        scrollOverflow: scroll.scrollWidth - scroll.clientWidth,
        documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
        short,
        arenaVisible: !arena ||
          (arena.top >= scrollRect.top - 3 && arena.top < scrollRect.bottom - 40),
        controlsVisible: !controls ||
          (controls.bottom <= scrollRect.bottom + 3 && controls.top > scrollRect.top - 3),
        closeOverlaps: overlaps,
      }
    })
    assert.ok(
      layout.left >= -1 && layout.right <= width + 1 && layout.top >= -1 && layout.bottom <= height + 1,
      `${label} dialog outside ${width}x${height}: ${JSON.stringify(layout)}`,
    )
    assert.ok(
      layout.dialogOverflow <= 1 && layout.scrollOverflow <= 1 && layout.documentOverflow <= 1,
      `${label} horizontal overflow ${width}x${height}: ${JSON.stringify(layout)}`,
    )
    assert.deepEqual(layout.short, [], `${label} short controls ${width}x${height}`)
    assert.equal(layout.arenaVisible, true, `${label} arena was not revealed ${width}x${height}`)
    assert.equal(layout.controlsVisible, true, `${label} controls were not revealed ${width}x${height}`)
    assert.equal(layout.closeOverlaps, 0, `${label} close overlapped mode controls ${width}x${height}`)
  }

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  assert.equal(await page.locator('#home-action').isVisible(), true)
  assert.match(await page.locator('#home-action').innerText(), /恐龙运动场/)

  await page.click('#home-action')
  await page.waitForSelector('#actionpark[open]')
  assert.equal(await page.locator('#actionpark').getAttribute('data-view'), 'cards')
  assert.equal(await page.locator('#action-progress').innerText(), '0 / 9 关完成')
  assert.deepEqual(await page.locator('.action-card strong').allInnerTexts(), [
    '恐龙滑雪', '翼龙飞行', '恐龙蛋运输',
  ])
  assert.deepEqual(
    (await page.locator('.action-order li').allInnerTexts()).map(text => text.replace(/\s+/g, '')),
    ['1选人数', '2选运动', '3热身出发'],
  )
  assert.deepEqual(await page.locator('.action-guide span').allInnerTexts(), [
    '没有倒计时失败', '碰撞只会慢一下', '完成进度自动保存',
  ])
  assert.equal((await routine()).sessionActive, true)
  assert.equal(await page.locator('#action-modes [aria-pressed="true"]').innerText(), '单人探索')
  assert.equal(await page.locator('#action-rolebar').isVisible(), false)

  for (const [width, height] of [[1120, 760], [390, 844], [320, 568], [844, 390]]) {
    await assertLayout(width, height, 'cards')
    if (width === 1120) await shot('cards-desktop')
    if (width === 390) await shot('cards-phone')
  }
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.clock.runFor(60)

  // 亲子分工：切换后立即说明顺序，也允许先交换。
  await page.tap('[data-action-mode="duo"]')
  assert.equal(await page.locator('#action-modes [aria-pressed="true"]').innerText(), '亲子合作')
  assert.equal(await page.locator('#action-rolebar').isVisible(), true)
  assert.match(await page.locator('#action-rolecopy').innerText(), /第 1 步：孩子.*第 2 步：家长/)
  assert.match(await page.locator('#action-status').innerText(), /已经选择亲子合作/)
  await page.tap('#action-swap')
  assert.match(await page.locator('#action-rolecopy').innerText(), /第 1 步：家长.*第 2 步：孩子/)
  assert.match(await page.locator('#action-status').innerText(), /现在由家长负责方向/)
  await page.tap('#action-swap')
  assert.match(await page.locator('#action-rolecopy').innerText(), /第 1 步：孩子.*第 2 步：家长/)
  await assertLayout(390, 844, 'duo-cards')
  await shot('duo-cards-phone')
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.clock.runFor(60)

  await page.tap('[data-action-game="ski"]')
  await page.waitForSelector('#action-stage:not([hidden])')
  await page.clock.runFor(80)
  assert.equal(await page.locator('#action-cards').isVisible(), false)
  assert.equal(await page.locator('#action-active-title').innerText(), '恐龙滑雪')
  assert.equal(await page.locator('.action-round').count(), 3)
  assert.deepEqual(
    (await page.locator('.action-steps span').allInnerTexts()).map(text => text.replace(/\s+/g, '')),
    [
    '1先看前方图标',
    '2换到安全雪道绕开圆石',
    '3倒木来到你这一道时按空格、Enter或动作键；换道也能避开。',
    ],
  )
  assert.match(await page.locator('[data-action-press]').innerText(), /跃过/)
  assert.match(await page.locator('#action-rolecopy').innerText(), /第 1 步：孩子.*第 2 步：家长/)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  assert.ok(await page.locator('.action-scroll').evaluate(element => element.scrollTop) > 0)
  await shot('ski-desktop')

  for (const [width, height, name] of [
    [390, 844, 'ski-phone'],
    [320, 568, 'ski-small'],
    [844, 390, 'ski-landscape'],
  ]) {
    await assertLayout(width, height, 'ski-stage')
    await shot(name)
  }
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.clock.runFor(60)
  await page.locator('.action-arena').scrollIntoViewIfNeeded()

  // 键盘与触控共用同一套规则：上下换道、按动作、暂停冻结、后台自动暂停。
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '1')
  await page.keyboard.press('ArrowUp')
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '0')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '2')
  await page.keyboard.press('j')
  assert.equal(await page.locator('[data-action-press]').getAttribute('aria-pressed'), 'true')
  await Promise.all([
    page.dispatchEvent('[data-action-move="up"]', 'pointerdown', {
      pointerId: 51, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true,
    }),
    page.dispatchEvent('[data-action-press]', 'pointerdown', {
      pointerId: 52, pointerType: 'touch', isPrimary: false, button: 0, bubbles: true,
    }),
  ])
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '1')
  assert.equal(await page.locator('[data-action-press]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  await page.keyboard.press('ArrowUp')
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '0')
  await page.tap('[data-action-move="down"]')
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '1')

  // 切到单人再切回多人不会重开关卡，当前路程和分工提示直接续上。
  const beforeModeSwitch = await distance()
  const laneBeforeSwitch = await page.locator('.action-arena').getAttribute('data-lane')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.tap('[data-action-mode="solo"]')
  await page.clock.runFor(40)
  assert.equal(await page.locator('#action-rolebar').isVisible(), false)
  assert.match(await page.locator('#action-status').innerText(), /当前关卡不会重来/)
  assert.ok(await distance() >= beforeModeSwitch)
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), laneBeforeSwitch)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  const soloHint = await page.locator('[data-action-press]').innerText()
  assert.doesNotMatch(soloHint, /方向|动作：孩子|动作：家长|·/)
  assert.equal(await page.locator('small[data-action-role="direction"]:visible').count(), 0)
  await assertLayout(320, 568, 'solo-stage-after-switch')
  await page.tap('[data-action-mode="duo"]')
  await page.clock.runFor(40)
  assert.equal(await page.locator('#action-rolebar').isVisible(), true)
  assert.match(await page.locator('#action-rolecopy').innerText(), /第 1 步：孩子.*第 2 步：家长/)
  assert.ok(await distance() >= beforeModeSwitch)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  await assertLayout(320, 568, 'duo-stage-after-switch')
  await page.keyboard.press('Space')
  assert.equal(await page.locator('[data-action-press]').getAttribute('aria-pressed'), 'true')
  await page.tap('[data-action-mode="duo"]')
  await page.clock.runFor(40)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  await page.keyboard.press('Space')
  assert.equal(await page.locator('[data-action-press]').getAttribute('aria-pressed'), 'true')
  await page.setViewportSize({ width: 1120, height: 760 })
  await page.clock.runFor(40)
  await page.locator('.action-arena').scrollIntoViewIfNeeded()

  await page.tap('#action-pause')
  assert.equal(await page.locator('.action-pause-veil').isVisible(), true)
  assert.equal(await page.locator('#action-pause').innerText(), '继续')
  assert.equal(await page.locator('#action-pause').getAttribute('aria-pressed'), 'true')
  await page.tap('[data-action-mode="solo"]')
  assert.equal(await page.locator('#action-rolebar').isVisible(), false)
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-action-mode')), 'solo')
  await page.tap('[data-action-mode="duo"]')
  assert.equal(await page.locator('#action-rolebar').isVisible(), true)
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-action-mode')), 'duo')
  const pausedAt = await distance()
  const pausedRoutine = await routine()
  await page.clock.runFor(2000)
  assert.equal(await distance(), pausedAt)
  assert.equal((await routine()).sessionSeconds, pausedRoutine.sessionSeconds)
  assert.equal((await routine()).todaySeconds, pausedRoutine.todaySeconds)
  await page.tap('#action-pause')
  await page.clock.runFor(40)
  assert.equal(await page.locator('.action-pause-veil').isVisible(), false)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  await page.keyboard.press('Space')
  assert.equal(await page.locator('[data-action-press]').getAttribute('aria-pressed'), 'true')
  await page.clock.runFor(1500)
  assert.ok(await distance() > pausedAt)
  assert.ok((await routine()).sessionSeconds > pausedRoutine.sessionSeconds)

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await page.locator('.action-pause-veil').isVisible(), true)
  assert.match(await page.locator('#action-status').innerText(), /自动暂停/)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await page.locator('#action-pause').innerText(), '继续')
  await page.tap('#action-pause')
  await page.clock.runFor(40)

  // 交换分工即时生效，重新开始会清空本关但不修改已完成记录。
  await page.tap('#action-swap')
  await page.clock.runFor(40)
  assert.match(await page.locator('#action-rolecopy').innerText(), /第 1 步：家长.*第 2 步：孩子/)
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('action-arena')), true)
  await page.keyboard.press('Space')
  assert.equal(await page.locator('[data-action-press]').getAttribute('aria-pressed'), 'true')
  await page.tap('#action-restart')
  assert.equal(await distance(), 0)
  assert.equal(await page.locator('.action-arena').getAttribute('data-lane'), '1')
  assert.equal(await page.locator('#action-status').innerText().then(text => text.startsWith('准备出发')), true)

  // 不躲障碍也能完成：碰撞只减速，不丢进度。
  await page.clock.runFor(15000)
  await page.waitForSelector('[data-action-complete]')
  assert.equal(await page.locator('#action-progress').innerText(), '1 / 9 关完成')
  assert.match(await page.locator('#action-status').innerText(), /本关完成|三关全部完成/)
  assert.ok(Number((await family()).world.action.records.ski.completedRounds.filter(Boolean).length) === 1)
  assert.equal(await page.locator('[data-action-replay]').isVisible(), true)
  const bumpCount = Number((await page.locator('.action-counters').innerText()).match(/缓速\s+(\d+)/)?.[1])
  assert.ok(bumpCount > 0, `expected at least one gentle slowdown, got ${bumpCount}`)
  await shot('ski-complete')

  await page.tap('[data-action-next]')
  await page.clock.runFor(16000)
  await page.waitForSelector('[data-action-complete]')
  assert.equal(await page.locator('#action-progress').innerText(), '2 / 9 关完成')
  await page.tap('[data-action-next]')
  await page.clock.runFor(18000)
  await page.waitForSelector('[data-action-complete]')
  assert.equal(await page.locator('#action-progress').innerText(), '3 / 9 关完成')
  assert.match(await page.locator('#action-status').innerText(), /三关全部完成/)
  await page.tap('[data-action-other]')
  assert.equal(await page.locator('#actionpark').getAttribute('data-view'), 'cards')
  assert.equal(await page.locator('[data-action-game="ski"] .action-card-dots i.done').count(), 3)

  // 另外两款也各完成三关；每一款首次进入都能显示独立场景和动作词。
  for (const [gameId, title, actionLabel, firstTime, laterTime] of [
    ['flight', '翼龙飞行', '拍翅', 15000, 18000],
    ['egg', '恐龙蛋运输', '稳住', 15000, 18000],
  ]) {
    await page.tap(`[data-action-game="${gameId}"]`)
    await page.waitForSelector('#action-stage:not([hidden])')
    await page.clock.runFor(80)
    assert.equal(await page.locator('#action-active-title').innerText(), title)
    assert.match(await page.locator('[data-action-press]').innerText(), new RegExp(actionLabel))
    assert.equal(await page.locator('.action-arena').getAttribute('data-game'), gameId)
    if (gameId === 'flight') assert.equal(await page.locator('.action-pterosaur').isVisible(), true)
    await shot(`${gameId}-desktop`)
    await page.clock.runFor(firstTime)
    await page.waitForSelector('[data-action-complete]')
    await page.tap('[data-action-next]')
    await page.clock.runFor(firstTime)
    await page.waitForSelector('[data-action-complete]')
    await page.tap('[data-action-next]')
    await page.clock.runFor(laterTime)
    await page.waitForSelector('[data-action-complete]')
    await page.tap('[data-action-other]')
  }

  assert.equal(await page.locator('#action-progress').innerText(), '9 / 9 关完成')
  for (const gameId of ['ski', 'flight', 'egg']) {
    assert.equal(await page.locator(`[data-action-game="${gameId}"] .action-card-dots i.done`).count(), 3)
  }
  const completed = await family()
  for (const gameId of ['ski', 'flight', 'egg']) {
    assert.deepEqual(completed.world.action.records[gameId].completedRounds, [true, true, true])
  }
  assert.deepEqual(completed.world.milestones, [])
  assert.equal(completed.world.companions[0].xp, 0)
  await shot('all-complete')

  // 刷新后仍从家庭存档恢复全部 9 关。
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await page.tap('#home-action')
  await page.waitForSelector('#actionpark[open]')
  assert.equal(await page.locator('#action-progress').innerText(), '9 / 9 关完成')
  for (const gameId of ['ski', 'flight', 'egg']) {
    assert.equal(await page.locator(`[data-action-game="${gameId}"] .action-card-dots i.done`).count(), 3)
  }

  // 两个标签页都持有旧快照时，后完成的一页要先合并磁盘进度再写入。
  const parallelContext = await browser.newContext({
    viewport: { width: 1120, height: 760 },
    hasTouch: true,
  })
  const pageA = await parallelContext.newPage()
  const pageB = await parallelContext.newPage()
  for (const tab of [pageA, pageB]) {
    tab.setDefaultTimeout(12000)
    tab.on('pageerror', error => errors.push(error.message))
    tab.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await tab.clock.install({ time: new Date('2026-12-30T13:00:00.000Z') })
    await tab.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
    await tab.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
    await tab.tap('#home-action')
    await tab.waitForSelector('#actionpark[open]')
  }
  assert.equal(await pageA.locator('#action-progress').innerText(), '0 / 9 关完成')
  assert.equal(await pageB.locator('#action-progress').innerText(), '0 / 9 关完成')
  await pageA.tap('[data-action-game="ski"]')
  await pageA.clock.runFor(15000)
  await pageA.waitForSelector('[data-action-complete]')
  assert.equal(await pageA.locator('#action-progress').innerText(), '1 / 9 关完成')
  assert.equal(await pageB.locator('#action-progress').innerText(), '0 / 9 关完成')
  await pageB.tap('[data-action-game="flight"]')
  await pageB.clock.runFor(15000)
  await pageB.waitForSelector('[data-action-complete]')
  assert.equal(await pageB.locator('#action-progress').innerText(), '2 / 9 关完成')
  const merged = await pageA.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')).world.action)
  assert.equal(merged.records.ski.completedRounds[0], true)
  assert.equal(merged.records.flight.completedRounds[0], true)
  await parallelContext.close()

  // 旧游戏厅标签页保存时，也必须保留另一页已经完成的动作进度。
  const mixedContext = await browser.newContext({
    viewport: { width: 1120, height: 760 },
    hasTouch: true,
  })
  const hallPage = await mixedContext.newPage()
  const actionPage = await mixedContext.newPage()
  for (const tab of [hallPage, actionPage]) {
    tab.setDefaultTimeout(12000)
    tab.on('pageerror', error => errors.push(error.message))
    tab.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    if (tab === actionPage) {
      await tab.clock.install({ time: new Date('2026-12-30T14:00:00.000Z') })
    }
    await tab.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
    await tab.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  }
  await hallPage.tap('#home-gamehall')
  await hallPage.waitForSelector('#gamehall[open]')
  await hallPage.tap('[data-gamehall-game="detective"]')
  await hallPage.click('[data-detective-clue]')
  await actionPage.tap('#home-action')
  await actionPage.waitForSelector('#actionpark[open]')
  await actionPage.tap('[data-action-game="ski"]')
  await actionPage.clock.runFor(15000)
  await actionPage.waitForSelector('[data-action-complete]')
  await hallPage.tap('[data-detective-suspect="triceratops"]')
  await hallPage.waitForFunction(() =>
    document.querySelector('#gamehall-progress')?.textContent?.startsWith('1 / 24'))
  const mixedFamily = await hallPage.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  assert.equal(mixedFamily.world.action.records.ski.completedRounds[0], true)
  assert.equal(mixedFamily.world.gamehall.records.detective.completedRounds[0], true)
  await mixedContext.close()

  // 冒险存档写入前同样保留另一页刚完成、但此前不在本页内存中的动作进度。
  const adventureContext = await browser.newContext({
    viewport: { width: 1120, height: 760 },
    hasTouch: true,
  })
  const adventurePage = await adventureContext.newPage()
  const actionSaver = await adventureContext.newPage()
  for (const tab of [adventurePage, actionSaver]) {
    tab.setDefaultTimeout(12000)
    tab.on('pageerror', error => errors.push(error.message))
    tab.on('console', message => {
      if (message.type() === 'error') errors.push(message.text())
    })
    if (tab === actionSaver) {
      await tab.clock.install({ time: new Date('2026-12-30T15:00:00.000Z') })
    }
    await tab.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
    await tab.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  }
  await adventurePage.click('#new-game')
  await adventurePage.waitForSelector('#story[open]')
  await adventurePage.click('#story-action')
  const firstAdventureRevision = await adventurePage.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')).adventure.revision)
  await actionSaver.tap('#home-action')
  await actionSaver.waitForSelector('#actionpark[open]')
  await actionSaver.tap('[data-action-game="egg"]')
  await actionSaver.clock.runFor(15000)
  await actionSaver.waitForSelector('[data-action-complete]')
  await adventurePage.evaluate(() => {
    document.querySelector('#pause').click()
  })
  await adventurePage.waitForSelector('#menu[open]')
  const adventureSaved = await adventurePage.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  assert.equal(adventureSaved.world.action.records.egg.completedRounds[0], true)
  assert.notEqual(adventureSaved.adventure.revision, firstAdventureRevision)
  await adventureContext.close()

  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
