# Graph Report - workspace  (2026-11-29)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 380 nodes · 1140 edges · 13 communities (10 shown, 3 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 49 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d7f78744`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Community 0
- Community 1
- Community 2
- Community 3
- Community 4
- Community 5
- Community 6
- Community 7
- Community 8
- Community 9
- Community 10
- Community 11

## God Nodes (most connected - your core abstractions)
1. `h()` - 38 edges
2. `api()` - 30 edges
3. `chime()` - 25 edges
4. `createTeam()` - 25 edges
5. `$` - 21 edges
6. `replay()` - 19 edges
7. `createBattle()` - 18 edges
8. `el()` - 17 edges
9. `playStep()` - 17 edges
10. `createDeck()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `briefing()` --indirect_call--> `api()`  [INFERRED]
  game/game.js → js/api.js
- `play()` --indirect_call--> `api()`  [INFERRED]
  game/game.js → js/api.js
- `ask()` --indirect_call--> `sid()`  [INFERRED]
  game/play.js → js/track.js
- `send()` --indirect_call--> `sid()`  [INFERRED]
  game/play.js → js/track.js
- `cancel()` --calls--> `api()`  [EXTRACTED]
  game/battle.js → js/api.js

## Import Cycles
- None detected.

## Communities (13 total, 3 thin omitted)

### Community 0 - "Community 0"
Cohesion: 0.10
Nodes (52): MECH, OPS, SHOP, boot(), briefed(), briefing(), buy(), checkFinale() (+44 more)

### Community 1 - "Community 1"
Cohesion: 0.09
Nodes (51): timer(), acc(), clozeMarks(), gradeStep(), itemErrors(), starsFor(), weight(), ask() (+43 more)

### Community 2 - "Community 2"
Cohesion: 0.08
Nodes (47): counter(), createBattle(), acceptSheet(), cancel(), challengeSheet(), final(), hub(), open() (+39 more)

### Community 3 - "Community 3"
Cohesion: 0.09
Nodes (43): clamp(), createDeck(), applyZoom(), blob(), go(), onKey(), render(), resetZoom() (+35 more)

### Community 4 - "Community 4"
Cohesion: 0.17
Nodes (24): avg(), cmp(), csv(), draw(), fmtMs(), gameSection(), msk(), sel() (+16 more)

### Community 5 - "Community 5"
Cohesion: 0.16
Nodes (34): createMissions(), bindForm(), card(), close(), formHtml(), load(), open(), winnersHtml() (+26 more)

### Community 6 - "Community 6"
Cohesion: 0.13
Nodes (30): finish(), api(), LS, one(), store, app, applyTheme(), FORMATS (+22 more)

### Community 7 - "Community 7"
Cohesion: 0.24
Nodes (26): avatar(), avatarRaw(), badge(), createTeam(), btRow(), btRow2(), challenge(), decline() (+18 more)

### Community 8 - "Community 8"
Cohesion: 0.22
Nodes (16): applyUpdate(), banner(), canFullscreen(), canInstall(), hidden(), ico(), initInstall(), install() (+8 more)

### Community 9 - "Community 9"
Cohesion: 0.39
Nodes (8): correctIndex(), extractJson(), LAT, LETTERS, norm(), parseGame(), strip(), truthOf()

## Knowledge Gaps
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `h()` connect `Community 4` to `Community 3`, `Community 6`?**
  _High betweenness centrality (0.160) - this node is a cross-community bridge._
- **Are the 6 inferred relationships involving `api()` (e.g. with `playRound()` and `game.js`) actually correct?**
  _`api()` has 6 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.0955837870538415 - nodes in this community are weakly interconnected._
- **Why does `api()` connect `Community 6` to `Community 0`, `Community 1`, `Community 2`, `Community 3`, `Community 7`?**
  _High betweenness centrality (0.155) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `createTeam()` (e.g. with `avatar()` and `badge()`) actually correct?**
  _`createTeam()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.09224318658280922 - nodes in this community are weakly interconnected._
- **Why does `$` connect `Community 4` to `Community 6`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._