# Engineering deep dive: a live tracker inside someone else's game

How the [main project](README.md) is built, and why it is built that way. The numbers behind the charts have their own page: [Data science deep dive](DATA-SCIENCE.md). As of 21 December 2026.

**The problem behind it:** the game shows the present and forgets the rest. To see what investments really earn, something has to remember, without asking the server for anything and without slowing the game down.

## At a glance

| Topic | What went wrong or was at risk | What was done |
|---|---|---|
| [Live tracking](#1-live-tracking-listen-never-ask) | extra requests are off limits | read along with the game's own traffic |
| [Database](#2-the-database-only-ever-add) | schema changes with real data in it | versions that only add |
| [Performance](#3-performance-collect-always-draw-only-what-is-seen) | the game stuttered | draw only what is seen, with a time budget |
| [Live testing](#4-live-testing-save-reload-look) | reloading by hand after every change | extension and game reload themselves |
| [Data safety](#5-data-safety-never-overwrite-never-delete) | a backup overwrote a good state | several layers, nothing is overwritten |
| [Updates](#6-updates-stay-close-to-the-original) | the original keeps changing | own modules, few contact points |

Short on time? Read this table, the diagrams and [what I learned](#what-i-learned).

## Six days

```mermaid
timeline
    16 Dec : Auto reload : Filters and marks
    17 Dec : Friends compass : Hotkeys : First backup
    18 Dec : Profit tracker : Full backup : First charts
    19 Dec : Fork code moved into modules : Goods and points history
    20 Dec : Blueprints and goods tabs : Draw only what is seen
    21 Dec : Measured and tuned : v2
```

192 commits, 107 of them features and 39 fixes. 19 new modules on top of an existing extension.

| Constraint | What follows from it |
|---|---|
| Display only, no automation | the extension never clicks, pays or sends a game request |
| It runs inside the game's own page | every slow function is a stutter in the game |
| The history cannot be downloaded again | losing the browser data means losing it for good |
| It is a fork | the original keeps moving, and its updates must still fit |

## 1. Live tracking: listen, never ask

**Problem:** the data are on the game server, but extra requests are off limits.

**Decision:** read along. The original extension already hooks into the answers the game receives, and every module subscribes to the ones it needs.

```mermaid
flowchart LR
    S[Game server] -->|answers the game gets anyway| G[Game]
    S -.->|same answers| P[foeproxy.js<br/>reads along]
    P --> M[Modules]
    M --> D[(Browser storage)]
    D --> B[Boxes in the game]
```

| | |
|---|---|
| **Rejected** | asking the server on a timer: complete data, but against the rule of this project |
| **Price** | you only know what you have looked at. A friend's building is as fresh as the last visit |
| **So** | remembered values carry their date, and "safe" is only shown where it is mathematically certain |

## 2. The database: only ever add

**Problem:** a growing history does not fit into `localStorage`, and the schema kept changing while real data were already in it.

**Decision:** a separate IndexedDB database for all histories, with one strict rule: **a new table is a new version, and an old version is never edited.**

```mermaid
flowchart LR
    A["v1<br/>friends, bookings, days"] --> B["v2–v4<br/>scores, building levels"]
    B --> C["v5–v6<br/>wealth, points, blueprints"]
    C --> D["v7–v8<br/>goods and their origin"]
    D --> E["v9<br/>other players' buildings"]
```

Nine versions in a few days, each one only adding tables. Whoever opens the game with an old version is upgraded step by step.

| Choice | Why |
|---|---|
| own database | the original's database stays untouched, so both can change independently |
| nothing is trimmed | today's detail may answer tomorrow's question |
| reconstructed rows are marked | a real row is never overwritten by an estimate |

## 3. Performance: collect always, draw only what is seen

**Problem:** the game began to stutter.

| | |
|---|---|
| **Actual cause** | the browser's main thread: while it computes a layout, the game stands still |
| **Measured** | 960 rows, 41,000 page elements, **250–350 ms** per redraw |

**Decision:** separate collecting from drawing.

```mermaid
flowchart TD
    A[Answer arrives] --> B[Read and process it]
    B --> C{Really changed?}
    C -->|no| X[Do not redraw]
    C -->|yes| D[Store it]
    D --> E{Box visible?}
    E -->|no| F[Mark as outdated]
    E -->|yes| G[Redraw changed rows only]
    F -->|box is opened| H[Draw once]
```

![Left: 50 of 960 rows are laid out without a filter. Right: the fork blocks the browser for about 230 ms per minute, the limit is 300 ms](dev/docs/img/eng-performance.png)

* **50 rows instead of 960** as long as no filter is set. The rest stays in the page, hidden by one CSS rule
* **Each drawing function checks for itself** whether it is visible. Callers cannot forget it
* **A budget instead of a feeling:** a feature that listens to new answers or draws in new ways has to be measured. Above 300 ms of blocking per minute it is not finished

**Careful:** 250–350 ms is per redraw, 230 ms is per minute. Two different measures, so no "x times faster" here.

## 4. Live testing: save, reload, look

**Problem:** the extension only works inside a running game, so every change meant reloading both by hand.

**Decision:** the first commit of the project was not a feature but an auto reload.

```mermaid
sequenceDiagram
    participant D as Developer
    participant F as Stamp file
    participant T as Game tab
    participant E as Extension
    D->>F: reload.sh writes a new stamp
    loop every 1.5 s, only while visible
        T->>E: check
        E->>F: read stamp
    end
    E->>E: stamp changed: reload itself
    E->>T: reload the game tab
```

* It is only active in unpacked extensions and **does nothing in a store version**
* **Changes are bundled.** A reload interrupts the game, so it only happens when there is something to look at
* A separate local probe wraps the module functions and records how long they block the browser. It never ships

**Price:** a person playing finds what looks wrong, but nothing stops old bugs from coming back.

## 5. Data safety: never overwrite, never delete

**Problem:** the history exists once, in one browser. On 18 December the small daily backup file overwrote a good state.

**Decision:** several layers, and none of them replaces an older file.

```mermaid
flowchart LR
    A[(Live data)] -->|every 20 s| B[Mirror of the settings]
    A -->|every 2 h, if changed| C[Full ZIP<br/>new file each time]
    C -->|optional script| D[Documents and iCloud]
    B -->|settings missing| A
    C -->|by hand| A
```

* **The guard:** if more than half of the friend categories or booked investments suddenly disappear, the mirror pauses. Otherwise it would copy the damage over the good state
* **Before every restore** the current state is saved as well
* **Price:** disk space. Old files have to be cleared by hand

## 6. Updates: stay close to the original

**Problem:** the original project keeps developing. The more of its files a fork changes, the harder every update becomes.

**Decision:** new features live in their own folders and are only hooked in.

```mermaid
flowchart TD
    U[Original extension] --> H["Few contact points<br/>module list, manifest, menu"]
    H --> N[19 new modules]
    U --> I[Investments box<br/>changed directly]
    I --> N
```

**How well it worked:** a trial merge with the original on 21 December gave **one conflict**, in the list of modules. 18 existing files are changed, the rest is new.

**The exception:** the investments box was rebuilt heavily and is the most likely place for future conflicts.

## Side experiment: does a script need to look?

A small local simulation of repeating quests, **not the real game**, with moving windows, pop-ups, delayed clicks and lost connections in about a third of the rounds. Two scripts played the same rules:

| Script | Result |
|---|---|
| **blind:** remembers where the buttons were | stuck after 2 of 2,000 rounds, at the first lost connection |
| **checking:** reads the state before every click | 4 × 2,000 rounds, 1 wrong click in total |

**Takeaway:** check the state before every step, not only at the start.

**Limits:** the disturbances are my own guesses, and the checking script reads the state directly instead of from the screen. It says nothing about the real game. An AI agent working from screenshots was stopped after 2 rounds, too few for any result.

## What I learned

**What I would do again**

1. **Build the feedback loop first.** The auto reload came before the first feature and served every one after it
2. **Turn a painful bug into a rule.** "Never overwrite" and "draw only what is seen" both began as problems
3. **Collect early.** A chart can be built later, missing data cannot
4. **Write decisions down.** One short file per module, with the reason, not only the result

**What I would do differently**

1. **Automated tests.** There are none. The calculations for profit and safe places would be the first candidates: clear inputs, clear results
2. **Measure before optimising.** One number per minute from the old version, and section 3 would have a real before and after
3. **Separate modules from day one**, not on day four

**How it was made:** together with an AI coding agent, as the commits show. I set the goals and rules, decided between alternatives and tested in the game. The agent wrote most of the code. The rules it works by are in [AGENTS.md](AGENTS.md) (German).

**Limits:** one developer, one player, one game world, six days. More detail on storage and modules: [dev/docs/architecture.md](dev/docs/architecture.md) (German).
