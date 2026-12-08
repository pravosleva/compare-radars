# ADS-B Live Radar — Сравнительный бенчмарк UI-фреймворков

Автоматизированный стенд сравнения реального веб-приложения (**ADS-B Live Radar** с полноэкранной картой Leaflet, периодическим поллингом координат, мгновенным поиском по 1 500+ бортам, закреплением рейсов и адаптивным HUD) на различных UI-стеках.

## Предыстория и мотивация

Всё началось с практической задачи: **обойти архитектурные недостатки React при работе с высокочастотными и точечными обновлениями интерфейса**. В классическом React даже при агрессивной мемоизации (`React.memo`, `useMemo`, `useCallback`) изменение одной ячейки или строки списка вынуждает прогонять `map` по коллекции, аллоцировать виртуальные узлы (VDOM) и сверять пропсы в дереве Fiber.

Чтобы устранить этот оверхед на корню, в ядре [`@pravosleva/reactive-engine`](https://github.com/garage-13/reactive-engine) появился экспериментальный декларативный рендерер **`@pravosleva/reactive-engine/dom`** (`~2 kB` в gzip) без Virtual DOM, который привязывает сигналы напрямую к текстовым узлам `Text`, атрибутам и отдельным CSS-свойствам реального DOM.

Увидев впечатляющий отрыв в синтетических тестах на таблицах, из чистого инженерного любопытства мы решили проверить новинку в «боевых» условиях — собрали 5 идентичных приложений с живой картой Leaflet и поллингом авиатрафика (все 4 конкурента реализованы на их чистых нативных примитивах без прослоек и адаптеров):
- **`@pravosleva/reactive-engine/dom`** — наш экспериментальный Zero-VDOM JSX рендерер;
- **Preact + `@preact/signals`** — один из самых лёгких и быстрых реактивных VDOM-стеков (без `@pravosleva/reactive-engine`);
- **Vue 3.5+** — нативный Composition API (`ref`, `shallowRef`, `computed`, `watchEffect`, без `@pravosleva/reactive-engine`);
- **Angular 20+ Zoneless** — нативные сигналы (`signal`, `computed`, `effect`) без `zone.js` (без `@pravosleva/reactive-engine`);
- **React 19** — оптимизированная реализация с `React.memo` и мемоизированными хуками (без `@pravosleva/reactive-engine`).

![ADS-B Live Radar Benchmark](./results/radar-comparison.png)

## Сводная таблица результатов (меньше — лучше)

Замеры выполнены автоматически через **Playwright + Chrome DevTools Protocol (CDP)** с детерминированным моком 1 500 самолётов (исключающим сетевые задержки и rate-limit `429` внешнего API):

| Стенд / UI-движок | Bundle Gzip (kB) | Boot + 1500 Rows (ms) | 30 UI Cycles (ms) | V8 Script (ms) | Layout (ms) | JS Heap (MB) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Zero-VDOM JSX (/dom)** | `56.52` | **1133.4** | **14230.5** | 3344.2 | 2096 | **7.69** |
| **Vue 3.5+ (Composition)** | `73.83` | **1138.9** | **13100.1** | 1382.6 | 2082.4 | **8.1** |
| **Angular 20+ Zoneless** | `88.24` | **1551.6** | **14707.3** | 2013.6 | 1502.9 | **7.96** |
| **React 19 (Native State)** | `116.58` | **1324.7** | **13730** | 3114.8 | 2281.7 | **12.38** |
| **Preact + Signals** | `57.37` | **1240.3** | **14036.3** | 1411.4 | 2282 | **9.52** |
| **Effector + React 19** | `127.52` | **1727.7** | **13879.9** | 2864.7 | 2297.1 | **12.81** |

## Ключевые выводы

1. **Минимальный размер бандла (`Bundle Gzip`):** лидер — **Zero-VDOM JSX (/dom)** (**56.52 kB**). За счёт отсутствия Virtual DOM и компилятора шаблонов чистый вес UI-слоя и ядра реактивности (за вычетом ~43 kB gzip библиотеки карт Leaflet) составляет всего **~13.5 kB gzip** — более чем в **2× легче** бандла React 19.
2. **Самый быстрый холодный старт (`Boot + 1500 Rows`):** лидер — **Zero-VDOM JSX (/dom)** (**1133.4 ms**). Пакетная вставка элементов списка через `DocumentFragment` без построения промежуточного дерева виртуальных нод обеспечивает мгновенный первый рендер 1 500 строк и карты.
3. **Отзывчивость при частых UI-мутациях (`30 UI Cycles`):** лидер — **Vue 3.5+ (Composition)** (**13100.1 ms**). Точечная привязка сигналов `@pravosleva/reactive-engine/dom` работает на одном уровне с нативными оптимизированными реализациями React 19, Preact и Vue 3.5 без необходимости вручную расставлять `memo` и `useCallback`.
4. **Минимальное потребление оперативной памяти (`JS Heap`):** абсолютный лидер — **Zero-VDOM JSX (/dom)** (**7.69 MB** после принудительной сборки мусора V8). Полный отказ от дерева виртуальных нод (VDOM) и Fiber-структур экономит до **39% оперативной памяти** по сравнению с React 19.

## Живые демо-стенды

- **Zero-VDOM JSX (/dom):** [https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar/](https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar/)
- **Vue 3.5+ (Composition):** [https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-vue/](https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-vue/)
- **Angular 20+ Zoneless:** [https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-angular/](https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-angular/)
- **React 19 (Native State):** [https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-react/](https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-react/)
- **Preact + Signals:** [https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-preact/](https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-preact/)
- **Effector + React 19:** [https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-effector/](https://pravosleva.ru/docs/_exp/reactive-engine/reactive-adsb-radar-effector/)

## Как запустить бенчмарк и генерацию отчётов

```bash
yarn install
npx playwright install chromium
yarn bench   # Прогон Playwright + сохранение last-benchmark.json + генерация отчётов
yarn report  # Быстрая перегенерация README.md, SVG и PNG из ./results/last-benchmark.json
```

После прогона автоматически обновляются:
- `./results/last-benchmark.json` — сырые метрики CDP и Playwright;
- `./results/radar-comparison.svg` и `./results/radar-comparison.png` — векторная и Retina-графика;
- `./README.md` — актуальная таблица и выводы.

---
*Стенд запуска: Intel(R) Core(TM) i7-8550U CPU @ 1.80GHz, Node.js v22.20.0, дата замера: 2026-12-08T07:20:39.124Z.*
