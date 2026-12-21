# Turning Forge of Empires into a Hedge Fund Simulator

v2 · 21 December 2026 · [Download](https://github.com/zimfelix/forge-hammer-personal/archive/refs/tags/fork-v2.zip) · [Install in 1 minute](#installation) · [Data science deep dive](DATA-SCIENCE.md)

![Investments box with 1087 of 1087 investments, circled, above the list of the game with page 1 of 109, circled](dev/docs/img/tracking-1087.png)

**1,087 running investments, more than 200 of them in Arcs, all tracked at the same time.** The game spreads them over 109 pages. Here it is one box, and whatever is new stays orange until you have seen it.

## The heart of it all: your investments watch themselves

You put FP into a thousand Great Buildings. Then the waiting starts: who paid in, who is about to overtake you, what is finished? The game shows you a list and wishes you luck.

This box watches all of it. **You only decide.**

![Progress bars, zoomed in: the orange part is the FP added since the last look](dev/docs/img/new-fp-zoom.png)

**Orange is new.** It is the FP that came in since your last look. No orange, no reason to look.

![Contributions tab with the button New: only the GBs that changed](dev/docs/img/investments-new.png)

* **One click, everything up to date:** open the Great Buildings list in the Town Hall, and all your investments are updated at once. No need to visit a single friend
* **"New" shows only what changed.** Tick it off and it turns pale. Orange stays until you have seen it, not until some timer runs out
* **Finished GBs come in live** while the game is open. Were you away? Page through the event list once, and the rest follows
* **#** is the page and row in the list of the game, so you find the building right away

**What is finished appears on top**, with reward, profit and blueprints:

![A finished GB above the table with reward, profit and blueprints](dev/docs/img/investments-finished.png)

Trust is good, a log is better: final place and outcome of everything that finished in the last 3 days. If the final place is unknown, it says "?". Nothing is guessed.

![Log of the finished GBs with place, outcome and profit](dev/docs/img/finished-log.png)

## Sniping: friendship with benefits

Sniping means paying just enough FP into somebody else's Great Building to take a place whose reward is worth more than your stake. The owner gets FP, you get the profit, and nobody talks about it.

![Investments box, the opened GB and the GB calculator side by side](dev/docs/img/snipe-workflow.png)

```text
orange in the list ──► open the GB ──► calculator: worth it? ──► you pay ──► tick it off
```

In the picture: place 1 returns **265 FP**. Another **181** make it **safe**, so nobody can take it any more. That is **+84**, or **+46%**. The two FP from before were the entrance fee.

* **Safe:** what is still missing until nobody can overtake you
* **+/-** and **%:** what is left for you, **Σ** includes what you had already paid
* **The snipe list** in the friends compass starts with your most valuable friends. The nice ones may be further down
* **Suggestions:** you invest in somebody who is not in your guild? The compass politely suggests "S?". The decision stays with you

## The Arc: collecting blueprints on purpose

Pick your favourite buildings once with **◆**. They turn blue and come first in "New" and in the finished GBs. The Arc is set from the start, for reasons every Arc owner will explain to you without being asked.

![Search for "arc": all investments in Arcs, with stake, reward and blueprints](dev/docs/img/arc-search.png)

The **BP** tab knows the goal: how many blueprints you have, how many you need for the level you want, and how fast it is going.

![BP tab: blueprints and goals for three Great Buildings, bronze and gold in total](dev/docs/img/blueprints.png)

The Arc in the picture went from 36 to 153 blueprints in five days of playing. The days before the recording started are reconstructed.

## Friends compass: who is worth the place?

Friendship is priceless. This box shows the return anyway, in percent.

![Friends compass with an opened row: points over 3, 7 and 30 days](dev/docs/img/compass-curves.png)

The game shows you five friends at a time and keeps quiet about what they are good for. The compass shows all of them, and everybody gets a drawer:

| | Category | Who belongs there |
|---|---|---|
| 🔴 | **Friends** | people you actually like. Profit is optional |
| 🔵 | **Boost group** | you pay for mine, I pay for yours |
| 🟢 | **Snipe** | wonderful people with badly protected Great Buildings |
| 🟣 | **Unknown** | no idea who that is, but they accepted |

* **Σ, %, profit and blueprints** per friend, **⧗** is what is still running and already safe
* **Activity** and point gain of the last days. A click on a friend opens the curves for 3, 7 and 30 days. They fill up while you play
* **A log** of everybody who joined, left or declined you

![Friends compass with the snipe list and the Stats tab side by side in the game](dev/docs/img/compass-stats.png)

**The arrows: who started this?** After 50 friends nobody knows, and asking is awkward. The line at the top right does:

| | Meaning |
|---|---|
| **→ 105** | you asked, they said yes |
| **← 14** | they asked you. Enjoy it, it is the smaller number |
| **⧗ 19** | you asked, they are still thinking about it. Some have been thinking for a while |
| **Σ 138/140** | friends plus open requests: how full your list is. 140 is the maximum |

## Stats: what your investments earn

![Stats tab with five charts: net, total profit, friends, outcome and spent FP](dev/docs/img/stats-v2.png)

| Chart | The question behind it |
|---|---|
| **Net** | what do I own: free FP, running stakes, safe profit |
| **Total profit** | is it growing, and how much comes back in percent. +100% = twice as much back |
| **Friends** | is my friends list getting better? Net profit per friend and day |
| **Outcome** | what do risky places earn compared with safe ones |
| **Spent** | all FP ever spent. Not for the faint of heart |

Switch between FP, blueprints and gold blueprints. How the Friends chart came to be, and which charts did not survive: **[Data science deep dive](DATA-SCIENCE.md)**.

## Goods: what is missing, and where it came from

![Goods tab: missing goods per age, goods for blueprint exchanges, origin and stock over time](dev/docs/img/goods.png)

* **Up to the age you want:** what the research still needs, good by good
* **Blueprint exchange:** the goods it takes to swap your way to a level
* **Origin:** trade, production, battles, quests and research, each with its net amount

## My GBs: what your own Great Buildings cost

No 20-minute YouTube video needed: one click, and the numbers are your own.

![My GBs tab with the opened Arc: forecast, effects and gold effects](dev/docs/img/my-gbs-v2.png)

* **Forecast:** cost of the coming levels and what is left for you when every place is taken
* **Own share, bonus and donors** of every building, with a ranking of the donors
* **Effects and gold** use values from the [FoE Bible](https://www.gdz.bplaced.net/). They have no free license, so these two charts stay empty in the download

## Quest guide: which quests are worth keeping

<img src="dev/docs/img/quests-v2.png" alt="Recurring Quests box with the next main quests, the lookahead and the diamonds ahead" width="300">

* **Main quests:** your position and the next ones in order
* **Lookahead:** what to produce or collect early
* **Diamonds ahead:** which quests are worth keeping, and which ones can go
* **Recurring quests:** aborts until the next open one, tries and hit rate

What the game shows comes first. Hidden rewards and the order come from the wiki and can be outdated.

## Hotkeys

<img src="dev/docs/img/hotkeys-v2.png" alt="Hotkeys box with freely assignable shortcuts" width="420">

<img src="dev/docs/img/quote.svg" width="760" alt="“Given the opportunity, players will optimize the fun out of a game.” Soren Johnson, designer of Civilization 4">

*Whether this applies here, let the reader judge.*

## Installation

For Chrome, Brave, Edge and other Chromium browsers on a computer. Not for Firefox or Safari. Live tested on a Mac with Brave, not yet on Windows.

1. [Download the ZIP](https://github.com/zimfelix/forge-hammer-personal/archive/refs/tags/fork-v2.zip) and unpack it into a folder that stays where it is
2. Open `chrome://extensions` and switch on **Developer mode**
3. Click **Load unpacked** and choose the folder that contains `manifest.json`
4. Switch off the original Forge Hammer if you have it: only one of them may run
5. Reload the game. The boxes fill up while you play, e.g. when you open the list of Great Buildings in the Town Hall

**Good to know:** when something has changed, a backup of your data is saved every 2 hours to `Downloads/ForgeHammer-Backup/`. It stays on your computer. There are no automatic updates: for a new version replace the files in the same folder and click the reload arrow in `chrome://extensions`.

## Project structure

Your game data is stored in your own browser only, never in this repository. Every installation starts empty, and every game world has its own storage. v2 is only made for and tested with one world. Two accounts on the same world need two browser profiles, otherwise their data gets mixed.

**How the data flows**

```text
Forge of Empires server
   │  answers the game gets anyway
   ▼
js/foeproxy.js ───► js/web/<module>/ ───► boxes in the game
   reads along            │
                          ▼
                your browser only
                ├─ localStorage   settings, friends, marks
                └─ IndexedDB      investments, history
                          │  every 2 hours, if something changed
                          ▼
                Downloads/ForgeHammer-Backup/
```

**Where to find what**

```text
forge-hammer-personal/
├─ js/
│  ├─ web/                    one folder per module
│  │  ├─ friendscompass/      friends compass                    new
│  │  ├─ profittracker/       return per friend                  new
│  │  ├─ playertrace/         estimated activity of strangers    new
│  │  ├─ investment/          investments box                    extended
│  │  ├─ investnews/          what changed, ticking off          new
│  │  ├─ investview/          filter, marks, sorting             new
│  │  ├─ investstats/         Stats tab                          new
│  │  ├─ investchart/         charts                             new
│  │  ├─ investdepth/         BP and Goods tabs                  new
│  │  ├─ gbhistory/           log of finished GBs                new
│  │  ├─ opengbs/             open GBs of other players          new
│  │  ├─ fpspent/             all FP ever spent                  new
│  │  ├─ gblevels/            My GBs tab                         new
│  │  ├─ tracking/            history database                   new
│  │  ├─ questguide/          quest guide and its data           new
│  │  ├─ hotkeys/ boxlayout/ autofold/    handling of the boxes  new
│  │  ├─ backup/ fullbackup/  backup in the game                 new
│  │  └─ …                    all other modules: original
│  ├─ fork/                   backup, extension side             new
│  └─ internal.json           which modules load, in which order
├─ dev/
│  ├─ docs/                   one file per module (German)
│  ├─ data/                   raw quest data, generated
│  └─ quest-data.py           builds the quest data
└─ manifest.json              entry point of the extension
```

* `dev/data/` and `js/web/questguide/data/`: generated quest data (about 100,000 lines), not code. Source: [Forge of Empires Wiki on Fandom](https://forgeofempires.fandom.com), CC BY-SA 3.0
* How the statistics were made: [DATA-SCIENCE.md](DATA-SCIENCE.md)
* Data flow, storage and changed upstream files: [dev/docs/architecture.md](dev/docs/architecture.md) (German)

## Based on Forge Hammer

This is a personal fork of [Forge Hammer](https://github.com/outoftheline/forge-hammer), itself a fork of the FoE Helper, licensed under the [AGPL](LICENSE.md). The foundation is their work: [support them on Ko-Fi](https://ko-fi.com/forgehammer). Please report problems with the features above here, not there.

Everything is only displayed and calculated from data the game sends anyway, plus a quest collection that comes with the extension: no automation, no extra requests.
