# Turning Forge of Empires into a Hedge Fund Simulator

v2 · 31 December 2026 · [Download](https://github.com/zimfelix/forge-hammer-personal/archive/refs/tags/fork-v2.zip) · [Install in 1 minute](#installation)

**Finished on 31 December 2026.** The goal was Arc 100. From here on the city beats every trick, so I have stopped playing. Everything stays online, nothing more is planned.

Behind the scenes, 5 minutes each: [Data science](DATA-SCIENCE.md) · [Engineering](ENGINEERING.md)

![A road in four phases, each a cycle of three steps. Snipe, bottleneck: FP. Arc, bottleneck: Arc blueprints. Gold, bottleneck: gold blueprints. City, bottleneck: a reason to go on. The loops grow until Arc 100 after about two weeks and shrink afterwards, while the city grows. Below: the extension reads what the game gets anyway, stores it, analyses it and shows which friends are worth their place](dev/docs/img/phases.svg)

## Power Start

**The result: Arc 100 after about two weeks, one of them inactive, with more than 500,000 FP spent.** Sniping from the very beginning is what paid for it.

![Stats tab on 31 December: net bank 119.2k, total profit +318.9k, profit of the last 7 days +127%, at least 502,426 FP spent](dev/docs/img/arc-100.png)

## Key learnings: from chasing places to choosing friends

| | Then | Now |
|---|---|---|
| **What counts** | a lead in FP, worth almost everything early on | blueprints. FP are the means to get them |
| **After paying in** | watch, follow up, secure the place | pay the right amount once, then leave it alone |
| **Where the profit comes from** | defending places | a strictly managed friends list |
| **Stakes** | large and safe | small and risky, spread over many friends |
| **Friends list** | as many snipes as possible | first snipes, later boosters and gold groups |

**Following up often made it worse.** In 130 cases on place 1 or 2 of a GB more than half full, waiting brought +201 FP on average, securing the place would have cost 1,936 FP. Paying more to climb to a better place lost 102 FP on average (35 cases). Meanwhile, five friends brought in 44% of the sniping profit.

**Small and risky beat large and safe.** 6,467 FP on risky places brought +69,905 FP profit, 57,972 FP on safe ones only +39,204 FP. Stakes of 1 to 10 FP were 2% of the money and 57% of the profit (finished investments only, 739 small stakes were still running).

**A few hits carry everything.** The top 10% of the investments brought 58% of the profit. Nobody knows in advance which ones, so many small stakes beat a few big ones.

**The bottleneck moves.** First FP are missing, then Arc blueprints, then gold blueprints. Whoever keeps collecting FP after that is solving yesterday's problem.

**There is a ceiling.** The friends list ends at 140 places, the production of a city does not. Sniping pays off most early on, later the city wins.

*One player, one world, 7 to 11 days of data. The last two points are partly my own estimate. More in [Data science](DATA-SCIENCE.md).*

## Friends compass: the heart of it all

Friendship is priceless. This box shows the return anyway, in percent.

![Friends compass: friends as dots per page, categories, guild, points and profit per player](dev/docs/img/friends-compass.png)

The game shows you five friends at a time and keeps quiet about what they are good for. The compass shows all of them in one box that does not exist in the original.

**Everybody gets a drawer**

| | Category | Who belongs there |
|---|---|---|
| 🔴 | **Friends** | people you actually like. Profit is optional |
| 🔵 | **Boost group** | you pay for mine, I pay for yours |
| 🟢 | **Snipe** | wonderful people with badly protected Great Buildings |
| 🟣 | **Unknown** | no idea who that is, but they accepted |

Every dot is a friend, every group of five a page in the game. So you know where to click, even if you have forgotten why you are friends.

**The arrows: who started this?**

Did you add them, or did they add you? After 50 friends nobody knows, and asking is awkward. The circled line in the picture above is your whole friends list in one row: whom you asked, who asked you, who is still thinking about it, and how many places are left.

| | Meaning |
|---|---|
| **→ 62** | you asked, they said yes |
| **⧗ 36** | you asked, they are still thinking about it. Some have been thinking for a while |
| **= 98** | all requests you have sent. There is no separate limit for them: sent or received, only the 140 below count |
| **← 10** | they asked you. Enjoy it, it is the smaller number |
| **Σ 108/140** | friends plus open requests: how full your friends list is. 140 is the maximum |

A **←** next to a name shows who came to you. So you always know how many places are left, and whose turn it is to feel needed.

**Sniping: friendship with benefits**

![Friends compass, snipe category: sorted by profit, with stake, return and running investments per player](dev/docs/img/friends-snipe.png)

Sniping means paying just enough FP into somebody else's Great Building to take a place whose reward is worth more than your stake. The owner gets FP, you get the profit, and nobody talks about it.

* **Sorted by profit:** the snipe list starts with your most valuable friends. The nice ones may be further down
* **Σ, % and profit** per player: what you paid, what it returned and what is still running (⧗). In the picture, 2 FP turned into +964. Not bad for a friendship
* **Suggestions:** you invest in somebody who is not in your guild? The compass politely suggests "S?". The decision stays with you
* **Activity:** shows who has not been online for days. Good to know before you invest

**And the paperwork**

* A log of everybody who joined, left or declined you
* Guild, rank and points of every friend

## FP investments: all your places at a glance

![Contributions tab: filter bar, progress, stake, FP left, profit and state of every investment](dev/docs/img/investments.png)

**One click, everything up to date.** Open the Great Buildings list in the Town Hall, and all your investments are updated at once: 409 of them in the picture. No need to visit a single friend.

* **What changed** since you last looked is marked in orange
* **What is finished** appears on top, with the result
* **What every friend brings in** is updated in the friends compass at the same time

The original box lists your investments, too. This version turns the list into a tool to work with:

* **Filter and search** by state, mark, player, GB and stake, the sort order is remembered
* **More figures:** what comes back, profit per missing FP, safe or unsafe, activity of the player
* **Tick off** what you have seen, one by one or all at once. Orange stays until then
* **Marks and notes** per GB, page compass that shows where a GB is in the list of the game

## My GBs: what your own Great Buildings cost

No 20-minute YouTube video needed: one click, and the numbers are your own.

![My GBs tab with the opened Arc: forecast, cost per level and level over time](dev/docs/img/my-gbs.png)

* **Forecast:** cost of the next 100 levels and what is left for you when every place is taken
* **Cost:** total cost and your own part of every recorded level
* **Level over time**, own share, bonus paid by donors and a ranking of the donors

## Stats: what your investments earn

![Stats tab with five charts: net bank, total profit, return by stake, profit in percent and spent FP](dev/docs/img/stats.png)

* **Net:** invested FP, safe profit and free FP stacked on top of each other
* **Total profit:** finished GBs plus running ones where your place is safe
* **Return by stake:** what went in and what came back, one band per stake size
* **Profit %:** profit / stake of the last 7 days, +100% = twice as much back
* **Spent:** all FP ever spent
* Filters for period and stake size, total or change per day / week, the levels of your Arc marked in the charts

## Quest guide: which quests are worth keeping

<img src="dev/docs/img/quests.png" alt="Recurring Quests box with the next main quests, possible side quests, the prepare list and the quest list of the age" width="300">

Extends the existing box "Recurring Quests":

| | Original | This version |
|---|---|---|
| **Recurring quests** | list with tasks, diamonds already received or not | also the number of aborts until the next open one, tries and hit rate |
| **Main quests** | – | your position and the next 5 in their fixed order |
| **Side and bonus quests** | – | possible ones of your age with their rewards, diamonds first |
| **Prepare** | – | what to produce or collect early for coming quests |
| **Quest list of the age** | – | filters for diamonds, dice and side quests |

* Rewards include your own quest boost (Château Frontenac) when it is known
* What the game shows comes first. Hidden rewards and the order come from the wiki and can be outdated, the 7% chance of diamonds is not official
* **Where it is:** code in `js/web/questguide/`, quest data in `js/web/questguide/data/`, built by `dev/quest-data.py`. The original module `js/web/recurring-quests/` is unchanged

## Hotkeys

<img src="dev/docs/img/hotkeys.png" alt="Hotkeys box with four freely assignable shortcuts" width="350">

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
│  │  ├─ fpspent/             all FP ever spent                  new
│  │  ├─ online/              time online                        new
│  │  ├─ gbhistory/           log of finished GBs                new
│  │  ├─ opengbs/             open GBs in the GB calculator      new
│  │  ├─ nosnipe/             players who don't want sniping     new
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
* Data flow, storage and changed upstream files: [dev/docs/architecture.md](dev/docs/architecture.md) (German)

## Based on Forge Hammer

This is a personal fork of [Forge Hammer](https://github.com/outoftheline/forge-hammer), itself a fork of the FoE Helper, licensed under the [AGPL](LICENSE.md). The foundation is their work: [support them on Ko-Fi](https://ko-fi.com/forgehammer). Problems with the features above are not theirs, so please do not report them there.

Everything is only displayed and calculated from data the game sends anyway, plus a quest collection that comes with the extension: no automation, no extra requests.
