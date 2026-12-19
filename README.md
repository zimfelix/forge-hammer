## Forge Hammer
##### A fork of the FoE Helper Browser Extension

Forge Hammer is an extension for the browser game Forge of Empires that displays ingame information in a structured way, gathers some player- and guild-related data over time, and can help out with daily tasks and guild management.

Feel free to add documentation to our wiki, help out with translations via the ingame module or create a pull request after discussing your idea in a ticket.

* [Report a bug](https://github.com/outoftheline/forge-hammer/issues)
* [Submit an idea](https://github.com/outoftheline/forge-hammer/issues)
* [Join our Discord](https://discord.gg/M32xurRsQ9)

[Support us on Ko-Fi](https://ko-fi.com/forgehammer)

## New in this version

Additions of this personal fork (19 December 2026). Everything is only displayed and calculated from data the game sends anyway, plus a quest collection that comes with the extension: no automation, no extra requests.

### FP investments: all your places at a glance

![Contributions tab: filter bar, progress, stake, FP left, profit and state of every investment](dev/docs/img/investments.png)

The original box lists your investments. This version turns it into a tool to work with:

* **Filter and search** by state, mark, player, GB and stake, the sort order is remembered
* **More figures:** what comes back, profit per missing FP, safe or unsafe, activity of the player
* **New:** FP you have not looked at yet are orange until you tick them off, finished GBs appear above the table with their result
* **Marks and notes** per GB, page compass that shows where a GB is in the list of the game

### Friends compass: your friends list, sorted

![Friends compass: friends as dots per page, categories, guild, points and profit per player](dev/docs/img/friends-compass.png)

New box, not part of the original:

* **Categories:** friends, boost group, snipe and unknown, shown as coloured dots per page of the game
* **Activity, guild and points** of every friend, open requests and a log of all changes
* **Return per player:** FP invested, return and profit, so you see which friends are worth it
* **Suggestions** for the snipe category: players you invest in who are not in your guild

### Stats: what your investments earn

![Stats tab with five charts: net bank, total profit, return by stake, profit in percent and spent FP](dev/docs/img/stats.png)

* **Net:** invested FP, safe profit and free FP stacked on top of each other
* **Total profit:** finished GBs plus running ones where your place is safe
* **Return by stake:** what went in and what came back, one band per stake size
* **Profit %:** profit / stake of the last 7 days, +100% = twice as much back
* **Spent:** all FP ever spent
* Filters for period and stake size, total or change per day / week, the levels of your Arc marked in the charts

### My GBs: what your own Great Buildings cost

![My GBs tab with the opened Arc: forecast, cost per level and level over time](dev/docs/img/my-gbs.png)

* **Forecast:** cost of the next 100 levels and what is left for you when every place is taken
* **Cost:** total cost and your own part of every recorded level
* **Level over time**, own share, bonus paid by donors and a ranking of the donors

### Quest guide: which quests are worth keeping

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

### Hotkeys

<img src="dev/docs/img/hotkeys.png" alt="Hotkeys box with four freely assignable shortcuts" width="350">

Collapse, close, reopen or rearrange all boxes with one key, freely assignable. They only act on the boxes of the extension, never on the game.

### Project structure

Your game data is stored in your own browser only, never in this repository. Every installation starts empty.

* `js/web/<module>/`: one folder per feature, e.g. `investment`, `friendscompass`, `questguide`, `hotkeys`. `js/fork/`: backup. `dev/`: development tools and documentation
* `dev/data/` and `js/web/questguide/data/`: generated quest data (about 100,000 lines), not code. Source: [Forge of Empires Wiki on Fandom](https://forgeofempires.fandom.com), CC BY-SA 3.0
* Data flow, storage and changed upstream files: [dev/docs/architecture.md](dev/docs/architecture.md) (German)
