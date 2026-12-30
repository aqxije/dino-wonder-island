import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const output = await mkdtemp(join(tmpdir(), 'dino-v10-'))
console.log('Screenshots:', output)

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--disable-background-networking'],
})

const FOSSIL_ORDERS = [
  ['skull', 'spine', 'hips', 'tail'],
  ['skull', 'neck', 'spine', 'hips', 'tail'],
  ['skull', 'jaw', 'neck', 'spine', 'hips', 'tail'],
]

const RESCUE_SOLUTIONS = [
  ['inspect', 'comfort', 'dodo-branch', 'guide-branch'],
  ['listen', 'leaves', 'calm', 'bridge', 'guide-bridge'],
  ['tracks', 'call', 'lamp', 'guide-family'],
]

const ECOLOGY_SOLUTIONS = [
  {
    homes: { stegosaurus: 'warm', spinosaurus: 'shallow', parasaurolophus: 'grove' },
    foods: { stegosaurus: 'leaves', spinosaurus: 'fish', parasaurolophus: 'fern' },
  },
  {
    homes: { parasaurolophus: 'highland', stegosaurus: 'warm', ankylosaurus: 'grove' },
    foods: { parasaurolophus: 'berries', stegosaurus: 'leaves', ankylosaurus: 'fern' },
  },
  {
    homes: { spinosaurus: 'lagoon', ankylosaurus: 'grove', parasaurolophus: 'shore' },
    foods: { spinosaurus: 'fish', ankylosaurus: 'leaves', parasaurolophus: 'fern' },
  },
]

try {
  const context = await browser.newContext({
    viewport: { width: 1120, height: 760 },
    acceptDownloads: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  const errors = []
  page.setDefaultTimeout(12000)
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })

  const family = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('dino-wonder-island-family-v2')))
  const shot = name => page.screenshot({ path: join(output, `${name}.png`) })
  const selectTrial = async id => {
    await page.locator(`[data-trial="${id}"]`).click()
    await page.waitForFunction(trialId => {
      const card = document.querySelector(`[data-trial="${trialId}"]`)
      return card?.classList.contains('active') &&
        !document.querySelector('#trials-stage')?.hasAttribute('hidden')
    }, id)
  }
  const selectRound = async index => {
    await page.locator(`[data-trial-round="${index}"]`).click()
    await page.waitForFunction(round => {
      const button = document.querySelector(`[data-trial-round="${round}"]`)
      return button?.classList.contains('active')
    }, index)
  }
  const assertRoundSaved = async (trial, round) => {
    const saved = await family()
    assert.equal(saved.world.trials.records[trial].completedRounds[round], true)
  }
  const nextRound = async () => {
    await page.locator('[data-trial-next]').click()
    await page.waitForSelector('.trial-complete', { state: 'detached' })
  }
  const finishTrialIfDone = async () => {
    if (await page.locator('[data-trial-other]').isVisible()) {
      await page.locator('[data-trial-other]').click()
    }
  }

  async function solveFossil(roundIndex, withHint = true) {
    await selectTrial('fossil')
    await selectRound(roundIndex)
    if (roundIndex === 0 && withHint) {
      await page.locator('[data-trial-hint]').click()
      assert.match(await page.locator('.trial-message').innerText(), /箭头|头骨|顺序|两端/)
      await page.locator('[data-trial-reset]').click()
      assert.match(await page.locator('.trial-message').innerText(), /重新散开|翻过|重新/)
    }
    const turnIds = await page.locator('.trial-piece-card').evaluateAll(cards =>
      cards.filter(card => card.getAttribute('data-turn') === '1')
        .map(card => card.getAttribute('data-piece-id')))
    for (const id of turnIds) {
      await page.locator(`[data-fossil-rotate="${id}"]`).click()
    }
    const target = FOSSIL_ORDERS[roundIndex]
    for (let index = 0; index < target.length; index++) {
      const order = await page.locator('.trial-piece-card').evaluateAll(cards =>
        cards.map(card => card.getAttribute('data-piece-id')))
      if (order[index] === target[index]) continue
      const first = order[index]
      const second = target[index]
      await page.locator(`[data-fossil-piece="${first}"]`).click()
      await page.locator(`[data-fossil-piece="${second}"]`).click()
    }
    await page.waitForSelector('.trial-complete')
    assert.match(await page.locator('.trial-message').innerText(), /骨架|连起来/)
    await assertRoundSaved('fossil', roundIndex)
    if (roundIndex < 2) await nextRound()
  }

  async function solveRescue(roundIndex) {
    await selectTrial('rescue')
    await selectRound(roundIndex)
    if (roundIndex === 0) {
      await page.locator('[data-trial-hint]').click()
      assert.match(await page.locator('.trial-message').innerText(), /脚印|安静|豆豆|米粒/)
      await page.locator('[data-rescue-action="guide-branch"]').click()
      assert.match(await page.locator('.trial-message').innerText(), /先安抚|先找到/)
      assert.match(await page.locator('.trial-message').getAttribute('class'), /error/)
      await page.locator('[data-rescue-action="inspect"]').click()
      await page.locator('[data-rescue-action="comfort"]').click()
      await page.locator('[data-rescue-action="dodo-branch"]').click()
      await page.locator('[data-trial-undo]').click()
      assert.doesNotMatch(await page.locator('.trial-steps').innerText(), /豆豆移木/)
      assert.match(await page.locator('.trial-energy').innerText(), /3 \/ 4/)
      await page.locator('[data-rescue-action="dodo-branch"]').click()
    }
    for (const actionId of RESCUE_SOLUTIONS[roundIndex]) {
      const selector = `[data-rescue-action="${actionId}"]`
      const button = page.locator(selector)
      if (await button.isEnabled()) await button.click()
    }
    await page.waitForSelector('.trial-complete')
    await assertRoundSaved('rescue', roundIndex)
    if (roundIndex < 2) await nextRound()
  }

  async function solveEcology(roundIndex) {
    await selectTrial('ecology')
    await selectRound(roundIndex)
    if (roundIndex === 0) {
      await page.locator('[data-trial-check]').click()
      assert.match(await page.locator('.trial-message').innerText(), /还没有选好住处/)
      assert.match(await page.locator('.trial-message').getAttribute('class'), /error/)
      await page.locator('[data-trial-hint]').click()
      assert.match(await page.locator('.trial-message').innerText(), /栖息地|食物|住处/)
    }
    const solution = ECOLOGY_SOLUTIONS[roundIndex]
    for (const [dino, habitat] of Object.entries(solution.homes)) {
      await page.locator(`[data-ecology-dino="${dino}"] [data-ecology-habitat="${habitat}"]`).click()
    }
    for (const [dino, food] of Object.entries(solution.foods)) {
      await page.locator(`[data-ecology-dino="${dino}"] [data-ecology-food="${food}"]`).click()
    }
    await page.locator('[data-trial-check]').click()
    await page.waitForSelector('.trial-complete')
    assert.match(await page.locator('.trial-message').innerText(), /合适|通过/)
    await assertRoundSaved('ecology', roundIndex)
    if (roundIndex < 2) await nextRound()
  }

  // 两个入口都能打开群岛试炼，首页入口和群岛入口均满足触控尺寸。
  const homeEntry = await page.locator('#home-trials').boundingBox()
  assert.ok(homeEntry && homeEntry.height >= 44)
  await page.click('#home-world')
  await page.waitForSelector('#worldbook[open]')
  const worldEntry = await page.locator('#world-trials').boundingBox()
  assert.ok(worldEntry && worldEntry.height >= 44)
  await page.click('#world-trials')
  await page.waitForSelector('#trials[open]')
  assert.equal(await page.locator('#worldbook').evaluate(dialog => dialog.open), false)
  await page.click('#close-trials')
  await page.click('#home-trials')
  await page.waitForSelector('#trials[open]')

  assert.equal(await page.locator('.trial-card').count(), 3)
  assert.match(await page.locator('#trials-progress').innerText(), /0 \/ 3 项完成.*0 \/ 9 轮/)
  await page.locator('[data-trial="rescue"]').focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('[data-trial="rescue"]')?.classList.contains('active'))
  assert.match(await page.evaluate(()=>document.activeElement?.getAttribute('class')??''), /trial-round/)
  await page.locator('[data-trial="fossil"]').tap()
  await page.waitForFunction(()=>document.querySelector('[data-trial="fossil"]')?.classList.contains('active'))
  await shot('trials-home-desktop')

  for (let round = 0; round < 3; round++) await solveFossil(round)
  let saved = await family()
  assert.equal(saved.world.trials.records.fossil.completions, 1)
  assert.ok(saved.world.milestones.includes('trial-fossil'))
  assert.ok(saved.world.badges.includes('化石复原师'))

  for (let round = 0; round < 3; round++) await solveRescue(round)
  saved = await family()
  assert.equal(saved.world.trials.records.rescue.completions, 1)
  assert.ok(saved.world.milestones.includes('trial-rescue'))
  assert.ok(saved.world.badges.includes('救援搭档'))

  for (let round = 0; round < 3; round++) await solveEcology(round)
  saved = await family()
  assert.equal(saved.world.trials.records.ecology.completions, 1)
  assert.ok(saved.world.milestones.includes('trial-ecology'))
  assert.ok(saved.world.badges.includes('生态管家'))
  assert.equal(saved.world.companions[0].xp, 30)
  assert.match(await page.locator('#trials-status').innerText(), /潮汐生态员|新发现/)
  assert.match(await page.locator('#trials-progress').innerText(), /3 \/ 3 项完成.*9 \/ 9 轮/)
  await finishTrialIfDone()
  await shot('trials-complete')

  // 三套试炼的相册奖励可见。
  await page.click('#close-trials')
  await page.click('#home-growth')
  await page.click('[data-tab="album"]')
  const albumText = await page.locator('#growth-body').innerText()
  assert.match(albumText, /化石复原/)
  assert.match(albumText, /森林救援/)
  assert.match(albumText, /潮汐生态员/)
  await page.click('#close-growth')
  await page.click('#home-trials')
  await page.waitForSelector('#trials[open]')

  // 重玩同一轮不会重复奖励或重复计入上次的提示。
  await solveFossil(0, false)
  saved = await family()
  assert.equal(saved.world.trials.records.fossil.completions, 1)
  assert.equal(saved.world.trials.records.fossil.hints, 1)
  assert.equal(saved.world.companions[0].xp, 30)
  await page.click('#close-trials')

  // 备份与刷新保留三套试炼进度。
  await page.click('#home-growth')
  await page.click('[data-tab="save"]')
  const downloadPromise = page.waitForEvent('download')
  await page.click('#export-backup')
  const backup = JSON.parse(await readFile(await (await downloadPromise).path(), 'utf8'))
  assert.equal(backup.data.world.trials.records.fossil.completions, 1)
  assert.equal(backup.data.world.trials.records.ecology.completions, 1)
  await page.click('#close-growth')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await page.click('#home-trials')
  await page.waitForSelector('#trials[open]')
  assert.match(await page.locator('#trials-progress').innerText(), /3 \/ 3 项完成.*9 \/ 9 轮/)
  assert.match(await page.locator('[data-trial="fossil"]').innerText(), /完成 1 次/)

  // 手机、横屏与桌面都不横向越界，主要按钮保持可触控尺寸。
  await selectTrial('ecology')
  await selectRound(0)
  for (const [width, height] of [[1280, 720], [1120, 760], [390, 844], [320, 568], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(180)
    const layout = await page.evaluate(() => {
      const dialog = document.querySelector('#trials')
      const scroll = dialog.querySelector('.trials-scroll')
      const rect = dialog.getBoundingClientRect()
      return {
        dialog: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        doc: document.documentElement.scrollWidth,
        dialogOverflow: dialog.scrollWidth - dialog.clientWidth,
        scrollOverflow: scroll.scrollWidth - scroll.clientWidth,
      }
    })
    assert.ok(layout.dialog.left >= -1 && layout.dialog.right <= width + 1, JSON.stringify(layout))
    assert.ok(layout.dialog.top >= -1 && layout.dialog.bottom <= height + 1, JSON.stringify(layout))
    assert.ok(layout.doc <= width + 1, JSON.stringify(layout))
    assert.ok(layout.dialogOverflow <= 1 && layout.scrollOverflow <= 1, JSON.stringify(layout))
    const short = await page.locator('#trials button:visible').evaluateAll(buttons =>
      buttons
        .filter(button => button.getBoundingClientRect().height < 44)
        .map(button => ({ id: button.id, text: button.textContent?.slice(0, 20), height: button.getBoundingClientRect().height })))
    assert.deepEqual(short, [], `${width}x${height} short buttons`)
    if (width === 320) await shot('trials-mobile-small')
    if (width === 844) await shot('trials-landscape')
    if (width === 1280) await shot('trials-desktop')
    if (width === 1120) await shot('trials-laptop')
  }
  await page.setViewportSize({ width: 1120, height: 760 })

  await page.click('#close-trials')
  await page.evaluate(() => navigator.serviceWorker?.ready)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await page.click('#home-trials')
  await page.waitForSelector('#trials[open]')
  assert.match(await page.locator('#trials-progress').innerText(), /3 \/ 3 项完成.*9 \/ 9 轮/)
  await page.click('#close-trials')
  await context.setOffline(false)

  // 导入另一份进度后，试炼界面不能沿用导入前的旧局面。
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 20000 })
  await page.click('#home-trials')
  await page.waitForSelector('#trials[open]')
  await selectTrial('ecology')
  await page.click('#close-trials')
  const restore = JSON.parse(JSON.stringify(backup))
  restore.data.world.trials.records.fossil = {
    completedRounds: [false, false, false],
    completions: 0,
    hints: 0,
    lastPlayedAt: '',
  }
  restore.data.world.milestones = restore.data.world.milestones.filter(id => id !== 'trial-fossil')
  restore.data.world.badges = restore.data.world.badges.filter(id => id !== '化石复原师')
  restore.data.world.album = restore.data.world.album.filter(entry => entry.id !== 'trial-fossil')
  const dodo = restore.data.world.companions.find(companion => companion.id === 'dodo')
  dodo.xp -= 10
  dodo.level = 1 + Math.floor(dodo.xp / 40)
  dodo.skills = dodo.skills.filter(skill => skill !== '观察连接')
  await page.click('#home-growth')
  await page.click('[data-tab="save"]')
  await page.locator('#backup-file').setInputFiles({
    name: 'trials-restore.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(restore)),
  })
  await page.waitForSelector('#confirm-import')
  await page.click('#confirm-import')
  await page.waitForFunction(()=>document.querySelector('#growth-status')?.textContent?.includes('备份已恢复'))
  await page.click('#close-growth')
  await page.click('#home-trials')
  await page.waitForSelector('#trials[open]')
  assert.match(await page.locator('#trials-progress').innerText(), /2 \/ 3 项完成.*6 \/ 9 轮/)
  assert.ok(await page.locator('[data-trial="fossil"].active').isVisible())
  assert.equal(await page.locator('[data-trial="ecology"].active').count(), 0)
  await page.click('#close-trials')

  assert.deepEqual(errors, [])
  console.log('v0.10 island trials, rewards, persistence, backup, layouts and offline OK')
} finally {
  await browser.close()
}
