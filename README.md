## Forge Hammer
##### A fork of the FoE Helper Browser Extension

Forge Hammer is an extension for the browser game Forge of Empires that displays ingame information in a structured way, gathers some player- and guild-related data over time, and can help out with daily tasks and guild management.

Feel free to add documentation to our wiki, help out with translations via the ingame module or create a pull request after discussing your idea in a ticket.

* [Report a bug](https://github.com/outoftheline/forge-hammer/issues)
* [Submit an idea](https://github.com/outoftheline/forge-hammer/issues)
* [Join our Discord](https://discord.gg/M32xurRsQ9)

[Support us on Ko-Fi](https://ko-fi.com/forgehammer)

## New in this version

Additions of this personal fork (19 December 2026). Everything is only displayed and calculated from data the game sends anyway: no automation, no extra requests.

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
