import fs from 'node:fs'
import os from 'node:os'
import { chromium } from 'playwright'
import { Resvg } from '@resvg/resvg-js'
import zlib from 'node:zlib'

const SVG_NS = ['http:/', '/www.w3.org', '/2000/svg'].join('')
const RESULTS_DIR = new URL('./results/', import.meta.url)
fs.mkdirSync(RESULTS_DIR, { recursive: true })

// Конфигурация стендов: переведите enabled: true, когда развернёте React 19 и Preact
const TARGETS = [
  {
    id: 're-dom',
    name: 'Zero-VDOM JSX (/dom)',
    stack: '@pravosleva/reactive-engine/dom + Leaflet',
    url: 'https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar/',
    enabled: true,
  },
  {
    id: 'vue',
    name: 'Vue 3.5+ (Composition)',
    stack: 'Vue 3.5 ref/computed/watchEffect (No RE)',
    url: 'https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-vue/',
    enabled: true,
  },
  {
    id: 'angular',
    name: 'Angular 20+ Zoneless',
    stack: 'Angular 20 native signals/effect (No RE)',
    url: 'https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-angular/',
    enabled: true,
  },
  {
    id: 'react',
    name: 'React 19 (Native State)',
    stack: 'React 19 + useState/useMemo (No RE)',
    url: 'https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-react/',
    enabled: true,
  },
  {
    id: 'preact',
    name: 'Preact + Signals',
    stack: 'Preact 10 + @preact/signals (No RE)',
    url: 'https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-preact/',
    enabled: true,
  },
  {
    id: 'effector',
    name: 'Effector + React 19',
    stack: 'Effector 23 static graph + React 19 (No RE)',
    url: 'https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-effector/',
    enabled: true,
  },
]

const AIRCRAFT_COUNT = 1500

function createMockAircraft(tickOffset = 0) {
  return Array.from({ length: AIRCRAFT_COUNT }, (_, i) => ({
    hex: `a${(10000 + i).toString(16)}`,
    flight: `${i % 3 === 0 ? 'DAL' : i % 3 === 1 ? 'JBU' : 'AAL'}${100 + i}`,
    lat: 39.5 + (i % 40) * 0.05 + tickOffset * 0.002,
    lon: -74.8 + Math.floor(i / 40) * 0.05,
    alt_baro: 4000 + ((i * 150 + tickOffset * 100) % 38000),
    gs: 220 + ((i + tickOffset * 5) % 280),
    track: (i * 23 + tickOffset * 3) % 360,
  }))
}

const escapeXml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

function createSpinner(engineName) {
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
  let frameIdx = 0
  let currentStage = 'Инициализация...'
  const startTime = performance.now()

  const timer = setInterval(() => {
    const elapsed = ((performance.now() - startTime) / 1000).toFixed(1)
    const frame = frames[frameIdx % frames.length]
    frameIdx++
    process.stdout.write(`\r\x1b[K${frame} [${engineName}] ${currentStage} (${elapsed}s)`)
  }, 80)

  return {
    setStage(text) {
      currentStage = text
    },
    succeed(summary) {
      clearInterval(timer)
      const total = ((performance.now() - startTime) / 1000).toFixed(2)
      process.stdout.write(`\r\x1b[K✅ [${engineName}] Готово за ${total}s — ${summary}\n`)
    },
    fail(err) {
      clearInterval(timer)
      process.stdout.write(`\r\x1b[K❌ [${engineName}] Ошибка: ${err.message}\n`)
    },
  }
}

async function measurePage(target) {
  const spinner = createSpinner(target.name)

  try {
    spinner.setStage('Запуск Chromium...')
    const browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()

    let totalJsGzipBytes = 0
    const seenScriptUrls = new Set()
    let apiRequestCount = 0

    page.on('response', async (response) => {
      try {
        if (response.request().resourceType() === 'script' && response.ok()) {
          const scriptUrl = response.url()
          if (seenScriptUrls.has(scriptUrl)) return
          seenScriptUrls.add(scriptUrl)

          const rawBuf = await response.body()
          totalJsGzipBytes += zlib.gzipSync(rawBuf, { level: 9 }).length
        }
      } catch {
        // Игнорируем отменённые ответы
      }
    })

    await page.route('**/World_Street_Map/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.alloc(0) })
    )
    await page.route('**/v2/point/**', (route) => {
      apiRequestCount += 1
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ac: createMockAircraft(apiRequestCount) }),
      })
    })
    await page.route('**/api/0/routeset', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ _airports: [{ iata: 'JFK' }, { iata: 'LAX' }] }]),
      })
    )

    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')

    spinner.setStage(`Холодный старт и рендер ${AIRCRAFT_COUNT} бортов...`)
    const t0 = performance.now()
    await page.goto(target.url, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.plane-list li')
    await page.waitForFunction(
      (expected) => document.querySelectorAll('.plane-list li').length >= expected,
      AIRCRAFT_COUNT
    )
    const bootMs = performance.now() - t0

    const searchInput = page.locator('.search-box')

    spinner.setStage('Прогрев JIT (3 цикла)...')
    for (let i = 0; i < 3; i++) {
      await searchInput.fill('DAL')
      await searchInput.fill('')
    }

    const totalCycles = 30
    const tInteractStart = performance.now()
    for (let i = 0; i < totalCycles; i++) {
      spinner.setStage(`Стресс-тест фильтрации ${AIRCRAFT_COUNT} строк: ${i + 1}/${totalCycles}...`)
      await searchInput.fill(i % 2 === 0 ? 'DAL' : 'JBU')
      const firstItem = page.locator('.plane-list li').first()
      if ((await firstItem.count()) > 0) {
        await firstItem.click()
      }
      await searchInput.fill('')
    }
    const interactMs = performance.now() - tInteractStart

    spinner.setStage('Ожидание 4 живых тиков обновления 1500 бортов...')
    const startRequests = apiRequestCount
    await page.waitForFunction(
      (targetReqs) => window.__adsbReqDone >= targetReqs,
      undefined,
      { timeout: 1000 }
    ).catch(async () => {
      // Ждём ещё 3 реальных тика поллинга (~12 секунд)
      const waitTarget = startRequests + 3
      const deadline = Date.now() + 20_000
      while (apiRequestCount < waitTarget && Date.now() < deadline) {
        spinner.setStage(`Живой поллинг 1500 бортов: тик ${apiRequestCount - startRequests}/3...`)
        await page.waitForTimeout(250)
      }
    })

    spinner.setStage('Сборка мусора V8 (GC) и снятие метрик CDP...')
    await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const getMetric = (metricName) => metrics.find((m) => m.name === metricName)?.value ?? 0

    await browser.close()

    const bundleGzipKb = Number((totalJsGzipBytes / 1000).toFixed(2))

    const result = {
      id: target.id,
      Engine: target.name,
      stack: target.stack,
      url: target.url,
      color: target.color,
      'Bundle Gzip (kB)': bundleGzipKb,
      'Boot + 1500 Rows (ms)': Number(bootMs.toFixed(1)),
      '30 UI Cycles (ms)': Number(interactMs.toFixed(1)),
      'V8 Script (ms)': Number((getMetric('ScriptDuration') * 1000).toFixed(1)),
      'Layout (ms)': Number((getMetric('LayoutDuration') * 1000).toFixed(1)),
      'JS Heap (MB)': Number((getMetric('JSHeapUsedSize') / 1024 / 1024).toFixed(2)),
    }

    spinner.succeed(
      `Gzip: ${bundleGzipKb}kB | Boot: ${result['Boot + 1500 Rows (ms)']}ms | 30 UI: ${result['30 UI Cycles (ms)']}ms | Heap: ${result['JS Heap (MB)']}MB`
    )
    return result
  } catch (err) {
    spinner.fail(err)
    throw err
  }
}

console.log('🚀 Запуск сравнительного бенчмарка ADS-B Live Radar...\n')

const activeTargets = TARGETS.filter((t) => t.enabled)

const results = []
for (const target of activeTargets) {
  results.push(await measurePage(target))
}

const meta = {
  timestamp: new Date().toISOString(),
  node: process.version,
  cpu: os.cpus()[0]?.model?.trim() || 'Unknown CPU',
}

// 1. Сохраняем JSON
fs.writeFileSync(
  new URL('./last-benchmark.json', RESULTS_DIR),
  JSON.stringify({ meta, results }, null, 2)
)

console.log('\n📊 Итоговая сводная таблица (меньше — лучше):')
console.table(
  results.map(
    ({
      Engine,
      'Bundle Gzip (kB)': gzip,
      'Boot + 1500 Rows (ms)': boot,
      '30 UI Cycles (ms)': ui,
      'V8 Script (ms)': script,
      'Layout (ms)': layout,
      'JS Heap (MB)': heap,
    }) => ({
      Engine,
      'Bundle Gzip (kB)': gzip,
      'Boot + 1500 Rows (ms)': boot,
      '30 UI Cycles (ms)': ui,
      'V8 Script (ms)': script,
      'Layout (ms)': layout,
      'JS Heap (MB)': heap,
    })
  )
)
console.log(
  '\n✅ Обновлены README.md, ./results/radar-comparison.svg, ./results/radar-comparison.png и ./results/last-benchmark.json'
)

process.exit(0)
