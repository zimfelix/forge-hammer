# Engineering in 5 minutes: a live tracker inside someone else's game

How the [main project](README.md) is built, and why. What the numbers say: [Data science](DATA-SCIENCE.md). As of 27 December 2026, paused.

**The problem:** the game shows the present and forgets the rest. Something has to remember, **without asking the server** and **without slowing the game down**.

```mermaid
flowchart LR
    S["Game server"] -->|"answers the game<br/>gets anyway"| G["Game"]
    S -.->|"same answers"| P["foeproxy.js<br/>reads along"]
    P --> M["19 new modules"]
    M --> D[("Browser storage")]
    D --> B["Boxes in the game"]
    D --> Z["Backup ZIP"]
```

| In numbers | |
|---|---|
| Time | 16 to 22 December 2026 |
| Commits | 230, of them 122 features and 55 fixes |
| Code | 19 new modules, 18 changed files of the original |
| Requests the new modules send to the game | 0 |

## Six decisions

| | Problem | Decision | Price |
|---|---|---|---|
| [1](#1-listen-never-ask) | extra requests are off limits | read along | only as fresh as the last look |
| [2](#2-the-database-only-grows) | the schema changes with real data in it | versions only add | nothing is cleaned up |
| [3](#3-collect-always-draw-only-what-is-seen) | the game stuttered | draw only what is visible | every view has to check itself |
| [4](#4-save-reload-look) | reloading by hand after every change | automatic reload | no automated tests |
| [5](#5-never-overwrite-a-backup) | a backup replaced a good state | a new file each time | disk space |
| [6](#6-stay-close-to-the-original) | the original keeps changing | own folders | one large exception |

### 1. Listen, never ask

The original extension already reads the answers the game receives. Every module subscribes to the ones it needs. Old values carry their date, and "safe" is only shown where it is mathematically certain.

### 2. The database only grows

```mermaid
flowchart LR
    A["v1<br/>friends, bookings"] --> B["v2–v4<br/>scores, levels"] --> C["v5–v6<br/>wealth, blueprints"] --> D["v7–v8<br/>goods"] --> E["v9<br/>other buildings"]
```

A new table is a new version, and an old version is never edited. So every older state can be upgraded step by step. Reconstructed rows are marked and never replace recorded ones.

### 3. Collect always, draw only what is seen

One redraw of 960 rows blocked the game for **250–350 ms**.

```mermaid
flowchart LR
    A["Answer"] --> C{"Changed?"}
    C -->|no| X["Do nothing"]
    C -->|yes| D["Store"] --> E{"Visible?"}
    E -->|yes| G["Draw"]
    E -->|no| F["Mark as outdated"] -->|"box opens"| G
```

![Left: 50 of 960 rows are laid out. Right: about 230 ms of blocking per minute, the limit is 300 ms](dev/docs/img/eng-performance.png)

**A budget instead of a feeling:** above 300 ms of blocking per minute, a feature is not finished. The two numbers measure different things (per redraw, per minute), so there is no "x times faster" here.

### 4. Save, reload, look

```mermaid
flowchart LR
    A["Change code"] --> B["reload.sh<br/>new stamp"] --> C["Extension sees it<br/>within 1.5 s"] --> D["Extension and<br/>game tab reload"] --> E["Look in the game"] --> A
```

This was the first commit of the project, before any feature. It does nothing in a store version.

### 5. Never overwrite a backup

```mermaid
flowchart LR
    A[("Live data")] -->|"every 20 s"| B["Mirror of the settings"]
    A -->|"every 2 h, if changed"| C["Full ZIP, new file"]
    C --> D["Copy in Documents<br/>and iCloud"]
    B -.->|"settings missing"| A
    C -.->|"by hand"| A
```

If more than half of the friend categories or bookings suddenly disappear, the mirror pauses. Otherwise it would copy the damage.

### 6. Stay close to the original

```mermaid
flowchart LR
    U["Original"] --> H["Few contact points<br/>module list, manifest, menu"] --> N["19 new modules"]
    U --> I["Investments box<br/>changed directly"] --> N
```

A trial merge on 27 December gave **one conflict**, in the module list. The investments box is the exception and the most likely place for more.

## Known bug: the wrong day after a break

![Schematic: investments finished on different days of a break all appear on the day of the return](dev/docs/img/eng-date-bug.svg)

An investment with a safe place is booked as soon as it is missing from the list. If the event with the real date has not been read yet, it gets the **current time**, and a booking never changes afterwards.

```mermaid
sequenceDiagram
    participant G as Game
    participant T as Tracker
    Note over G: 23 Dec: building levels up, nobody is looking
    G->>T: 27 Dec: list without this building
    T->>T: safe place, book it with "now" = 27 Dec
    G->>T: event list: it was 23 Dec
    T->>T: already booked, date ignored
```

| | After a break |
|---|---|
| Safe places (FP, blueprints) | ❌ day of the return, even after paging through the events |
| Risky places | ✅ they wait for the event and get its date |
| Goods and blueprint stock | ❌ only the new stock is known, so the change is one jump. On 27 December: +11,216 goods at once |
| Totals | ✅ right |

**Idea for the fix:** keep amounts fixed, but let a later event correct the **date**. Where no event exists, show the change as "sometime during the break" instead of on one day. Reproduced with the real booking code, not fixed yet.

## Side experiment: does a script need to look?

A small local simulation of repeating quests, **not the real game**, with moving windows, delayed clicks and lost connections.

| Script | Result |
|---|---|
| **blind:** remembers where the buttons were | stuck after 2 of 2,000 rounds |
| **checking:** reads the state before every click | 4 × 2,000 rounds, 1 wrong click in total |

**Takeaway:** check the state before every step. The disturbances were my own guesses, so this says nothing about the real game.

## What I learned

| Again | Differently |
|---|---|
| **Feedback loop first.** Auto reload served every feature after it | **Automated tests**, first for profit, safe places and dates. A test with a break in it could have caught the bug above |
| **Turn a painful bug into a rule** | **Test absence**, not only active play |
| **Collect early** | **Measure before optimising**, to have a real before and after |
| **Write decisions down**, with the reason | **Separate modules from day one** |

**How it was made:** with an AI coding agent. I set the goals and rules, chose between alternatives and tested in the game. The agent wrote most of the code. Its rules are in [AGENTS.md](AGENTS.md), more detail in [architecture.md](dev/docs/architecture.md) (both German).

**Limits:** one developer, one player, one game world.
