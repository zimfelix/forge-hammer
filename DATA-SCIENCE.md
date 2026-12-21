# Data science deep dive: is my friends list getting better?

A case study from the [main project](README.md). Less fun, more numbers. As of 21 December 2026.

**The decision behind it:** a friends list has 140 places. Which friends are worth theirs, and does swapping them help?

```text
question ──► decision ──► metric ──► what do the data allow? ──► only then: the chart
```

## The data

| | |
|---|---|
| **Source** | what the game sends anyway, recorded while playing. No extra requests |
| **Main table** | one row per finished investment: friend, building, level, stake, reward, blueprints |
| **Size** | 348 finished investments, one player, one world |
| **Period** | recorded since 16 December 2026, so only a few days |

**What is not measured but reconstructed**

* Recording became complete on 18 December, 22:00. Earlier values are partly rebuilt from the event list and from backups
* For 53 investments from before the tracker, player, building and place are exact. The stake is an estimate for 41 of them
* Blueprints are exact since 20 December. Before that they follow from the final place, or a safe lower bound is used
* The time an investment was *paid in* is often unknown, only when it was last seen

Reconstructed rows are marked in the database, and recorded rows are never overwritten by them. In the Stats charts both look the same, so read the first days with care.

## What the data say

| Finding | Number | Consequence |
|---|---|---|
| Very uneven | the top 10% of the investments bring 56% of the profit | averages mislead |
| Mean and median are worlds apart | return: mean +6,527%, median +171% | report the median, show outliers separately |
| Two businesses in one | lucky hits on risky places: 1,000 FP in, +43,000 net. Safe places: 21,000 FP in, +15,000 net | never mix them in one figure |
| A few friends carry the list | top 5 = 44% of the snipe profit | 41 of 109 snipe friends had brought nothing yet |
| One category loses | boost group, risky places: median −72%, −1,163 FP in total | the only clearly negative group |

## The metric

**Net profit per friend and day** = (rewards − stakes of the investments finished in the last 24 hours) / all friends at that time

| Choice | Why | Rejected |
|---|---|---|
| all friends in the denominator | the friends without any profit are the ones to swap | active friends only: hides exactly those |
| mean per friend | on most days more than half of the friends bring nothing, so the median is almost always 0 | median, kept for single investments |
| a rate | shows whether things get better | a running total: rises almost always, it measures time |
| FP, not percent | tiny stakes produce absurd percentages | return in percent |

## The charts that did not survive

![Left: the Pareto curve that was dropped. Right: net profit per friend and day](dev/docs/img/ds-before-after.png)

*Left: the Pareto curve, built and dropped on the same day. Right: what is in the game now.*

| Attempt | Why it went |
|---|---|
| Return by stake size | always looked the same, answered nothing new |
| Pareto curve ("top 20% bring 78%") | correct, but abstract. It does not say what to do |
| Box plot, portfolio matrix, treemap | snapshots. They cannot show whether something improves |
| One line per category | four lines on 150 pixels, all close to 0 |
| Bars per day | too coarse to see a change in the list |
| **Smoothed curve per friend, last 24 hours** | **stayed.** The dashed line shows safe places only, without the lucky hits |

## Result

On 21 December: between **+160 and +200 FP** and about **4 blueprints** per friend and day.

**Limits**

* A few days, one player. This shows a method, not a law of the game
* My own activity is mixed in: on a lazy day the curve falls, and the friends are not to blame
* A few large hits move the curve a lot
* A shorter list raises the value per friend without any extra profit

## What I would do again

1. **Settle the decision before the chart.** The Pareto curve was built without one, and it showed
2. **Try drafts in their real size with real data.** Many ideas die at 150 pixels, and that is cheap
3. **For "is it getting better?", show a course over time**, never a snapshot
4. **Keep outliers visible as their own group** instead of filtering them away

The same approach fits any list with a long tail: customers, sales areas, subscriptions. Value per head and day over *all* heads, including the silent ones.

Raw data and analysis scripts stay local, because they contain other players' names.
