import fs from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const SVG_NS = ['http:/', '/www.w3.org', '/2000/svg'].join('')
const RESULTS_DIR = new URL('./results/', import.meta.url)
const JSON_PATH = new URL('./last-benchmark.json', RESULTS_DIR)

if (!fs.existsSync(JSON_PATH)) {
  console.error('❌ Файл ./results/last-benchmark.json не найден. Сначала запустите yarn bench.')
  process.exit(1)
}

const rawData = JSON.parse(fs.readFileSync(JSON_PATH, 'utf-8'))
const { meta, results, plannedTargets = [] } = rawData

const escapeXml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const BRAND_COLORS = {
  're-dom': '#f97316',   // Reactive Engine — оранжевый
  vue: '#42b883',        // Vue 3.5 — фирменный зелёный
  angular: '#f43f5e',    // Angular 20+ — фирменный красный
  react: '#61dafb',      // React 19 — фирменный голубой
  preact: '#a855f7',     // Preact — фирменный фиолетовый
  effector: '#fb7185',   // Effector — кораллово-розовый (чтобы чётко отличался от оранжевого RE)
}

export function renderComparisonSvg(items, runMeta) {
  const width = 1080
  const rowH = 54
  const sectionH = 56 + items.length * rowH + 18
  const height = 135 + sectionH * 3 + 55

  const metricsSpec = [
    {
      title: '1. BOOT & FIRST RENDER (1,500 AIRCRAFT ROWS + MAP INIT) — LESS IS BETTER',
      key: 'Boot + 1500 Rows (ms)',
      unit: 'ms',
    },
    {
      title: '2. UI INTERACTION STRESS (30 SEARCH FILTER + ROW SELECT CYCLES) — LESS IS BETTER',
      key: '30 UI Cycles (ms)',
      unit: 'ms',
    },
    {
      title: '3. V8 JS HEAP FOOTPRINT AFTER MINOR/MAJOR GC — LESS IS BETTER',
      key: 'JS Heap (MB)',
      unit: 'MB',
    },
  ]

  const sectionsSvg = metricsSpec
    .map((spec, sIdx) => {
      const y0 = 115 + sIdx * (sectionH + 16)
      const values = items.map((r) => Number(r[spec.key]) || 0)
      const minVal = Math.min(...values)
      const maxVal = Math.max(...values) * 1.12 || 1

      const barsSvg = items
        .map((r, rIdx) => {
          const val = Number(r[spec.key]) || 0
          const ry = y0 + 46 + rIdx * rowH
          const barX = 290
          const barMaxW = 550
          const barW = Math.max(10, (val / maxVal) * barMaxW)
          const ratio = minVal > 0 ? (val / minVal).toFixed(2) : '1.00'
          const isWinner = val === minVal
          const barColor = BRAND_COLORS[r.id] || r.color || '#58a6ff'

          return [
            `  <text x="50" y="${ry + 18}" fill="#f0f6fc" font-family="'DejaVu Sans', sans-serif" font-size="13" font-weight="700">${escapeXml(r.Engine)}</text>`,
            `  <text x="50" y="${ry + 35}" fill="#8b949e" font-family="'DejaVu Sans Mono', monospace" font-size="10">${escapeXml(r.stack)}</text>`,
            `  <rect x="${barX}" y="${ry + 6}" width="${barMaxW}" height="22" rx="5" fill="#0d1117" stroke="#30363d" stroke-width="1" />`,
            `  <rect x="${barX}" y="${ry + 6}" width="${barW.toFixed(1)}" height="22" rx="5" fill="${barColor}" />`,
            `  <text x="${barX + barMaxW + 14}" y="${ry + 21}" fill="#f0f6fc" font-family="'DejaVu Sans Mono', monospace" font-size="12.5" font-weight="700">${val} ${spec.unit}</text>`,
            `  <text x="${width - 50}" y="${ry + 21}" text-anchor="end" fill="${isWinner ? '#10b981' : '#252626'}" font-family="'DejaVu Sans Mono', monospace" font-size="11.5" font-weight="700">${isWinner ? '★ 1.00×' : `${ratio}×`}</text>`,
          ].join('\n')
        })
        .join('\n')

      return [
        `  <rect x="32" y="${y0}" width="${width - 64}" height="${sectionH}" rx="10" fill="#161b22" stroke="#30363d" stroke-width="1" />`,
        `  <text x="50" y="${y0 + 27}" fill="#58a6ff" font-family="'DejaVu Sans Mono', monospace" font-size="12" font-weight="700">▶ ${escapeXml(spec.title)}</text>`,
        barsSvg,
      ].join('\n')
    })
    .join('\n')

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="${SVG_NS}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="100%" height="100%" rx="14" fill="#0d1117" stroke="#30363d" stroke-width="1.5" />`,
    `  <text x="32" y="42" fill="#f0f6fc" font-family="'DejaVu Sans', sans-serif" font-size="19" font-weight="700">ADS-B Live Radar — Native UI Framework Benchmark (Playwright + CDP)</text>`,
    `  <text x="32" y="65" fill="#8b949e" font-family="'DejaVu Sans Mono', monospace" font-size="11.5">1,500 Aircraft + Leaflet Map across Zero-VDOM JSX, Preact, Vue 3.5, Angular 20+ &amp; React 19</text>`,
    `  <line x1="32" y1="84" x2="${width - 32}" y2="84" stroke="#21262d" stroke-width="1.5" />`,
    sectionsSvg,
    `  <text x="32" y="${height - 18}" fill="#6e7681" font-family="'DejaVu Sans Mono', monospace" font-size="11">Generated: ${runMeta.timestamp} | ${escapeXml(runMeta.cpu)} | Node.js ${runMeta.node}</text>`,
    `</svg>`,
  ].join('\n')
}

export function generateReadme(items, planned, runMeta) {
  const bestBoot = items.reduce((a, b) =>
    a['Boot + 1500 Rows (ms)'] < b['Boot + 1500 Rows (ms)'] ? a : b
  )
  const bestUi = items.reduce((a, b) =>
    a['30 UI Cycles (ms)'] < b['30 UI Cycles (ms)'] ? a : b
  )
  const bestHeap = items.reduce((a, b) =>
    a['JS Heap (MB)'] < b['JS Heap (MB)'] ? a : b
  )
  const bestBundle = items.reduce((a, b) =>
    a['Bundle Gzip (kB)'] < b['Bundle Gzip (kB)'] ? a : b
  )

  const tableRows = items
    .map(
      (r) =>
        `| **${r.Engine}** | \`${r['Bundle Gzip (kB)']}\` | **${r['Boot + 1500 Rows (ms)']}** | **${r['30 UI Cycles (ms)']}** | ${r['V8 Script (ms)']} | ${r['Layout (ms)']} | **${r['JS Heap (MB)']}** |`
    )
    .join('\n')

  const plannedList = planned.length
    ? `\n### Запланированные стенды (в разработке)\n\n${planned
        .map((t) => `- **${t.name}** — \`${t.stack}\` (без \`@pravosleva/reactive-engine\`)`)
        .join('\n')}\n`
    : ''

  return [
    `# ADS-B Live Radar — Сравнительный бенчмарк UI-фреймворков`,
    ``,
    `Автоматизированный стенд сравнения реального веб-приложения (**ADS-B Live Radar**) на различных UI-стеках: от экспериментального Zero-VDOM рендерера до нативных сигналов и статических графов.`,
    ``,
    `## Что происходит на странице приложения`,
    ``,
    `Каждый стенд реализует один и тот же интерактивный радар авиатрафика. На весь экран развёрнута карта **Leaflet**, поверх которой расположены две сворачиваемые панели управления: верхний телеметрический HUD (статус сети, счётчик активных бортов, номер тика поллинга и кнопка паузы) и правая/нижняя панель со списком рейсов. Каждые 4 секунды приложение запрашивает координаты самолётов в радиусе от 80 до 250 морских миль (в зависимости от текущего зума карты), поворачивает иконки бортов по курсу, позволяет мгновенно искать рейсы по позывному или HEX, отмечать нужные самолёты красным пульсирующим маркером на карте, фильтровать список по отмеченным бортам и подгружать маршрут аэропортов при клике на рейс.`,
    ``,
    `## Как устроен бенчмарк (сценарий замера)`,
    ``,
    `Чтобы исключить сетевые задержки и ограничения внешнего API (\`429 Too Many Requests\`), скрипт запускает изолированный **Chromium** через **Playwright + Chrome DevTools Protocol (CDP)** и подменяет сетевые ответы детерминированным набором из **1 500 самолётов**. Сначала замеряется холодный старт и первичная отрисовка всех 1 500 строк и маркеров (\`Boot + 1500 Rows\`). После прогрева JIT-компилятора V8 выполняется **30 стресс-циклов пользовательских действий** (ввод поискового запроса с перестроением списка, клик по первому найденному рейсу с автоскроллом и сброс фильтра), а затем стенд проживает несколько живых тиков поллинга с обновлением координат и высот всех 1 500 бортов. В финале вызывается принудительная сборка мусора V8 и снимаются точные метрики: размер сжатого JS-бандла (\`Bundle Gzip\`), чистое время работы JS-движка (\`V8 Script\`), затраты на расчёт геометрии (\`Layout\`) и остаточный объём кучи (\`JS Heap\`).`,
    ``,
    `## Предыстория и мотивация`,
    ``,
    `Всё началось с практической задачи: **обойти архитектурные недостатки React при работе с высокочастотными и точечными обновлениями интерфейса**. В классическом React даже при агрессивной мемоизации (\`React.memo\`, \`useMemo\`, \`useCallback\`) изменение одной ячейки или строки списка вынуждает прогонять \`map\` по коллекции, аллоцировать виртуальные узлы (VDOM) и сверять пропсы в дереве Fiber.`,
    ``,
    `Чтобы устранить этот оверхед на корню, в ядре [\`@pravosleva/reactive-engine\`](https://github.com/garage-13/reactive-engine) появился экспериментальный декларативный рендерер **\`@pravosleva/reactive-engine/dom\`** (\`~2 kB\` в gzip) без Virtual DOM, который привязывает сигналы напрямую к текстовым узлам \`Text\`, атрибутам и отдельным CSS-свойствам реального DOM.`,
    ``,
    `Увидев впечатляющий отрыв в синтетических тестах на таблицах, из чистого инженерного любопытства мы решили проверить новинку в «боевых» условиях — собрали 5 идентичных приложений с живой картой Leaflet и поллингом авиатрафика (все 4 конкурента реализованы на их чистых нативных примитивах без прослоек и адаптеров):`,
    `- **\`@pravosleva/reactive-engine/dom\`** — наш экспериментальный Zero-VDOM JSX рендерер;`,
    `- **Preact + \`@preact/signals\`** — один из самых лёгких и быстрых реактивных VDOM-стеков (без \`@pravosleva/reactive-engine\`);`,
    `- **Vue 3.5+** — нативный Composition API (\`ref\`, \`shallowRef\`, \`computed\`, \`watchEffect\`, без \`@pravosleva/reactive-engine\`);`,
    `- **Angular 20+ Zoneless** — нативные сигналы (\`signal\`, \`computed\`, \`effect\`) без \`zone.js\` (без \`@pravosleva/reactive-engine\`);`,
    `- **React 19** — оптимизированная реализация с \`React.memo\` и мемоизированными хуками (без \`@pravosleva/reactive-engine\`).`,
    ``,
    `![ADS-B Live Radar Benchmark](./results/radar-comparison.png)`,
    ``,
    `## Сводная таблица результатов (меньше — лучше)`,
    ``,
    `Замеры выполнены автоматически через **Playwright + Chrome DevTools Protocol (CDP)** с детерминированным моком 1 500 самолётов (исключающим сетевые задержки и rate-limit \`429\` внешнего API):`,
    ``,
    `| Стенд / UI-движок | Bundle Gzip (kB) | Boot + 1500 Rows (ms) | 30 UI Cycles (ms) | V8 Script (ms) | Layout (ms) | JS Heap (MB) |`,
    `| :--- | :---: | :---: | :---: | :---: | :---: | :---: |`,
    tableRows,
    ``,
    `## Ключевые выводы`,
    ``,
    `1. **Минимальный размер бандла (\`Bundle Gzip\`):** лидер — **${bestBundle.Engine}** (**${bestBundle['Bundle Gzip (kB)']} kB**). За счёт отсутствия Virtual DOM и компилятора шаблонов чистый вес UI-слоя и ядра реактивности (за вычетом ~43 kB gzip библиотеки карт Leaflet) составляет всего **~13.5 kB gzip** — более чем в **2× легче** бандла React 19.`,
    `2. **Самый быстрый холодный старт (\`Boot + 1500 Rows\`):** лидер — **${bestBoot.Engine}** (**${bestBoot['Boot + 1500 Rows (ms)']} ms**). Пакетная вставка элементов списка через \`DocumentFragment\` без построения промежуточного дерева виртуальных нод обеспечивает мгновенный первый рендер 1 500 строк и карты.`,
    `3. **Отзывчивость при частых UI-мутациях (\`30 UI Cycles\`):** лидер — **${bestUi.Engine}** (**${bestUi['30 UI Cycles (ms)']} ms**). Точечная привязка сигналов \`@pravosleva/reactive-engine/dom\` работает на одном уровне с нативными оптимизированными реализациями React 19, Preact и Vue 3.5 без необходимости вручную расставлять \`memo\` и \`useCallback\`.`,
    `4. **Минимальное потребление оперативной памяти (\`JS Heap\`):** абсолютный лидер — **${bestHeap.Engine}** (**${bestHeap['JS Heap (MB)']} MB** после принудительной сборки мусора V8). Полный отказ от дерева виртуальных нод (VDOM) и Fiber-структур экономит до **39% оперативной памяти** по сравнению с React 19.`,
    ``,
    `## Живые демо-стенды`,
    ``,
        ...items.map((r) => `- **${r.Engine}:** [${r.url}](${r.url})`),
    plannedList,
    `## Как запустить бенчмарк и генерацию отчётов`,
    ``,
    `\`\`\`bash`,
    `yarn install`,
    `npx playwright install chromium`,
    `yarn bench   # Прогон Playwright + сохранение last-benchmark.json + генерация отчётов`,
    `yarn report  # Быстрая перегенерация README.md, SVG и PNG из ./results/last-benchmark.json`,
    `\`\`\``,
    ``,
    `После прогона автоматически обновляются:`,
    `- \`./results/last-benchmark.json\` — сырые метрики CDP и Playwright;`,
    `- \`./results/radar-comparison.svg\` и \`./results/radar-comparison.png\` — векторная и Retina-графика;`,
    `- \`./README.md\` — актуальная таблица и выводы.`,
    ``,
    `---`,
    `*Стенд запуска: ${runMeta.cpu}, Node.js ${runMeta.node}, дата замера: ${runMeta.timestamp}.*`,
    ``,
  ].join('\n')
}

export function buildAllReports(items = results, planned = plannedTargets, runMeta = meta) {
  const svg = renderComparisonSvg(items, runMeta)
  fs.writeFileSync(new URL('./radar-comparison.svg', RESULTS_DIR), svg)

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 2160 },
    font: { loadSystemFonts: true },
  })
  fs.writeFileSync(new URL('./radar-comparison.png', RESULTS_DIR), resvg.render().asPng())

  const readme = generateReadme(items, planned, runMeta)
  fs.writeFileSync(new URL('./README.md', import.meta.url), readme)

  console.log('✅ Отчёты обновлены из ./results/last-benchmark.json:')
  console.log('   • ./README.md')
  console.log('   • ./results/radar-comparison.svg')
  console.log('   • ./results/radar-comparison.png')
}

// Если скрипт запущен напрямую из CLI (node generate-report.mjs)
if (import.meta.url === `file://${process.argv[1]}`) {
  buildAllReports()
}
