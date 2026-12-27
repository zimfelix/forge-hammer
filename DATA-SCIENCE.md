# Data science in 5 minutes: is my friends list getting better?

A case study from the [main project](README.md). How it is built: [Engineering](ENGINEERING.md). Recorded 16 to 22 December 2026, paused since 27 December.

**The question:** a friends list has 140 places. In Forge of Empires you can pay forge points (FP) into a friend's building and get more back. **Which friends are worth their place?**

![Left: the friends list, where I decide. Right: the Stats tab, which shows whether it worked](dev/docs/img/compass-stats.png)

*Left: where I decide. Right: whether it worked.*

```mermaid
flowchart LR
    L["Friends list"] --> M["Net profit<br/>per friend and day"]
    I["Finished investments"] --> M
    M --> C{"Getting better?"}
    C -->|no| D["Look at single friends"]
    D -->|swap| L
```

## What I found

### 1. Small and risky beats large and safe

![FP paid in against net profit by stake size: stakes of 1 to 10 FP are 2% of the money and 57% of the profit](dev/docs/img/ds-stakes.svg)

I expected safe places to matter most. Most of the profit came from tiny stakes on places that nobody overtook.

| | Investments | Paid in | Net profit | Median return |
|---|---|---|---|---|
| **Risky** place | 309 | 6,467 FP | **+69,905 FP** | +1,700% |
| **Safe** place | 218 | 57,972 FP | +39,204 FP | +56% |

**Careful:** 739 small stakes were still running at the end. Their result is missing here.

### 2. The average is useless

![The top 10% of the investments bring 58% of the profit. Mean return +5,356%, median +163%](dev/docs/img/ds-skew.svg)

1 FP that brings back 500 is a return of 49,900%. A few of those lift the mean far away from everything normal, so I use the **median** and show the big hits separately.

### 3. Silent friends must count

![127 friends as dots: 94 with a finished investment, 33 without](dev/docs/img/ds-silent.svg)

**Net profit per friend and day** = profit of the last 24 hours / **all** friends. Counting only the active ones would hide exactly the places worth swapping.

### 4. There is a ceiling

![Net profit per day from 19 to 22 December, 17K to 33K, against an estimated 50K from a late city](dev/docs/img/ds-ceiling.svg)

The number of friends is limited, the production of a city is not. At some point the city wins, and by my estimate a single high building level then costs as much as a week of investing brings in. **Optimising the list pays off early in the game.** That is also why this project is paused.

## From question to chart

```mermaid
flowchart LR
    A["Pareto curve"] -->|"correct, but<br/>what do I do now?"| B["Box plot, matrix,<br/>treemap"]
    B -->|"only a snapshot"| C["One line<br/>per category"]
    C -->|"all close to 0"| D["Bars per day"]
    D -->|"too coarse"| E["Smooth curve<br/>per friend"]
```

![Left: the dropped Pareto curve. Right: the curve that stayed](dev/docs/img/ds-before-after.png)

*Left: dropped on the day it was built. Right: what stayed.*

## Can the numbers be trusted?

| Trap | Fix |
|---|---|
| **Final place:** 1 FP on place 1 looks great until somebody overtakes you | booked only when the place is certain, never estimated |
| **Moving bonus:** my own bonus rises and would change old results | the bonus of that moment is stored |
| **Missing blueprints** in old rows | filled in only where the readings above and below agree. Test on known rows: 383 right, 0 wrong |
| **Rounded zero:** 0.04 per day was shown as 0 | small rates keep two digits |
| **Wrong day after a break** | ❌ **open**, see below |

### Known bug: the wrong day after a break

![Schematic: investments finished on different days of a break all appear on the day of the return](dev/docs/img/eng-date-bug.svg)

After some days away, FP, blueprints and goods all look as if they came in on the day of the return. **Totals are right, the dates are not.** So this page only uses data up to 22 December. The cause: [Engineering](ENGINEERING.md#known-bug-the-wrong-day-after-a-break).

## Limits

* **One player, one world, one week.** A method, not a law of the game
* 53 of the 580 investments are reconstructed. They are left out of the chart by stake size and the table below it
* My own activity and a rising bonus are mixed into the profit per day
* The 50K of a late city and the cost of a high level are my estimates, not measurements

## What I take with me

1. **Decision first, chart last.** The Pareto curve had no decision behind it
2. **"Getting better?" needs a course over time**, never a snapshot
3. **Show outliers as their own group** instead of deleting them
4. **Record early.** A chart can be added later, a missing day cannot
5. **Look for the ceiling.** Knowing when to stop optimising is a result, too

The same works for any list with a long tail, such as customers or subscriptions: value per head over **all** heads.

*The charts are drawn by [`dev/doc-figures.py`](dev/doc-figures.py) from sums. The raw data stay local, because they contain other players' names.*
