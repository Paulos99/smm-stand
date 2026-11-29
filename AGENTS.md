# Агенты в репозитории стенда и игры ШТАБ

Живой продукт — игра ШТАБ: https://paulos99.github.io/smm-stand/game/ . Корень сайта сразу делает `location.replace` на `./game/` и сохраняет search и hash.

Сайт школы — https://github.com/Paulos99/smmorbita . Подпись пропуска — https://github.com/Paulos99/smmorbita-platform (`/api/game-handoff`). Сервер шагов игры (`/api/game/op`) и приёма пропуска (`/api/school-login`) в этих репозиториях не лежит. Имя приватного бэкенда README не называет. Связь расписана в `specs/000-current-state/spec.md`.

Общие правила команды: репозиторий `Paulos99/grokbot-handover`. В этом проекте те же одиннадцать пунктов записаны дословно в `.specify/memory/constitution.md`.

## Перед задачей

1. Прочитать `graphify-out/GRAPH_REPORT.md`.
2. Прочитать `specs/000-current-state/spec.md` и спеку той фичи, которую берёте в работу.
3. Для вопроса по коду смотреть граф: `graphify query`, `graphify path`, `graphify explain` (правило `.cursor/rules/graphify.mdc`). Ребро в графе, которого нет в import, фактом не считать. Пример: `play.js` не импортирует `track.js`, общее имя `sid` связи не доказывает.

## Новая работа

Только так, по шагам, каждый шаг смотреть перед следующим:

`/speckit-specify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-implement`

`specs/000-current-state/tasks.md` — реестр долгов, не очередь на implement. Написание «баттл/батл», текст ставки и штрафа, README и форму входа без отдельной спеки не менять.

## После крупных правок кода

Пересобрать граф из корня:

```bash
graphify update .
```

Полная пересборка кода без ключа LLM:

```bash
GRAPHIFY_BACKEND=none graphify extract . --code-only
graphify cluster-only . --no-label
```

Семантика markdown и картинок в этой среде не строилась: нет `GEMINI_API_KEY` / `GOOGLE_API_KEY`. Не подставлять другой ключ в репозиторий. Git hook Graphify не ставить.

## Выкладка

GitHub Pages отдаёт весь корень ветки `main` (legacy, путь `/`, файл `.nojekyll`, своего workflow нет). Новые папки не класть внутрь `game/`: `game/sw.js` на успешную навигацию записывает ответ в кэш как `./index.html`. Корневой `index.html` не подменять. Служебные каталоги `.specify/`, `specs/`, `.cursor/`, `graphify-out/` после слияния станут отдельными адресами сайта и оболочку игры не заменяют.

Секреты не коммитить. Пароль школы в репозиторий не писать. В конфигах — имена переменных и пути, не значения.

## Граф и Spec Kit

- Конституция: `.specify/memory/constitution.md`
- Скиллы Spec Kit: `.cursor/skills/speckit-*/SKILL.md`
- Скилл Graphify: `.cursor/skills/graphify/SKILL.md` (официальный файл из пакета `graphifyy`, рядом `references/` из `skills/claude/references`)
