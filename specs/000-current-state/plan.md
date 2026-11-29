# План: зафиксировать текущее состояние, не меняя игру и стенд

**Branch**: `000-current-state` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: ретроспектива `Paulos99/smm-stand`. План описывает, как устроен репозиторий и что добавлено вокруг кода. Реализации продукта в этом плане нет.

## Summary

Игра ШТАБ и старый стенд уже лежат в репозитории и публикуются GitHub Pages с корня `main`. Эта ветка добавляет Spec Kit (`.specify/`, скиллы `.cursor/skills/speckit-*`), конституцию, ретро-спеку и граф Graphify (`graphify-out/`). Файлы `index.html`, `game/`, `js/`, `css/`, `data/`, `assets/` и `README.md` не переписывались.

`specify init --here --force --non-interactive --integration cursor-agent` прогнан на чистом дереве (Spec Kit 1.4.5). `git diff` по уже отслеживаемым файлам после init был пуст. Возвращать файлы из HEAD не пришлось.

## Technical Context

**Language/Version**: браузерный JavaScript без сборщика. На проверке Node.js 22. Отдельного `package.json` в корне нет. `game/content/package.json` содержит только `{"type":"module"}`.

**Primary Dependencies**: своих npm-зависимостей у стенда нет. Страницы подключают модули напрямую. Graphify поставлен отдельно: пакет `graphifyy` 0.9.123.

**Storage**: базы в репозитории нет. Сессия стенда — `localStorage` (`stand-token`, `stand-user`, `stand-tester`). Прогресс, шаги и лавка приходят с API стенда. Учётки школы — на API школы.

**Testing**: тестового раннера нет. Проверка этой ветки — `node --check` по `js/**/*.js` и `game/**/*.js`, плюс сверка, что корневой `index.html` не изменился и в `game/` не появился новый `index.html`.

**Target Platform**: GitHub Pages, legacy, ветка `main`, путь `/`. Адрес https://paulos99.github.io/smm-stand/

**Project Type**: статический сайт. Корень сразу открывает `game/`.

**Performance Goals**: отдельных числовых SLO в коде нет. У API стенда есть запасной адрес через 3,5 с (`HEDGE_MS`).

**Constraints**: не менять логику игры и стенда. Не класть новые папки в `game/`. Не подменять `index.html`. Не коммитить секреты и кэш графа. Не ставить git hook Graphify.

**Scale/Scope**: игра на шесть операций в `game/data.js`, десять форматов A/B в `data/formats.json`, два внешних API.

## Constitution Check

- I. Корень по-прежнему уводит на `./game/` с сохранением search и hash. Код игры не менялся.
- II. Адреса API, заголовки и цепочка входа не менялись. Пароль в репозиторий не добавлялся.
- III. Новые каталоги лежат в корне, не в `game/`. Workflow Pages не заводили. `.nojekyll` на месте.
- IV. Общие правила 1–11 перенесены в конституцию дословно. Секреты не добавлялись.
- V. Спека и граф лежат в репозитории. Ретро-спека не очередь implement. Новые продуктовые изменения после этой ветки идут через `/speckit-specify` → plan → tasks → implement.

## Структура репозитория

```text
index.html          редирект на ./game/ и оставшаяся вёрстка старого стенда
game/               живая игра ШТАБ, service worker, манифест
js/                 API, старый стенд, аналитика track.js, форматы A/B
css/  data/  assets/   стили, список форматов, картинки и шрифты
.nojekyll           Pages публикует корень как есть
.specify/           Spec Kit 1.4.5: конституция, шаблоны, скрипты
.cursor/skills/     скиллы speckit-* и официальный скилл graphify
.cursor/rules/      graphify.mdc от graphify install --platform cursor
specs/000-current-state/   эта ретро-спека, план, реестр долгов
graphify-out/       граф кода (AST, без семантики документов)
```

## Как уходит выкладка

1. В репозитории нет workflow. Pages сам собирает ветку `main` с пути `/` (legacy).
2. Публикуется весь корень, включая то, что смержится из этой ветки.
3. Поэтому `.specify/`, `specs/`, `.cursor/` и `graphify-out/` после слияния откроются как адреса под `https://paulos99.github.io/smm-stand/`. Корневой `index.html` от этого не меняется: Pages не подменяет его содержимым этих папок.
4. `game/sw.js` кэширует успешную навигацию как `./index.html` в области `game/`. Новые папки внутрь `game/` не кладём, чтобы чужая страница не заняла кэш оболочки.

Этот PR сам по себе прод не обновляет, пока его не сольют в `main`. Слияние здесь не делается.

## Граф

Сборка в этой ветке:

```bash
GRAPHIFY_BACKEND=none graphify extract . --code-only
graphify cluster-only . --no-label
```

Так Graphify индексирует код локальным AST и не ходит в LLM. Ключа Gemini в среде не было (`GEMINI_API_KEY` / `GOOGLE_API_KEY` не подставляли). Имена сообществ остались без подписей модели.

`.graphifyignore` отсекает `assets/`, `game/img/`, `game/icons/`, картинки, шрифты, `*.css`, `graphify-out/`, `.specify/`, `.cursor/`, `specs/` и типичные файлы секретов. Код `js/` и `game/*.js` в игнор не входит.

В git попадают `GRAPH_REPORT.md`, `graph.json`, `graph.html`. Кэш, `.graphify_root`, `manifest.json`, `.graphify_analysis.json`, `.graphify_build.json` и `.graphify_partition_cache.json` не коммитятся. Git hook Graphify не ставился.

Повтор после крупных правок кода: `graphify update .` или снова две команды выше.

Сборка 2026-11-29, пакет `graphifyy` 0.9.123, код коммита `d7f7874`: **380 узлов, 1140 рёбер, 13 сообществ**. В отчёте 96% рёбер EXTRACTED и 49 рёбер INFERRED (4%). Имена сообществ остались `Community N`. Ключа модели не было, документы и картинки в граф не входили. Проиндексированы 37 код-файлов, в том числе `js/` и `game/*.js`. У части форматов стенда (`js/formats/battle.js`, `agent.js`, `aipost.js`, `blocks.js`, `daily.js` и ещё два) AST почти не разобрал внутренние функции: в графе у файла один узел. Это ограничение извлечения, не отсутствие файла.

Граф пометил три ребра INFERRED: `ask()`, `send()` и `finish()` в `game/play.js` якобы вызывают `sid()` из `js/track.js` (строки 592, 456 и 628). В этих местах `sid` — локальная строка, её кладут в тело запроса. Импорта `track.js` в `play.js` нет. Эти три ребра фактом архитектуры не считаем. Остальные догадки графа тоже проверять по коду, прежде чем на них опираться.

После коммита этой ветки `git rev-parse HEAD` разойдётся с SHA в шапке `GRAPH_REPORT.md`. Код `js/` и `game/` при этом тот же, что на `d7f7874`. Отчёт сравнивает хеши и может назвать граф старым. Пока эти каталоги не менялись, пересборка не нужна.

## Что сознательно не делалось

- Не запускался `/speckit-implement` по долгам.
- Не правились написание «баттл/батл», текст штрафа, README и форма входа.
- Не ставился git hook.
- `Paulos99/grokbot-handover` этой веткой не обновлялся: задача прямо запретила правку той доски.
- Сервер игры в этот репозиторий не копировался.

## Долги

Открытый список — [tasks.md](tasks.md). Это реестр, не очередь реализации. Пункты без новой спеки не выполнять.
