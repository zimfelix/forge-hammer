/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: charts of the statistics tab (investstats). Two sources:
 *  - bookings: finished investments with their time
 *  - states:   free FP, running investments and their safe profit, one per half hour (before 19.12.2026 one per day), the
 *              last point is the current state. net = all together = Σ of the top bar
 * Every value has a level at any time. "Total" draws these levels on a limited number of steps that grow with the recorded
 * time (hours, days, weeks, months), "day" / "week" draw how much the level has changed in each of them. All panels share
 * the same times, so the line under the mouse shows the same moment everywhere.
 * Values of different kinds never share an axis (totals that only grow would flatten the stock): every kind gets a panel
 * of its own, side by side.
 */

let InvestChart = {

	// fixed colour per value, order checked for colour blindness on the dark box (also used by gblevels)
	Colors: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
	Rest: '#8f8a85',
	// top edge of the net bank: the dark green that the line between purple and green has on the screen, its own colour vanishes on the background
	TopEdge: '#22503f',
	// the order of the figures above the chart, color = fixed place in Colors, sized = can be split by stake size,
	// panel = drawn and switched together with that value, hidden = no figure, long = the figure has the name in full, rate = the total is drawn as what was added
	// in each step (bars)
	Metrics: {
		// now, same as in the top bar: one panel with free, running and safe profit on top of each other = Σ
		net: { kind: 'bank', color: 4, state: true },
		openFp: { kind: 'bank', panel: 'net', color: 3, state: true, sized: true, hidden: true },
		// since 20.12.2026 (wish of the user) the running FP are split; both count in Σ since 21.12.2026 (wish of the user: Σ fell
		// with every FP paid into an unsafe place), the unsafe ones only with the own FP, never with a reward
		openSafeFp: { kind: 'bank', panel: 'net', color: 0, state: true, sized: true, hidden: true },
		openUnsafeFp: { kind: 'bank', panel: 'net', color: 3, state: true, sized: true, hidden: true },
		openSafeProfit: { kind: 'bank', panel: 'net', color: 6, state: true, sized: true, signed: true, hidden: true },
		free: { kind: 'bank', panel: 'net', color: 2, state: true, hidden: true },
		// made so far: finished investments and the running ones with a safe place. Both count the same investments
		profit: { kind: 'flow', color: 0, sized: true, signed: true },
		// a strip below the profit, same time axis (group); its figure shares the one of the profit (21.12.2026)
		percent: { kind: 'pct', group: 'flow', color: 5, sized: true, signed: true, hidden: true },
		// friends worth their slot (Worth, 30.12.2026), its own panel and figure
		friends: { kind: 'friends', hex: '#0aac23' },
		// how the finished ones ended, without time (Out): unsafe with profit / all unsafe
		out: { kind: 'out', color: 5, sized: true },
		// everything ever spent (fpspent)
		spent: { kind: 'spent', color: 2, state: true, rate: true }
	},
	// values that add up finished and safe investments: [part of the recorded state, part of InvestStats.Sum]
	Made: { profit: ['openSafeProfit', 'profit'] },
	Kinds: ['bank', 'flow', 'spent'],
	// how the finished ones ended, by the state when they were last seen
	// open = running unsafe ones, their outcome is not known yet
	Outs: [{ key: 'open', color: '#d28e05', open: true }, { key: 'unsafe', color: '#0aac23' }, { key: 'safe', color: '#338ced' }],
	// the tooltip of a band splits it by stake: up to OutSplit FP and above, as small bars (wish of the user, 21.12.2026:
	// "return by stake" in a minimal form, like the bars in the tooltip of the net bank, not as more bands)
	OutSplit: 50,
	// outcome: 'now' = the bands, 'time' = profit of both over time (FlowTimeData), 'then' = profit per day at the start against
	// now (ThenData, 30.12.2026). Never stored, Reset puts it back
	FlowViews: ['now', 'time', 'then'],
	FlowView: 'now',
	// length of both periods that are compared
	ThenDays: 2,
	// friends panel (30.12.2026): who is worth his slot (Worth). A friend is if one of the criteria that count reaches its
	// minimum per week; the player chooses them, on = standard, steps = minimums a click goes through
	WorthKey: 'InvestFriends',
	WorthKinds: ['swap', 'test', 'keep'],
	WorthColors: { keep: '#0aac23', test: '#8f8a85', swap: '#eb6263' },
	WorthRules: { fp: { on: true, min: 200, steps: [100, 200, 500, 1000] }, bp: { on: true, min: 10, steps: [5, 10, 20, 40] }, gb: { on: false, min: 3, steps: [2, 3, 5, 8] } },
	// always the same boost (%), values of the last WorthWindow; judged from WorthMin finished ones and one week on
	WorthBoost: 80,
	WorthWindow: 30 * 86400000,
	WorthMin: 3,
	WorthBars: 14,
	// open list (swap / test / keep), what the panel was drawn from
	WorthOpen: null,
	WorthFrom: null,
	Strip: { weight: 0.4 },
	// room above the highest and below the lowest value of every curve, share of the range
	Room: 0.08,
	// Day / Week removed 20.12.2026 (wish of the user: the period buttons show the same, both were faulty)
	Modes: ['sum'],
	// steps of the total: the first one that needs no more than MaxSteps points. 6 h and 12 h and MaxSteps 45 instead of 30
	// since 20.12.2026 (wish of the user): the bars may get thinner for a while instead of jumping from 4 h to 8 h soon
	Steps: [[1, 'hour'], [2, 'hour'], [4, 'hour'], [6, 'hour'], [8, 'hour'], [12, 'hour'], [1, 'day'], [2, 'day'], [4, 'day'], [1, 'week'], [2, 'week'], [1, 'month'], [2, 'month'], [3, 'month']],
	MaxSteps: 45,
	// the spent FP are written in full so they are seen growing (wish of the user, 21.12.2026), short only from here on
	SpentFull: 1e7,
	// more days / weeks than this are a line, the bars would be too thin
	MaxBars: 45,
	// the return is always the one of the last days, a single finished investment says nothing yet
	ReturnDays: 7,
	ReturnMin: 2,
	// Recorded completely since then. Everything older is partly reconstructed or estimated (Estimate, bookings with est) and the
	// return is smoothed (Smooth). It is drawn like recorded data on purpose, see dev/docs/investstats.md.
	LiveSince: +new Date(2026, 11, 18, 22),
	SmoothTime: 12 * 3600000,

	Charts: [],
	// recorded states, loaded with every refresh
	Rows: [],
	// data of the drawn chart and the time under the mouse (since 20.12.2026 a time, not an index: the net bank has its own axis)
	Data: null,
	Active: null,
	// the net bank shows only the last days and moves along (wish of the user, 20.12.2026, chart setting netDays): old states
	// squeezed the recent changes into a thin strip. A shorter period of the chart wins. Since 20.12.2026 evening (wish of the
	// user) 2 days in steps of 1 h, the steps of MaxSteps would give 2 h there. Switch in its head since 28.12.2026: 2 / 7 days /
	// all (0 = the period of the chart)
	NetDays: [2, 7, 0],
	NetSteps: { 2: [1, 'hour'] },
	// how many steps wide the state of now is drawn there: one to rise or fall, one to stay
	NetNow: 2,
	Observer: null,
	// view of the button: { kind, chart, views: [{ key, points, active }] }, one view per line, pinned = stays open until the next click
	Open: null,
	// the small view that stays open: 'inv', a key of OwnViews or false
	Pinned: false,
	// own points and battles (tracking, table own), blueprints (bookings) and goods (stats), oldest first, one value per row
	Own: [],
	// small views of the buttons: own points, won battles, blueprints and goods over time
	// invDone / invOpen: number of finished and of running investments, two lines in one chart (InvViews, 21.12.2026)
	// depth: shown in the tab "Depth" (investdepth) instead of a button here (19.12.2026)
	OwnViews: { score: { color: 4 }, battles: { color: 7 }, bp: { color: 6, depth: true }, goods: { color: 3, depth: true }, invDone: { color: 1, inv: true }, invOpen: { color: 0, inv: true } },
	InvViews: ['invDone', 'invOpen'],
	OpenTimer: null,
	OpenDelay: 500,
	CloseDelay: 250,
	Timer: null,


	// net: view of the net bank, 'share' (100 %) or 'fp' (stacked FP); netDays: its own window in days, 0 = the period of the
	// chart. net is switched in the gear (20.12.2026), netDays in the head of the panel (28.12.2026)
	Defaults: { metrics: ['net', 'profit', 'percent', 'friends', 'out', 'spent'], mode: 'sum', arc: true, design: 11, net: 'fp', netDays: 2 },


	Color: (metric) => InvestChart.Metrics[metric].hex || InvestChart.Colors[InvestChart.Metrics[metric].color],
	Label: (metric) => FH.t('Boxes.InvestChart.Metric.' + metric),
	HeadNames: ['profit', 'percent'],
	// pale: the chosen stake size does not apply to this value
	Pale: (metric, s) => s.size >= 0 && !InvestChart.Metrics[metric].sized,


	/**
	 * A level or, with change, the difference to the day / week before (return: percentage points).
	 */
	Text: (value, metric, change) => {
		if (value === null || value === undefined) return '–';
		if (typeof value === 'string') return value;
		if (metric === 'percent') return InvestStats.Signed(value) + (change ? ' ' + FH.t('Boxes.InvestChart.Points') : '%');
		if (change || InvestChart.Metrics[metric].signed) return InvestStats.Signed(value);
		return (metric === 'spent' ? '≥ ' : '') + InvestStats.Num(value);
	},


	/**
	 * Start of the bucket a time belongs to.
	 */
	Bucket: (time, mode) => +moment(time).startOf(mode === 'week' ? 'isoWeek' : 'day'),


	/**
	 * Start of the chosen period, whole days / weeks if those are shown.
	 */
	From: (s) => {
		let from = s.days ? Date.now() - s.days * InvestStats.Day : 0;
		return from && s.chart.mode !== 'sum' ? InvestChart.Bucket(from, s.chart.mode) : from;
	},


	/**
	 * Points in time of the chart: { xs, ends, days }. Total: ends of the steps and now; otherwise the start of every day / week
	 * without a gap. ends = until when a point counts.
	 */
	Axis: (start, mode, fixed) => {
		let now = Date.now(), xs = [];
		if (mode !== 'sum') {
			for (let m = moment(InvestChart.Bucket(start, mode)); +m <= now; m.add(1, mode)) xs.push(+m);
			return { xs: xs, ends: xs.map((x, i) => (xs[i + 1] ?? now + 1) - 1), days: true };
		}
		let length = ([n, unit]) => +moment.duration(n, unit),
			step = fixed || InvestChart.Steps.find(x => (now - start) / length(x) <= InvestChart.MaxSteps) || InvestChart.Steps.at(-1),
			m = moment(start).startOf(step[1] === 'week' ? 'isoWeek' : step[1]);
		xs.push(start);
		while (+m.add(step[0], step[1]) < now) if (+m > start) xs.push(+m);
		// the last step stays even when it is tiny (20.12.2026): taking it away made the last bar jump between merged and not
		xs.push(now);
		return { xs: xs, ends: xs, days: step[1] !== 'hour', step: step };
	},


	/**
	 * Where the bars stand: the running step is drawn up to its end, so the last bar is as wide as the others (wish of the
	 * user, 21.12.2026). Only the drawing, its time and value stay the ones of now.
	 */
	BarPlaces: (axis) => axis.step && axis.xs.length > 1 ? axis.xs.slice(0, -1).concat(+moment(axis.xs.at(-2)).add(...axis.step)) : axis.xs,


	/**
	 * Bars of the spent FP: { n, max, step, next } as text, e.g. 34 of at most 45, 4h each, 6h next. With more than MaxSteps all
	 * bars are drawn again with the next step; from then on it is about 21 to 34 bars, growing to 45.
	 */
	Bars: (axis) => {
		if (!axis?.step) return null;
		let text = ([n, unit]) => n + FH.t('Boxes.InvestChart.Unit.' + unit),
			next = InvestChart.Steps[InvestChart.Steps.findIndex(x => x === axis.step) + 1];
		return { n: Math.min(axis.xs.length - 1, InvestChart.MaxSteps), max: InvestChart.MaxSteps, step: text(axis.step), next: next ? text(next) : null };
	},


	/**
	 * Return of the investments finished in the last days before a time and of the safe ones at that time ({ n, fp, profit }),
	 * null with too few of them.
	 */
	Recent: (list, time, safe) => {
		let s = InvestChart.RecentSum(list, time), fp = s.fp + safe.fp;
		return s.n + safe.n < InvestChart.ReturnMin || !fp ? null : (s.profit + safe.profit) / fp * 100;
	},

	/**
	 * Return in the reconstructed time (before LiveSince) as a calm curve: invested FP and profit are averaged over the time around
	 * each point, then divided, so many FP count more than a few. Close to LiveSince the time gets shorter, from there on only
	 * real values are drawn, like in all other curves.
	 */
	Smooth: (list, states, size) => {
		let parts = states.map(r => {
				let safe = InvestChart.Safe(r, size), done = InvestChart.RecentSum(list, r.time);
				return safe && done.n + safe.n >= InvestChart.ReturnMin ? { time: r.time, fp: done.fp + safe.fp, profit: done.profit + safe.profit } : null;
			}).filter(p => p?.fp),
			// between two states in proportion to the time
			at = time => {
				let i = parts.findLastIndex(p => p.time <= time), a = parts[Math.max(i, 0)], b = parts[i + 1] || a,
					part = b.time > a.time ? Math.min(Math.max((time - a.time) / (b.time - a.time), 0), 1) : 0;
				return [a.fp + (b.fp - a.fp) * part, a.profit + (b.profit - a.profit) * part];
			};
		return time => {
			if (!parts.length) return null;
			let width = Math.min(InvestChart.SmoothTime, Math.max(InvestChart.LiveSince - time, 0) / 2.5), fp = 0, profit = 0;
			for (let k = -2.5; k <= 2.5; k += 0.25) {
				let weight = Math.exp(-k * k / 2), [a, b] = at(time + k * width);
				fp += a * weight;
				profit += b * weight;
			}
			return profit / fp * 100;
		};
	},


	RecentSum: (list, time) => InvestStats.Sum(list.filter(o => o.date <= time && o.date > time - InvestChart.ReturnDays * InvestStats.Day)),


	/**
	 * Safe investments of a state or of this moment: { n, fp, profit }, null if they were not recorded.
	 */
	Safe: (row, size) => {
		let [n, fp, profit] = ['openSafeN', 'openSafeFp', 'openSafeProfit'].map(key => InvestChart.StateOf(row, key, size));
		return n === null || fp === null || profit === null ? null : { n: n, fp: fp, profit: profit };
	},


	/**
	 * After a break the stock already has the rewards of what was finished meanwhile, but the running ones are still those of
	 * the last list, so their FP count twice until the town hall sends a new one: a peak that never was (21.12.2026, 18:59,
	 * 10,659 FP too much). Such a state is stored as it is and corrected for the drawing (Rebuild). Rows from before the time of the list was
	 * recorded: a break and exactly the same safe FP and profit as before it.
	 */
	StaleTime: 2 * 3600000,
	Stale: (row, before) => typeof row.list === 'number' ? row.time - row.list > InvestChart.StaleTime
		: !!before && row.time - before.time > InvestChart.StaleTime && typeof row.openSafeFp === 'number' && typeof row.openSafeProfit === 'number'
			&& row.openSafeFp === before.openSafeFp && row.openSafeProfit === before.openSafeProfit,


	/**
	 * The break before an outdated state (Stale), rebuilt from what was finished meanwhile (wish of the user, 21.12.2026):
	 * each investment leaves the running ones at the time of its event and its reward goes to the free FP. Without an event
	 * it was finished at the latest when the player came back. The free FP of the state itself are real and stay, what they
	 * have more than the rewards (collected on coming back) appears there. Only for the chart, never stored.
	 * Several visits without the town hall in between (28.12.2026: 23.12. and 27.12., everything landed on the 23rd): an
	 * event keeps its own time, without one it was finished at the latest at the last coming back.
	 */
	Rebuild: (wealth, d, all) => {
		let out = [], base = null, start = 0,
			gone = all.filter(o => !o.est && o.seen).concat((d.wait || []).map(o => ({ fp: o.fp, rw: 0, safe: o.safe, seen: o.t, wait: true }))),
			// a state without the finished ones, free = the free FP there
			without = (row, list, time, free) => {
				let r = Object.assign({}, row, { time: time, fp: free }),
					take = (key, part) => { if (typeof r[key] === 'number') r[key] -= list.reduce((s, o) => s + part(o), 0); },
					small = o => o.fp <= InvestStats.Sizes[0].max, safe = o => o.safe && !o.wait;
				for (let [end, fits] of [['', () => true], ['Small', small]]) {
					take('openN' + end, o => fits(o) ? 1 : 0);
					take('openFp' + end, o => fits(o) ? o.fp : 0);
					take('openSafeN' + end, o => fits(o) && o.safe ? 1 : 0);
					take('openSafeFp' + end, o => fits(o) && o.safe ? o.fp : 0);
					take('openSafeProfit' + end, o => fits(o) && safe(o) ? o.rw - o.fp : 0);
				}
				take('openSafeArc', o => safe(o) ? o.rw - (o.b ?? o.rw) : 0);
				return r;
			},
			isBreak = i => i > 0 && wealth[i].time - wealth[i - 1].time > InvestChart.StaleTime,
			// a point for every time something was finished between two states; before = still with all the finished ones
			between = (before, row, done) => {
				for (let time of [...new Set(done.map(o => o.date))].filter(t => t > before.time && t < row.time).sort((a, b) => a - b)) {
					let until = done.filter(o => o.date <= time);
					out.push(without(before, until, time, before.fp + until.reduce((s, o) => s + (o.date > before.time ? o.rw : 0), 0)));
				}
			};
		wealth.forEach((r, i) => {
			if (!InvestChart.Stale(r, wealth[i - 1])) {
				// the town hall was opened right after coming back: the break ends with a fresh list
				let before = wealth[i - 1];
				if (base && isBreak(i) && typeof before.list === 'number')
					between(before, r, gone.filter(o => o.date && o.seen >= before.list - 5000 && o.seen <= before.time));
				out.push(base = r);
				return;
			}
			// the last list before the break: everything finished later was still in it
			let seen = gone.filter(o => o.seen < r.time - 60000), list = typeof r.list === 'number' ? r.list : Math.max(0, ...seen.map(o => o.seen)),
				done = base && list > base.time - InvestChart.StaleTime ? seen.filter(o => o.seen >= list - 5000) : [];
			// nothing known yet: the list of the town hall is still missing
			if (!done.length) {
				if (i < wealth.length - 1) out.push(r);
				return;
			}
			if (start !== list) {
				// booked only with the next list = no event: the last coming back before that list
				let back = r.time;
				for (let j = i + 1; j < wealth.length && InvestChart.Stale(wealth[j], wealth[j - 1]) && (wealth[j].list ?? list) === list; j++) if (isBreak(j)) back = wealth[j].time;
				for (let o of done) if (!o.date || !o.event && o.date > back) o.date = back;
				between(base, r, done);
				start = list;
			}
			else if (isBreak(i)) between(wealth[i - 1], r, done);
			out.push(without(r, done.filter(o => o.date <= r.time), r.time, r.fp));
		});
		return out;
	},


	/**
	 * Recorded states, oldest first: one per half hour, before the first of them one per day.
	 */
	States: async (d, all) => {
		if (typeof Tracking === 'undefined' || !Tracking.db) return [];
		let wealth = await Tracking.db.wealth.toArray(), from = wealth[0]?.time ?? Infinity;
		// the state of now as the last point, not stored: the snapshot is exact (wish of the user, 20.12.2026); the stored
		// rows (every 5 min, one per half hour) stay as they are, so the past is never written over by it
		let live = typeof Tracking.WealthRow === 'function' ? await Tracking.WealthRow().catch(() => null) : null;
		if (live && live.time > (wealth.at(-1)?.time || 0)) wealth = wealth.concat([live]);
		wealth = InvestChart.Rebuild(wealth, d, all);
		let rows = (await Tracking.db.daily.toArray()).filter(r => r.time < from).concat(wealth)
			.map(r => Object.assign({}, r, { free: r.fp }));
		if (typeof FPSpent !== 'undefined') rows = FPSpent.Fill(rows, d, all);
		rows = InvestChart.Estimate(rows.sort((a, b) => a.time - b.time), all);
		// after Estimate: older states get their safe part there. Σ = free + all running FP + the profit of the safe ones
		for (let r of rows) {
			let num = v => typeof v === 'number';
			if (num(r.openFp) && num(r.openSafeFp)) r.openUnsafeFp = Math.max(0, r.openFp - r.openSafeFp);
			if (num(r.openFpSmall) && num(r.openSafeFpSmall)) r.openUnsafeFpSmall = Math.max(0, r.openFpSmall - r.openSafeFpSmall);
			r.net = num(r.fp) && num(r.openFp) ? r.fp + r.openFp + (r.openSafeProfit || 0) : null;
		}
		return rows;
	},


	/**
	 * States from before all parts were recorded (number and FP of the safe ones, part of the small stakes): the missing ones are
	 * estimated with the shares of the next complete state, going back in time, so they run as smooth as the known total.
	 * What was made so far (finished + safe) is split on its own: it must never be higher than later (made = [small, big]).
	 * guess = the estimated parts. Only for the chart, never stored.
	 */
	Estimate: (rows, all) => {
		let sizes = [0, 1].map(size => InvestStats.OfSize(all, size)),
			isNum = v => typeof v === 'number',
			clamp = (v, min, max) => Math.round(Math.max(Math.min(Math.max(v, min), max), 0));
		for (let [key, part] of [['openFp'], ['openSafeProfit', 'profit'], ['openSafeN', 'n'], ['openSafeFp']]) {
			let small = key + 'Small', full = r => isNum(r[key]) && isNum(r[small]),
				ref = rows.findLast(r => full(r) && r.openFp), next = [Infinity, Infinity];
			if (!ref) continue;
			for (let i = rows.length - 1; i >= 0; i--) {
				let r = rows[i], known = full(r),
					done = part ? sizes.map(list => InvestStats.Sum(list.filter(o => (o.date || 0) <= r.time))[part]) : [0, 0];
				if (known && r.openFp) ref = r;
				if (!known) {
					r.guess = r.guess || {};
					if (!isNum(r[key])) {
						r[key] = clamp((r.openFp || 0) * ref[key] / ref.openFp, 0, next[0] + next[1] - done[0] - done[1]);
						r.guess[key] = true;
					}
					r[small] = clamp(ref[key] ? r[key] * ref[small] / ref[key] : 0, 0, r[key]);
					r.guess[small] = true;
				}
				if (!part) continue;
				let made = known ? r[small] : clamp(r[small], done[1] + r[key] - next[1], Math.min(r[key], next[0] - done[0]));
				next = [done[0] + made, done[1] + r[key] - made].map((v, n) => known ? v : Math.min(v, next[n]));
				if (!known) (r.made = r.made || {})[part] = next;
			}
		}
		return rows;
	},


	/**
	 * Loads the states, before the figures and the chart are drawn.
	 */
	Load: async (d, all) => {
		try { InvestChart.Rows = await InvestChart.States(d, all); }
		catch (e) { console.warn('[InvestChart]', e); }
		await InvestChart.LoadOwn(d, all);
	},


	/**
	 * Own points, battles, blueprints and goods (InvestChart.Own), also used by the tab "Depth" (investdepth).
	 */
	LoadOwn: async (d, all) => {
		let own = [];
		try { own = typeof Tracking !== 'undefined' && Tracking.db ? await Tracking.db.own.orderBy('slot').toArray() : []; }
		catch (e) { console.warn('[InvestChart]', e); }
		let goods = [];
		try { goods = await InvestChart.Goods(); }
		catch (e) { console.warn('[InvestChart]', e); }
		let inv = [];
		try { inv = await InvestChart.InvRows(d, all || []); }
		catch (e) { console.warn('[InvestChart]', e); }
		InvestChart.Own = own.concat(InvestChart.BlueprintRows(all || []), goods, inv).sort((a, b) => a.time - b.time);
	},


	/**
	 * Number of finished investments, added up at the time of the booking, and of the running ones (wish of the user,
	 * 21.12.2026), safe or not does not matter. Running ones: every recorded state and day; before the first counted one
	 * (18.12.2026) only their FP are known, the number follows with the FP per investment of that first one.
	 */
	InvRows: async (d, all) => {
		let now = Date.now(), num = v => typeof v === 'number', states = InvestChart.Rows,
			days = typeof Tracking !== 'undefined' && Tracking.db ? await Tracking.db.daily.toArray() : [],
			known = states.concat(days).filter(r => num(r.openN)).sort((a, b) => a.time - b.time), first = known[0],
			open = (first?.openFp ? states.filter(r => r.time < first.time && num(r.openFp)) : [])
				.map(r => ({ time: r.time, invOpen: Math.round(r.openFp * first.openN / first.openFp), est: 1 }))
				.concat(known.map(r => ({ time: r.time, invOpen: r.openN })), { time: now, invOpen: Object.keys(d.open).length }),
			dated = all.filter(o => o.date).sort((a, b) => a.date - b.date),
			// both begin at the same time
			start = Math.min(open[0].time, dated[0]?.date ?? now),
			sum = InvestStats.Sum(all.filter(o => !o.date)).n;
		if (open[0].time > start) open.unshift({ time: start, invOpen: open[0].invOpen });
		return open.concat({ time: start, invDone: sum }, dated.map(o => ({ time: o.date, invDone: sum += o.c || 1 })), { time: now, invDone: sum });
	},


	/**
	 * Blueprints won with finished investments, added up at the time of the booking: the number the booking knows (since
	 * 19.12.2026), else BpEach per finished investment (the user, 19.12.2026), drawn the same.
	 */
	BpEach: 3,
	BlueprintRows: (all) => {
		let sum = 0;
		return all.filter(o => o.date).sort((a, b) => a.date - b.date)
			.map(o => ({ time: o.date, bp: sum += typeof o.bp === 'number' ? o.bp : InvestChart.BpEach * (o.c || 1), est: typeof o.bp === 'number' ? 0 : 1 }));
	},


	/**
	 * All goods of the eras together, as the stats module records them (hourly, older days daily). Before that the
	 * reconstruction of the tracking module (GoodsBefore).
	 */
	Goods: async () => {
		if (typeof IndexDB === 'undefined') return [];
		await IndexDB.getDB();
		let db = IndexDB.db,
			ids = typeof Stats !== 'undefined' && Stats.goodsSubTypes?.length ? Stats.goodsSubTypes : (FH.Goods?.List || []).map(g => g.id);
		if (!db || !ids.length) return [];
		let hours = await db.statsTreasurePlayerH.orderBy('date').toArray(),
			first = hours[0] ? +hours[0].date : Infinity,
			// a day row is written over all day long: its amounts are those at the end of the day
			end = r => +r.date + InvestStats.Day - 1,
			days = (await db.statsTreasurePlayerD.orderBy('date').toArray()).filter(r => end(r) < first);
		// an hour row holds the stock up to the end of its hour (backup of 20.12.2026, 06:14)
		let stocks = await InvestChart.TradesBetween(days.map(r => ({ time: end(r), stock: r.resources || {} })).concat(hours.map(r => ({ time: Math.min(+r.date + 3600000 - 1, Date.now()), stock: r.resources || {} }))));
		// goods in own open offers still belong to the user (29.12.2026), the last row is the stock now
		let now = FH.RessourceStock, offers = await InvestChart.Offers(stocks), known = new Set(ids),
			open = time => Object.keys(offers.steps).reduce((n, id) => n + (known.has(id) ? offers.at(id, time) : 0), 0);
		if (now && Object.keys(now).length) stocks = stocks.concat({ time: Date.now(), stock: now });
		return (await InvestChart.GoodsBefore(stocks[0], ids)).map(r => Object.assign(r, { goods: r.goods + open(r.time) }))
			.concat(stocks.map(r => ({ time: r.time, goods: ids.reduce((n, id) => n + (Number(r.stock[id]) || 0), 0) + open(r.time) })));
	},


	/**
	 * Goods in own open offers (29.12.2026: the net goods fell from 44,000 to 23,000 by making offers). The game takes them when
	 * the offer is made; they count as owned until somebody accepts, then the received ones are there instead.
	 */
	Offers: async (readings) => {
		let flow = [], trades = [];
		try {
			if (typeof Tracking !== 'undefined' && Tracking.db?.goodsflow) flow = await Tracking.db.goodsflow.orderBy('time').toArray();
			if (typeof EventHandler !== 'undefined' && EventHandler.db) trades = (await EventHandler.db.Events.where('eventtype').equals('trade_accepted').toArray()).map(e => Object.assign({}, e, { time: +e.date }));
		}
		catch (e) { console.warn('[InvestChart]', e); }
		return InvestChart.CalcOffers(readings, flow, trades, typeof Tracking !== 'undefined' ? Tracking.PendingTrades || [] : []);
	},


	/**
	 * flow: goodsflow of the tracking module, trades: event log { time, eventid, need, offer }, pending: accepted live, not in a
	 * stock yet { id, time, offer }.
	 *  - From the first recorded row on: made and taken back are recorded, accepted ones are in the log (or marked by the
	 *    tracking module, ev / gave). Offers nobody took come back with the next start of the game: a rise there that no trade
	 *    explains, up to what is open. An offer accepted without having been made before was open at the start.
	 *  - Before it, backwards through the readings: a fall of the stock is where the offers open later were made.
	 *  - Never in a reading: bought on the market and offered again within the hour (bought). There since the first fall of that
	 *    good, else since the first recorded row.
	 * @returns {{ steps: { good: [{ time, v }] }, at: (good, time) => number, back, start: { good: n }, bought: { good: { time, n } } }}
	 */
	CalcOffers: (readings, flow, trades, pending = []) => {
		let since = flow[0]?.time ?? Infinity, moves = {}, steps = {}, back = {}, start = {}, bought = {}, minute = 60000,
			move = (good, time, n) => { if (good && n) (moves[good] = moves[good] || []).push({ time: time, n: n }); },
			ids = new Set(trades.map(e => String(e.eventid))), booked = new Set(flow.filter(r => r.src === 'trade' && r.change && r.ref != null).map(r => String(r.ref))),
			seen = {}, used = new Set();
		trades = trades.slice().sort((a, b) => a.time - b.time);
		for (let e of trades) if (e.time >= since) move(e.offer?.good_id, e.time, -(Number(e.offer?.value) || 0));
		for (let r of flow) {
			if (/TradeService\.createOffer/.test(r.req) && r.change < 0) move(r.good, r.time, -r.change);
			else if (/TradeService\.deleteOffer/.test(r.req) && r.change > 0) move(r.good, r.time, -r.change);
			if (r.gave && !ids.has(String(r.ev))) { move(r.good, r.time, -r.gave); ids.add(String(r.ev)); }
			if (r.src === 'other' && r.change > 0 && /StartupService/.test(r.req)) {
				let rest = r.change;
				for (let e of trades) {
					if (e.need?.good_id !== r.good || used.has(e) || booked.has(String(e.eventid)) || e.time <= (seen[r.good] ?? since) - minute || e.time > r.time + minute) continue;
					used.add(e);
					rest -= Number(e.need.value) || 0;
				}
				if (rest > 0) (moves[r.good] = moves[r.good] || []).push({ time: r.time, n: -rest, back: true });
			}
			if (r.change) seen[r.good] = r.time;
		}
		for (let tr of pending) if (!ids.has(String(tr.id))) move(tr.offer?.good_id, tr.time, -(Number(tr.offer?.value) || 0));

		let old = readings.filter(r => r.time < since), before = trades.filter(e => e.time < since);
		for (let good of new Set(Object.keys(moves).concat(before.map(e => e.offer?.good_id).filter(Boolean)))) {
			let list = (moves[good] || []).sort((a, b) => a.time - b.time), run = 0, low = 0;
			for (let m of list) if (!m.back) low = Math.min(low, run += m.n);
			run = start[good] = -low;
			let after = [];
			for (let m of list) {
				let next = Math.max(0, run + m.n);
				if (m.back) back[good] = (back[good] || 0) + run - next;
				if (next !== run) after.push({ time: m.time, v: next });
				run = next;
			}
			// backwards: what was open at every reading
			let open = -low, first = [{ time: since, v: open }], num = (r, id) => Number(r.stock[id]) || 0, from = since;
			for (let i = old.length - 1; i > 0; i--) {
				let mine = before.filter(e => e.time > old[i - 1].time && e.time <= old[i].time),
					got = mine.reduce((n, e) => n + (e.need?.good_id === good ? Number(e.need.value) || 0 : 0), 0),
					gave = mine.filter(e => e.offer?.good_id === good), sum = gave.reduce((n, e) => n + (Number(e.offer.value) || 0), 0),
					fall = Math.max(0, num(old[i - 1], good) + got - num(old[i], good)), prev = Math.max(0, open + sum - fall), left = prev, inner = [];
				for (let e of gave) inner.push({ time: e.time, v: left = Math.max(0, left - (Number(e.offer.value) || 0)) });
				first.unshift(...inner.filter(x => x.time < old[i].time), { time: old[i].time, v: open });
				if (fall > 0) from = old[i].time;
				open = prev;
			}
			first.unshift({ time: -Infinity, v: open });
			if (open > 0 && old.length) {
				bought[good] = { time: from, n: open };
				for (let s of first) if (s.time < from) s.v = Math.max(0, s.v - open);
			}
			steps[good] = first.concat(after);
		}
		return { steps: steps, back: back, start: start, bought: bought, at: (good, time) => steps[good]?.findLast(s => s.time <= time)?.v || 0 };
	},


	/**
	 * Readings of the goods { time, stock } with the accepted trades of a break at their real time (28.12.2026: a week away was
	 * one jump on coming back, nearly all of it trades): the event log has the time of each. Never more of a good than the
	 * next reading has; the rest (time unknown) stays the way to that reading. The given goods left with the offer.
	 */
	TradesBetween: async (readings) => {
		let gap = i => i > 0 && readings[i].time - readings[i - 1].time > InvestChart.StaleTime;
		if (typeof EventHandler === 'undefined' || !EventHandler.db || !readings.some((r, i) => gap(i))) return readings;
		let trades = [];
		try { trades = (await EventHandler.db.Events.where('eventtype').equals('trade_accepted').toArray()).filter(e => e.need?.good_id).map(e => ({ time: +e.date, good: e.need.good_id, n: Number(e.need.value) || 0 })).sort((a, b) => a.time - b.time); }
		catch (e) { console.warn('[InvestChart]', e); }
		return readings.flatMap((r, i) => {
			if (!gap(i)) return [r];
			let before = readings[i - 1], stock = Object.assign({}, before.stock), out = [];
			for (let tr of trades) {
				if (tr.time <= before.time || tr.time >= r.time) continue;
				let have = Number(stock[tr.good]) || 0, n = Math.min(tr.n, (Number(r.stock[tr.good]) || 0) - have);
				if (n <= 0) continue;
				// one row just before, so it is a jump
				if (tr.time - 1 > (out.at(-1)?.time ?? before.time)) out.push({ time: tr.time - 1, stock: Object.assign({}, stock) });
				stock[tr.good] = have + n;
				out.push({ time: tr.time, stock: Object.assign({}, stock) });
			}
			return out.concat(r);
		});
	},


	/**
	 * Goods before the recording: the sum of the goods ledger of the tracking module (Tracking.SeedGoods, table goods, one
	 * row per change of one good, est), every change a jump. It ends exactly at the first reading. Without it nothing is drawn.
	 */
	GoodsBefore: async (first, ids) => {
		if (!first || typeof Tracking === 'undefined' || !Tracking.db) return [];
		let goods = new Set(ids),
			ledger = (await Tracking.db.goods.orderBy('time').toArray()).filter(r => goods.has(r.good) && r.time < first.time),
			stock = {}, rows = [], total = 0;
		for (let i = 0; i < ledger.length; i++) {
			let r = ledger[i];
			// one row just before and one after, so each change is a jump
			// trades of one moment can be 1 ms apart
			if (rows.length && rows.at(-1).time < r.time - 1) rows.push({ time: r.time - 1, goods: total, est: 1 });
			total += r.stock - (stock[r.good] || 0);
			stock[r.good] = r.stock;
			if (ledger[i + 1]?.time !== r.time) rows.push({ time: r.time, goods: total, est: 1 });
		}
		return rows;
	},


	/**
	 * Made in a state or at this moment (time): profit or number of the finished and the safe investments together. So it grows
	 * as soon as a place is safe and stays the same when that investment is finished. null if it was not recorded.
	 */
	MadeOf: (row, metric, size, list, time = row.time) => {
		let [state, part] = InvestChart.Made[metric], safe = InvestChart.StateOf(row, state, size);
		if (size >= 0 && row.made?.[part]) return row.made[part][size];
		return safe === null ? null : InvestStats.Sum(list.filter(o => (o.date || 0) <= time))[part] + safe;
	},


	/**
	 * What had been made before the chosen period.
	 */
	MadeBefore: (metric, size, list, from) => {
		let row = from ? InvestChart.Rows.findLast(r => r.time <= from) : null;
		return row ? InvestChart.MadeOf(row, metric, size, list, from) || 0 : 0;
	},


	/**
	 * All values of this moment.
	 */
	Now: (list, d, s) => {
		let open = Object.values(d.open), current = InvestChart.Current(open, s.size), from = InvestChart.From(s);
		for (let m in InvestChart.Made) current[m] = InvestChart.MadeOf(InvestChart.Current(open, s.size), m, -1, list(m), Date.now()) - InvestChart.MadeBefore(m, s.size, list(m), from);
		current.percent = InvestChart.Recent(list('percent'), Date.now(), InvestChart.Safe(current, -1));
		return current;
	},


	/**
	 * How many investments a value is made of at a time: finished (return: in the last days) and safe, safe = number at that time.
	 */
	CountText: (metric, list, from, time, safe, unsafe) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Counted'), {
		done: InvestStats.Num((metric === 'percent' ? InvestChart.RecentSum(list, time) : InvestStats.Sum(list.filter(o => (o.date || 0) >= from && (o.date || 0) <= time))).n),
		safe: InvestStats.Num(safe)
	// not part of the value, so not with a plus
	}) + (unsafe === null ? '' : ' · ' + FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Unsafe'), { n: InvestStats.Num(unsafe) })),


	/**
	 * Value of a recorded state, null if it was not recorded. Only the part up to the first limit is stored by stake size,
	 * the bigger ones are the rest.
	 */
	StateOf: (row, metric, size) => {
		let all = row[metric] ?? null;
		if (size < 0 || metric in InvestChart.Metrics && !InvestChart.Metrics[metric].sized || all === null) return all;
		let small = row[metric + 'Small'];
		return typeof small !== 'number' ? null : size === 0 ? small : all - small;
	},


	/**
	 * States of this moment, for the figures and the last point of the curves.
	 */
	Current: (open, size) => {
		let stock = typeof StrategyPoints !== 'undefined' ? Number(StrategyPoints.AvailableFP) : NaN,
			sums = list => ({ fp: InvestStats.Sum(list).fp, n: InvestStats.Sum(list).n, safe: InvestStats.Sum(list.filter(o => o.safe)) }),
			all = sums(open), chosen = sums(InvestStats.OfSize(open, size));
		return {
			openFp: chosen.fp, openN: chosen.n, free: isFinite(stock) ? stock : null, openSafeProfit: chosen.safe.profit, openSafeN: chosen.safe.n, openSafeFp: chosen.safe.fp,
			openUnsafeFp: chosen.fp - chosen.safe.fp,
			// same as Σ in the top bar: free, all own running FP, profit only of the safe ones
			net: isFinite(stock) ? stock + all.fp + all.safe.profit : null,
			spent: typeof FPSpent !== 'undefined' && FPSpent.Now ? FPSpent.Now.total : null
		};
	},


	/**
	 * One value on the axis: { values, levels, rate }, levels = the level at each point, values = what is drawn.
	 * Total of a state: a point only where one was recorded, the line connects them.
	 */
	Values: (metric, axis, s, list, states, current) => {
		let mode = s.chart.mode, size = s.size, index = time => rows.findLastIndex(r => r.time <= time);
		// finished and safe are only added up at the times of the states, in between they would not belong together
		let from = InvestChart.From(s), made = InvestChart.Made[metric] ? InvestChart.MadeBefore(metric, size, list, from) : 0,
			value = r => {
				if (metric === 'percent') {
					let safe = InvestChart.Safe(r, size);
					return safe && InvestChart.Recent(list, r.time, safe);
				}
				if (!InvestChart.Made[metric]) return InvestChart.StateOf(r, metric, size);
				let value = InvestChart.MadeOf(r, metric, size, list);
				return value === null ? null : r.time < from ? 0 : value - made;
			},
			rows = states.map(r => ({ time: r.time, value: value(r) }));
		// return: with too few investments at the beginning the first known one counts
		if (metric === 'percent') {
			let first = rows.findIndex(r => r.value !== null);
			for (let i = 0; i < first; i++) rows[i].value = rows[first].value;
		}
		rows = rows.filter(r => typeof r.value === 'number');
		if (current !== null) rows.push({ time: axis.ends.at(-1), value: current });
		let old = metric === 'percent' && mode === 'sum' ? InvestChart.Smooth(list, states, size) : null,
			// until the first live state
			isOld = time => !!old && (rows[index(time)]?.time ?? 0) < InvestChart.LiveSince,
			level = time => isOld(time) ? old(time) : rows[index(time)]?.value ?? null,
			levels = axis.ends.map(level),
			isNew = i => !rows.length || !i || isOld(axis.ends[i]) || index(axis.ends[i]) !== index(axis.ends[i - 1]);
		if (mode === 'sum' && InvestChart.Metrics[metric].rate) return {
			levels: levels, rate: true,
			values: levels.map((v, i) => i && v !== null && levels[i - 1] !== null && v > levels[i - 1] ? v - levels[i - 1] : null)
		};
		if (mode === 'sum') return { levels: levels, values: levels.map((v, i) => isNew(i) ? v : null) };
		// the first recorded state is where the changes begin
		let before = level(axis.xs[0] - 1) ?? rows[0]?.value ?? null;
		return { levels: levels, values: levels.map((v, i) => {
			let last = i ? levels[i - 1] ?? (rows.length ? before : null) : before;
			return v === null || last === null || !isNew(i) ? null : v - last;
		}) };
	},


	/**
	 * Layers of the first panel, from the bottom. Free FP have no stake size; changes: only the sum, if it is known.
	 */
	// order since 20.12.2026 (wish of the user): unsafe between the safe FP and their profit, free on top
	Layers: (s) => s.size >= 0 ? ['openSafeFp', 'openUnsafeFp', 'openSafeProfit'] : s.chart.mode === 'sum' ? ['openSafeFp', 'openUnsafeFp', 'openSafeProfit', 'free'] : ['net'],


	// unsafe FP before they were recorded: a thin strip of this share (%), only a hint, the values are "?"
	UnsafeHint: 1.5,


	/**
	 * Where a curve is drawn: the layers of the first panel stand on each other. Two views (gear, chart setting net,
	 * 20.12.2026): 'share' = they always fill 100 % (only the shares, the growth is in the profit beside it), 'fp' = in FP
	 * as before. 100 % = everything there is, unsafe ones too. share = part of a layer in % for head and tooltip, a negative
	 * layer counts as 0. Points without a state are filled (straight line between the neighbours, before the first one its
	 * value): the surface reaches the axis and every point under the mouse has its dots (20.12.2026: the dots were missing
	 * where the line was only spanned).
	 */
	Stack: (series, xs, view) => {
		let share = view !== 'fp',
			total = xs.map((t, i) => series.reduce((sum, x) => sum + Math.max(x.levels[i] ?? 0, 0), 0)),
			known = xs.map((t, i) => series.some(v => v.values[i] !== null) && total[i] > 0),
			peak = Math.max(0, ...total.filter((v, i) => known[i])),
			// unsafe ones are recorded since 20.12.2026, before that they are 0: a thin strip back to the start (wish of the user)
			unsafe = series.find(x => x.key === 'openUnsafeFp'), first = unsafe ? unsafe.levels.findIndex((v, i) => known[i] && v > 0) : -1,
			hint = i => first > 0 && i < first,
			sum = xs.map(() => 0);
		if (!known.some(Boolean)) return;
		if (unsafe) unsafe.hint = xs.map((t, i) => hint(i));
		for (let x of series) {
			x.view = view;
			x.share = xs.map((t, i) => !known[i] ? null : x === unsafe && hint(i) ? InvestChart.UnsafeHint
				: Math.max(x.levels[i] ?? 0, 0) / total[i] * (hint(i) ? 100 - InvestChart.UnsafeHint : 100));
			let own = InvestChart.FillGaps(xs, xs.map((t, i) => !known[i] ? null : share ? x.share[i]
				: x === unsafe && hint(i) ? peak * InvestChart.UnsafeHint / 100 : Math.max(x.levels[i] ?? 0, 0)));
			sum = sum.map((v, i) => v + own[i]);
			x.drawn = sum.slice();
		}
	},


	/**
	 * Missing values: straight between the neighbours (by time), at the ends the nearest value.
	 */
	FillGaps: (xs, a) => a.map((v, i) => {
		if (v !== null) return v;
		let prev = a.findLastIndex((w, j) => j < i && w !== null), next = a.findIndex((w, j) => j > i && w !== null);
		if (prev < 0) return a[next];
		if (next < 0) return a[prev];
		return a[prev] + (a[next] - a[prev]) * (xs[i] - xs[prev]) / (xs[next] - xs[prev]);
	}),


	Series: (all, states, d, s) => {
		let c = s.chart, from = InvestChart.From(s),
			dated = all.filter(o => o.date),
			list = m => InvestStats.OfSize(dated, s.size),
			// the same start everywhere and for every stake size, so the curves can be compared
			start = Math.max(from, Math.min(d.since || Date.now(), ...dated.map(o => o.date), ...states.map(r => r.time))),
			axis = InvestChart.Axis(start, c.mode, s.step),
			current = InvestChart.Now(list, d, s),
			one = m => ({
				key: m, name: InvestChart.Label(m), color: InvestChart.Color(m), kind: InvestChart.Metrics[m].kind, group: InvestChart.Metrics[m].group ?? InvestChart.Metrics[m].kind, pale: InvestChart.Pale(m, s),
				...InvestChart.Values(m, axis, s, list(m), states, current[m] ?? null)
			});
		return {
			axis: axis, mode: c.mode,
			// the investments behind a value at each point, for the tooltip
			counted: (m, i) => {
				let time = axis.ends[i], last = i === axis.ends.length - 1,
					row = last ? InvestChart.Current(Object.values(d.open), s.size) : states.findLast(r => r.time <= time),
					// the current ones are already of the chosen size
					part = key => row ? InvestChart.StateOf(row, key, last ? -1 : s.size) : null, safe = part('openSafeN') || 0, open = part('openN');
				return InvestChart.CountText(m, list(m), from, time, safe, open === null ? null : open - safe);
			},
			series: c.metrics.flatMap(m => m === 'net' ? InvestChart.Layers(s) : m).filter(m => !['out', 'friends'].includes(InvestChart.Metrics[m]?.kind)).map(one),
			friends: InvestChart.Worth(all, d, s),
			out: InvestChart.Out(list('out'), d, s),
			// only computed when it is looked at
			flowTime: () => InvestChart.FlowTimeData(list('out'), states, s, InvestChart.Current(Object.values(d.open), s.size)),
			flowThen: () => InvestChart.ThenData(list('out'), states, s, d)
		};
	},


	/**
	 * What counts for the friends panel: the criteria with their minimum per week and the friends that always stay (pins).
	 * Own storage, so leaving the tab (Reset) keeps it.
	 */
	WorthSettings: () => {
		let saved = JSON.parse(FH.Storage.getItem(InvestChart.WorthKey) || '{}') || {}, rules = {};
		for (let [key, x] of Object.entries(InvestChart.WorthRules)) {
			let own = saved[key] || {};
			rules[key] = { on: typeof own.on === 'boolean' ? own.on : x.on, min: x.steps.includes(own.min) ? own.min : x.min };
		}
		// at least one counts
		if (!Object.values(rules).some(x => x.on)) rules.fp.on = true;
		return { rules: rules, pins: saved.pins || {} };
	},


	WorthSave: (set) => {
		FH.Storage.setItem(InvestChart.WorthKey, JSON.stringify({ ...set.rules, pins: set.pins }));
		InvestChart.WorthDraw();
	},


	/**
	 * Which snipe friends are worth their slot (wish of the user, 30.12.2026: "whom do I keep, whom do I replace?",
	 * dev/docs/datascience.md chapter 9): keep = one criterion reached, swap = none although a week and WorthMin finished ones
	 * are there, test = too few to judge. Per week as a friend, always with the boost WorthBoost (gold levels without). The
	 * safe running ones only count now, their past is not recorded per friend. days = one bar per day, the last one is now.
	 */
	Worth: (all, d, s) => {
		InvestChart.WorthFrom = { all: all, d: d, s: s };
		let set = InvestChart.WorthSettings(), memo = InvestChart.FriendsMemo, key = JSON.stringify([set, s.days]);
		if (memo && memo.list === all && memo.key === key) return memo.data;
		let now = Date.now(), week = 7 * InvestStats.Day, boost = 1 + InvestChart.WorthBoost / 100, arc = o => o.g ? 1 : boost,
			friends = new Map(Object.entries(typeof FriendsCompass !== 'undefined' ? FriendsCompass.PeekPlayers() : {})
				.filter(([id, p]) => !p.pending && p.firstSeen && p.cat === 'snipe')
				.map(([id, p]) => [+id, { id: +id, name: p.name || FH.Players?.Dict?.[id]?.PlayerName || id, from: p.firstSeen, to: p.removed || Infinity, done: [], safe: 0, running: 0 }])),
			own = all.filter(o => !o.est && (o.c || 1) === 1 && o.date && o.date <= now),
			start = own.reduce((min, o) => Math.min(min, o.date), now);
		for (let o of own) {
			let f = friends.get(o.p);
			if (!f || o.date < f.from || o.date >= f.to) continue;
			let gross = 1 + (o.a || 0) / 100;
			f.done.push({ t: o.date, fp: (o.b ?? o.rw / gross) * arc(o) - o.fp,
				// blueprints: the exact ones, none without a reward, else the ones of the place; unknown ones do not count
				bp: typeof o.bp === 'number' ? o.bp / gross * arc(o) : !o.rw ? 0 : typeof o.bb === 'number' ? o.bb * arc(o) : 0 });
		}
		for (let o of Object.values(d.open || {})) {
			let f = friends.get(o.p);
			if (!f) continue;
			f.running++;
			if (o.safe) f.safe += (o.b ?? o.rw) * (o.b === undefined ? 1 : arc(o)) - o.fp;
		}
		let judge = (f, t, live) => {
				let since = Math.max(f.from, start), weeks = Math.max((t - Math.max(since, t - InvestChart.WorthWindow)) / week, 1), v = { fp: live ? f.safe : 0, bp: 0, gb: 0 }, n = 0;
				for (let o of f.done) {
					if (o.t > t) continue;
					n++;
					if (o.t <= t - InvestChart.WorthWindow) continue;
					v.fp += o.fp;
					v.bp += o.bp;
					v.gb++;
				}
				for (let k in v) v[k] /= weeks;
				let pin = !!set.pins[f.id], good = Object.entries(set.rules).some(([k, x]) => x.on && v[k] >= x.min);
				return { v: v, n: n, pin: pin, kind: good || pin ? 'keep' : t - since >= week && n >= InvestChart.WorthMin ? 'swap' : 'test' };
			},
			at = (t, live) => {
				let day = { time: t, live: live, keep: 0, test: 0, swap: 0 };
				for (let f of friends.values()) if (f.from <= t && f.to > t) day[judge(f, t, live).kind]++;
				day.all = day.keep + day.test + day.swap;
				return day;
			},
			ends = [], from = Math.max(start, s.days ? now - s.days * InvestStats.Day : 0);
		for (let m = moment(from).endOf('day'); +m < now; m = moment(+m + 1).endOf('day')) ends.push(+m);
		// many days: every n-th one, counted from the newest
		let step = Math.max(1, Math.ceil(ends.length / (InvestChart.WorthBars - 1))),
			data = {
				set: set, days: ends.filter((t, i) => (ends.length - 1 - i) % step === 0).map(t => at(t, false)).concat(at(now, true)),
				list: [...friends.values()].filter(f => f.from <= now && f.to > now).map(f => ({ id: f.id, name: f.name, running: f.running, ...judge(f, now, true) }))
			};
		InvestChart.FriendsMemo = { list: all, key: key, data: data };
		return data;
	},


	/**
	 * Unsafe against safe ones: finished (of the chosen period) by their state when they were last seen, the safe running ones
	 * with their certain reward, the running "out" ones with their certain reward 0 among the finished unsafe ones,
	 * the other unsafe running ones only with what went in (open). The reconstructed ones have no state.
	 */
	Out: (list, d, s) => {
		// out: InvestmentOut { player_entity: level }, the running ones are keyed player_entity_level
		let from = InvestChart.From(s), done = list.filter(o => !o.est && (o.date || 0) >= from),
			marks = typeof Investment !== 'undefined' && Investment.GetOut ? Investment.GetOut() : {},
			isOut = k => { let i = k.lastIndexOf('_'); return marks[k.slice(0, i)] === Number(k.slice(i + 1)); },
			running = InvestStats.OfSize(Object.entries(d.open).map(([k, o]) => !o.safe && isOut(k) ? Object.assign({}, o, { rw: 0, gone: true }) : o), s.size),
			gone = running.filter(o => o.gone),
			parts = { open: running.filter(o => !o.safe && !o.gone), unsafe: done.filter(o => !o.safe).concat(gone), safe: done.filter(o => o.safe).concat(running.filter(o => o.safe)) };
		let big = o => o.fp / (o.c || 1) > InvestChart.OutSplit;
		return InvestChart.Outs.map(x => Object.assign({ key: x.key, name: FH.t('Boxes.InvestChart.Out.' + x.key), color: x.color, open: !!x.open },
			InvestStats.Sum(parts[x.key]), x.key === 'unsafe' ? { gone: gone.length, goneFp: gone.reduce((n, o) => n + o.fp, 0) } : {},
			{ sizes: [false, true].map(b => Object.assign({ name: (b ? '> ' + InvestChart.OutSplit : '1–' + InvestChart.OutSplit) + ' FP' }, InvestStats.Sum(parts[x.key].filter(o => big(o) === b)))) }));
	},


	/**
	 * Outcome over time (wish of the user, 21.12.2026): profit and stake added up, unsafe (finished) and safe (finished and
	 * running ones), a point per step of the axis. Like in MadeOf only at the times of the states, there finished and running
	 * ones belong together; the last one is now. The running "out" ones are not in it: nobody knows since when they are out.
	 */
	FlowTimeData: (list, states, s, current) => {
		let from = InvestChart.From(s), done = list.filter(o => !o.est && o.date && o.date >= from).sort((a, b) => a.date - b.date);
		if (!done.length) return [];
		let start = Math.max(from, done[0].date), now = Date.now(), rows = states.filter(r => r.time >= start && r.time < now),
			picked = new Set(InvestChart.Axis(start, 'sum').xs.map(x => rows.findLast(r => r.time <= x)).filter(r => r)),
			sums = { unsafe: { fp: 0, profit: 0 }, safe: { fp: 0, profit: 0 } }, at = 0, points = [];
		for (let r of [...picked, Object.assign({}, current, { time: now })]) {
			for (; at < done.length && done[at].date <= r.time; at++) {
				let o = done[at], sum = sums[o.safe ? 'safe' : 'unsafe'];
				sum.fp += o.fp;
				sum.profit += o.rw - o.fp;
			}
			let running = InvestChart.Safe(r, r.time === now ? -1 : s.size);
			if (running) points.push({ time: r.time, unsafe: { ...sums.unsafe }, safe: { fp: sums.safe.fp + running.fp, profit: sums.safe.profit + running.profit } });
		}
		return points;
	},


	/**
	 * Small bars below the tooltip of a band of the outcome: its FP by stake (bar = share of the FP), profit and return of
	 * each part; the running unsafe ones only with their FP.
	 */
	SizeBars: (band) => {
		if (!band.sizes) return '';
		let all = band.sizes.reduce((n, x) => n + x.fp, 0) || 1, short = v => (v > 0 ? '+' : v < 0 ? '−' : '') + InvestChart.Short(Math.abs(Math.round(v)), 1);
		return '<div class="is-size-bars">' + band.sizes.map(x => `<div class="is-bank-row"><span class="is-bank-name">${x.name} · ${InvestStats.Num(x.n)}</span>`
			+ `<span class="is-bank-bar"><i style="width:${(x.fp / all * 100).toFixed(1)}%;background:${band.color}"></i></span>`
			+ (band.open ? `<b>${InvestChart.Short(x.fp, 1)}</b><em>FP</em>` : `<b${x.profit < 0 ? ' class="is-loss"' : ''}>${short(x.profit)}</b><em>${x.fp ? short(x.profit / x.fp * 100) + '%' : '–'}</em>`) + '</div>').join('') + '</div>';
	},


	/**
	 * Return of the unsafe / the safe ones
	 */
	OutText: (out) => out.filter(x => !x.open).map(x => x.fp ? InvestChart.FigShort(x.profit / x.fp * 100, true) : '–').join(' / '),


	/**
	 * Buttons of the chart, they continue the row with the filters.
	 */
	Controls: (all, d, s) => {
		let t = key => FH.t('Boxes.InvestChart.' + key), c = s.chart,
			last = key => InvestChart.Own.findLast(r => typeof r[key] === 'number')?.[key], text = key => last(key) === undefined ? '–' : InvestChart.OwnText(last(key));
		return `<button class="btn btn-slim${c.arc ? ' btn-active' : ''}" data-chart-arc title="${FH.HTML.Tooltip(t('ArcDesc'))}">${t('Arc')}</button>
			<button class="btn btn-slim is-ratio-btn${InvestChart.Pinned === 'inv' ? ' btn-active' : ''}" data-chart-ratio="inv" style="--line:${InvestChart.OwnColor('invDone')}">${t('Metric.inv')} <b>${InvestChart.InvViews.map(text).join(' / ')}</b></button>`
			+ Object.keys(InvestChart.OwnViews).filter(key => !InvestChart.OwnViews[key].depth && !InvestChart.OwnViews[key].inv).map(key =>
				`<button class="btn btn-slim is-ratio-btn${InvestChart.Pinned === key ? ' btn-active' : ''}" data-chart-ratio="${key}" title="${FH.HTML.Tooltip(t('Desc.' + key))}" style="--line:${InvestChart.OwnColor(key)}">${t('Metric.' + key)} <b>${text(key)}</b></button>`
			).join('');
	},


	/**
	 * Figures above the chart: current value, legend and switch in one.
	 */
	Html: (all, d, s) => {
		let from = InvestChart.From(s),
			list = m => InvestStats.OfSize(all, s.size),
			now = Object.assign(InvestChart.Now(list, d, s), { out: InvestChart.OutText(InvestChart.Out(list('out'), d, s)) }),
			open = InvestChart.Current(Object.values(d.open), s.size),
			counted = m => InvestChart.CountText(m, list(m), from, Date.now(), open.openSafeN, open.openN - open.openSafeN),
			title = m => {
				// spent: own hover view with bars (FPSpent.TipHtml), no plain title
				if (m === 'spent' && typeof FPSpent !== 'undefined') return '';
				let text = FH.t('Boxes.InvestChart.Desc.' + m);
				return InvestChart.Made[m] || m === 'percent' ? text + '\n\n' + counted(m) : text;
			};
		return `<div class="is-figures">${Object.keys(InvestChart.Metrics).filter(m => !InvestChart.Metrics[m].hidden).map(m => {
			let classes = (s.chart.metrics.includes(InvestChart.Metrics[m].panel ?? m) ? ' on' : '') + (InvestChart.Pale(m, s) ? ' is-pale' : '') + (m === 'profit' || m === 'spent' ? ' is-done' : '');
			if (m === 'friends') return InvestChart.FriendsFigure(InvestChart.Worth(all, d, s), classes);
			// profit and its return share one figure, like the return of unsafe / safe ones (wish of the user, 21.12.2026)
			if (m === 'profit') return `<span class="is-figure clickable${classes}" data-chart-metric="profit" style="--line:${InvestChart.Color(m)};--line-image:linear-gradient(90deg,${InvestChart.Color(m)} 55%,${InvestChart.Color('percent')} 55%)" title="${FH.HTML.escapeHtml(title('profit') + '\n\n' + FH.t('Boxes.InvestChart.Desc.percent'))}"><small>${FH.t('Boxes.InvestChart.Figure.profit')}</small><b>${InvestChart.FigShort(now.profit)} / ${InvestChart.FigShort(now.percent, true)}</b></span>`;
			return `<span class="is-figure clickable${classes}" data-chart-metric="${m}" style="--line:${InvestChart.Color(m)}${m === 'out' ? ';--line-image:linear-gradient(90deg,' + InvestChart.Outs.map(x => x.color).join(',') + ')' : ''}" title="${FH.HTML.escapeHtml(title(m))}"><small>${InvestChart.Metrics[m].long ? FH.t('Boxes.InvestChart.Figure.' + m) : InvestChart.Label(m)}</small><b>${typeof now[m] === 'number' && Math.abs(now[m]) >= (m === 'spent' ? InvestChart.SpentFull : 1e5) ? (m === 'spent' ? '≥ ' : '') + InvestChart.FigShort(now[m]).replace('+', InvestChart.Metrics[m].signed ? '+' : '') : InvestChart.Text(now[m], m)}</b></span>`;
		}).join('')}</div><div id="invest-chart"></div>`;
	},


	/**
	 * The panels side by side take the height that is left in the box, so nothing has to be scrolled; below the minimum the
	 * box scrolls. In a narrow box they are below each other.
	 */
	Fit: () => {
		// only with the tab open: offsetWidth below forces a layout of the whole box (21.12.2026, speed)
		if (!$('#InvestmentBody .investment-tabs > ul.horizontal > li.tab-stats.active').length) return;
		let body = $('#InvestmentBody')[0], box = $('#invest-chart')[0], $panels = $('#invest-chart').find('.is-panel > div, .is-fan > div');
		if (!body || !box?.offsetWidth || !$panels.length) return;
		let row = box.offsetWidth >= 600,
			top = box.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop,
			// same size as last time: nothing to do (21.12.2026, perfprobe: every resize signal drew all panels again)
			key = [box.offsetWidth, body.clientHeight, Math.round(top), $panels.length].join();
		if (box.fitKey === key) return;
		box.fitKey = key;
		box.style.gridTemplateColumns = row && $panels.length > 1 ? `repeat(${$panels.length}, minmax(0, 1fr))` : 'minmax(0, 1fr)';
		// each figure stands above its panel (21.12.2026: the separators shifted them)
		let figures = $('#invest-stats .is-figures')[0];
		if (figures) figures.style.gridTemplateColumns = row && figures.children.length === $panels.length ? box.style.gridTemplateColumns : '';
		let free = Math.floor(body.clientHeight - top - 4);
		$panels.css('height', Math.max(105, row ? free : Math.floor(free / $panels.length)) + 'px');
		InvestChart.DrawFan();
	},


	/**
	 * Names of the values in the line above the plot; with the mouse over a chart their values at that time.
	 */
	Heads: () => {
		let data = InvestChart.Data, bars = InvestChart.Bars(data.axis);
		$('#invest-chart .is-panel').each((n, panel) => {
			let series = InvestChart.Charts[n].investSeries, i = InvestChart.At(InvestChart.Charts[n].investAxis.xs);
			// net bank: its period instead of the names, they are in the tooltip (wish of the user, 28.12.2026)
			if (series[0].kind === 'bank' && data.mode === 'sum') {
				if (!$(panel).find('[data-net-days]').length) $(panel).children('span').html(InvestChart.NetSwitch());
				return;
			}
			// short names where two share a head, so the Arc label keeps its room
			$(panel).children('span').html(series.map(x => `<i style="background:${x.color}"></i>${i === null ? FH.HTML.escapeHtml(InvestChart.HeadNames.includes(x.key) ? FH.t('Boxes.InvestChart.Head.' + x.key) : x.name)
				// net bank: the share (100 % surface since 20.12.2026), the tooltip has the FP
				: `<b>${x.hint?.[i] ? '?' : x.view === 'share' ? (x.share[i] === null ? '–' : Math.round(x.share[i]) + '%')
					// four layers (net bank since 20.12.2026) do not fit in full: short numbers, the tooltip has them in full
					: series.length > 3 && typeof x.levels[i] === 'number' ? (x.levels[i] < 0 ? '−' : '') + InvestChart.Short(Math.abs(Math.round(x.levels[i])), 1)
					: x.rate ? InvestChart.Text(x.values[i] ?? 0, x.key, true) : InvestChart.Text(data.mode === 'sum' ? x.levels[i] : x.values[i], x.key, data.mode !== 'sum')}</b>`}`).join(' ')
				// the Arc marks: named in the head like the values, without the percentage (21.12.2026)
				+ (i === null && series.some(x => x.key === 'profit') && InvestStats.Load().chart.arc ? ` <i style="background:#ffb539"></i>${FH.t('Boxes.InvestChart.Arc')}` : '')
				// spent: how many bars of how many, and what one stands for (wish of the user, 21.12.2026)
				+ (i === null && series[0].rate && bars ? ` <em class="is-bars">${FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Bars'), bars)}</em>` : ''));
		});
	},


	/**
	 * Own period of the net bank: only the ones shorter than the period of the chart, 0 = that period itself.
	 */
	NetOwn: (s) => InvestChart.NetDays.includes(s.chart.netDays) && (!s.days || s.chart.netDays < s.days) ? s.chart.netDays : 0,
	NetSwitch: () => {
		let s = InvestStats.Load(), now = InvestChart.NetOwn(s), t = (key, n) => FH.helper.str.Replacer(FH.t('Boxes.' + key), { n: n });
		return InvestChart.NetDays.filter(v => !v || !s.days || v < s.days).map(v =>
			`<u class="is-pick${v === now ? ' on' : ''}" data-net-days="${v}" title="${FH.HTML.escapeHtml(t('InvestChart.NetDays.' + (v ? 'on' : 0) + 'Desc', v))}">${v || s.days ? t('InvestStats.Days', v || s.days) : t('InvestStats.All')}</u>`).join('');
	},


	/**
	 * Same time in all panels, details next to the mouse. index = null: mouse is gone
	 */
	Hover: (at, panel) => {
		if (!InvestChart.Data || at === null && InvestChart.Active === null) return;
		InvestChart.Active = at;
		InvestChart.Heads();
		for (let chart of InvestChart.Charts) chart.draw();
		let $tip = $('#invest-chart .is-tip').toggle(at !== null);
		if (at === null) return;

		let { mode, counted } = InvestChart.Data, n = $(panel).index('#invest-chart .is-panel'), chart = InvestChart.Charts[n], series = chart.investSeries,
			axis = chart.investAxis, index = InvestChart.At(axis.xs),
			// where it is drawn (net bank: now is wider than its time)
			x = (axis.places ?? axis.xs)[index],
			time = InvestChart.TimeText(index, axis),
			lines = series.map(v => `<i style="background:${v.color}"></i>${FH.HTML.escapeHtml(v.name)}: ` + (v.hint?.[index] ? '<b>?</b>' : mode === 'sum' && !v.rate ? `<b>${InvestChart.Text(v.levels[index], v.key)}</b>${v.share?.[index] != null ? ` (${Math.round(v.share[index])} %)` : ''}`
				: `<b>${InvestChart.Text(v.values[index] ?? (v.rate ? 0 : null), v.key, true)}</b> → ${InvestChart.Text(v.levels[index], v.key)}`));
		// net bank (wish of the user, 20.12.2026): one horizontal bar per layer with its share, value and meaning
		if (mode === 'sum' && series.length > 2 && series.every(v => v.share)) return InvestChart.BankTip($tip, panel, chart, x, time, series, index);
		if (series[0].drawn && series.length > 2) lines.push(`${InvestChart.Label('net')}: <b>${InvestStats.Num(series.reduce((sum, v) => sum + (v.levels[index] ?? 0), 0))}</b>`);
		for (let v of series) if (InvestChart.Made[v.key] || v.key === 'percent') lines.push(counted(v.key, index));
		// where the Arc marks are: its level at that time (wish of the user, 21.12.2026)
		if (InvestStats.Load().chart.arc && series.some(v => v.key === 'profit')) lines.push(InvestChart.ArcText(index === axis.xs.length - 1 ? Infinity : axis.ends[index]));
		$tip.html([`<strong>${time}</strong>`].concat(lines.filter(x => x)).join('<br>'));

		InvestChart.PlaceTip($tip, panel, chart.scales.x.getPixelForValue(x));
	},


	/**
	 * Level of the own Arc at a time (own recording, GBLevels), thin and orange like its marks, without the bonus (wish of the
	 * user, 21.12.2026). Never guessed from the bonus: many levels share the same one. Empty if it was not recorded yet.
	 */
	ArcText: (time) => {
		let gb = 'X_FutureEra_Landmark1', data = InvestChart.Data,
			// once per drawing, not with every move of the mouse
			points = data.arcLevels ||= typeof GBLevels !== 'undefined' ? GBLevels.Times(gb, GBLevels.Levels(gb)) : [],
			level = points.findLast(p => p.t <= time)?.level;
		return level ? `<i style="background:#ffb539"></i><span style="color:#ffb539">${FH.t('Boxes.InvestChart.Arc')}: ${FH.t('Boxes.GreatBuildings.Level')} ${level}</span>` : '';
	},


	/**
	 * Hover view of the net bank: bars of the same scale (100 % = everything there is), value and share beside them, the meaning
	 * below in small letters, Σ at the end. Like the hover view of "spent" (FPSpent.TipHtml).
	 */
	BankTip: ($tip, panel, chart, x, time, series, index) => {
		let esc = FH.HTML.escapeHtml, sum = series.reduce((n, v) => n + (v.levels[index] ?? 0), 0),
			rows = series.slice().reverse().map(v => {
				let hint = v.hint?.[index], share = hint ? null : v.share[index], width = Math.min(100, Math.max(0, share ?? 0));
				return `<div class="is-bank-row"><span class="is-bank-name"><i style="background:${v.color}"></i>${esc(v.name)}</span>`
					+ `<span class="is-bank-bar"><i style="width:${width.toFixed(1)}%;background:${v.color}"></i></span>`
					+ `<b>${hint ? '?' : InvestChart.Text(v.levels[index], v.key)}</b><em>${share === null ? '' : Math.round(share) + ' %'}</em></div>`
					+ `<div class="is-bank-desc">${esc(FH.t('Boxes.InvestChart.Desc.' + v.key))}</div>`;
			});
		$tip.html(`<div class="is-bank-tip"><strong>${time}</strong>${rows.join('')}`
			+ `<div class="is-bank-sum">${esc(InvestChart.Label('net'))}: <b>${InvestStats.Num(sum)}</b></div></div>`);
		InvestChart.PlaceTip($tip, panel, chart.scales.x.getPixelForValue(x));
	},


	/**
	 * Beside the line, inside of the box, and not on top of the names and values.
	 */
	PlaceTip: ($tip, panel, x) => {
		let box = $('#invest-chart')[0], at = panel.offsetLeft + x, width = $tip.outerWidth();
		$tip.css({ left: Math.max(4, at + 10 + width > box.clientWidth ? at - 10 - width : at + 10), top: Math.max(2, Math.min(panel.offsetTop + 20, box.clientHeight - $tip.outerHeight() - 2)) });
	},


	/**
	 * Bands from the invested FP (left) to the reward (right), both sides have the same scale and stand on the same line as the
	 * curves beside it, so the part that rises is the profit. The values are spread evenly like the ones of an axis, the mark
	 * next to them has the colour of the band.
	 */
	DrawFan: () => {
		$('#invest-chart .is-fan').each((n, panel) => panel.dataset.flow === 'friends' ? InvestChart.DrawFriends(panel, InvestChart.Data?.friends)
			: InvestChart.DrawOut(panel));
	},


	/**
	 * Outcome: head with the switch now / over time and the chosen view.
	 */
	DrawOut: (panel) => {
		let t = key => FH.t('Boxes.InvestChart.' + key), view = InvestChart.FlowView, now = view === 'now', data = InvestChart.Data, box = $(panel).children('div')[0],
			name = v => v[0].toUpperCase() + v.slice(1);
		if (!data) return;
		// three words fill the head: no title, the legend stands in the plot (FlowLegend)
		$(panel).toggleClass('is-time', !now).children('span').attr('title', now ? t('Desc.flow') + (InvestStats.Load().days ? '\n' + t('Desc.flowDays') : '') : t('Desc.flow' + name(view)))
			.html(InvestChart.FlowViews.map(v => `<u class="is-pick${v === view ? ' on' : ''}" data-flow-view="${v}">${t('Flow.' + name(v))}</u>`).join(''));
		if (view === 'time') InvestChart.DrawFlowTime(box, data.flowPoints ||= data.flowTime());
		else if (view === 'then') InvestChart.DrawThen(box, data.thenData ||= data.flowThen());
		else InvestChart.DrawFlow(box, data.out);
	},


	/**
	 * Outcome at the start against now (wish of the user, 30.12.2026: why does the total profit rise faster?): profit per day
	 * of the first and the last ThenDays of the chosen period (not before LiveSince), unsafe = finished, safe = finished and
	 * what the running safe ones gained meanwhile. extra = the part of now that only comes from the higher boost: the same
	 * rewards with the mean boost of the start. null = too short.
	 */
	ThenData: (list, states, s, d) => {
		let now = Date.now(), start = Math.max(InvestChart.From(s), InvestChart.LiveSince), length = Math.min(InvestChart.ThenDays * InvestStats.Day, (now - start) / 2),
			rows = states.filter(r => InvestChart.Safe(r, s.size)), done = list.filter(o => !o.est && o.date),
			// reward without the boost, only what gets the boost of the Arc (gold levels have their own)
			base = o => o.g ? 0 : o.b ?? 0, arc = o => o.g ? 0 : o.rw - (o.b ?? o.rw), sum = (a, f) => a.reduce((n, o) => n + f(o), 0),
			// running safe ones at that time; before 30.12.2026 the part of the boost was not recorded: as if none were gold (est)
			stock = time => {
				let r = rows.findLast(r => r.time <= time) || rows.find(r => r.time > time);
				if (!r) return null;
				let x = InvestChart.Safe(r, s.size), boost = (ProfitTracker.BoostAt(d, r.time, false) || 0) / 100, est = typeof r.openSafeArc !== 'number',
					gain = est ? (x.fp + x.profit) * boost / (1 + boost) : r.openSafeArc;
				return { time: r.time, n: x.n, fp: x.fp, profit: x.profit, arc: gain, base: boost ? gain / boost : 0, boost: boost * 100, est: est };
			},
			open = Object.values(d.open).filter(o => o.safe),
			last = { time: now, n: open.length, fp: sum(open, o => o.fp), profit: sum(open, o => o.rw - o.fp), arc: sum(open, arc), base: sum(open, base), boost: ProfitTracker.BoostAt(d, now, false) || 0, est: false },
			part = (a, b) => {
				let days = (b.time - a.time) / InvestStats.Day, mine = done.filter(o => o.date > a.time && o.date <= b.time), res = { from: a.time, to: b.time, boost: [a.boost, b.boost], est: a.est || b.est };
				for (let key of ['unsafe', 'safe']) {
					let l = mine.filter(o => !!o.safe === (key === 'safe')), more = k => key === 'safe' ? b[k] - a[k] : 0;
					res[key] = { n: (l.length + more('n')) / days, fp: (sum(l, o => o.fp) + more('fp')) / days, profit: (sum(l, o => o.rw - o.fp) + more('profit')) / days,
						arc: (sum(l, arc) + more('arc')) / days, base: (sum(l, base) + more('base')) / days, extra: 0 };
				}
				res.profit = res.unsafe.profit + res.safe.profit;
				return res;
			};
		if (length < InvestStats.Day / 4) return null;
		let marks = [stock(start), stock(start + length), stock(now - length)];
		if (marks.some(m => !m) || marks[1].time <= marks[0].time || marks[2].time >= now) return null;
		let early = part(marks[0], marks[1]), late = part(marks[2], last);
		if (!done.some(o => o.date > marks[0].time && o.date <= marks[1].time)) return null;
		late.est ||= early.est;
		for (let key of ['unsafe', 'safe']) if (early[key].base > 0) late[key].extra = Math.max(0, late[key].arc - early[key].arc / early[key].base * late[key].base);
		return { early: early, late: late };
	},


	ThenName: (x) => moment(x.from).format('DD.') + '–' + moment(x.to).format('DD.MM.'),


	/**
	 * Two columns on one scale, safe below unsafe, the part of the higher boost hatched. A loss goes below 0.
	 */
	DrawThen: (box, data) => {
		if (!box) return;
		let w = box.clientWidth, h = box.clientHeight, near = InvestChart.Charts[0], top = (near?.chartArea?.top ?? 15) + 23, bottom = h - (near?.chartArea ? near.height - near.chartArea.bottom : 15),
			text = (x, y, value, anchor, cls = '') => `<text${cls ? ` class="${cls}"` : ''} x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" text-anchor="${anchor}">${value}</text>`;
		box.thenGeo = null;
		if (!data) {
			box.innerHTML = `<svg width="${w}" height="${h}">${text(w / 2, (top + bottom) / 2, FH.t('Boxes.InvestChart.Flow.ThenNone'), 'middle')}</svg>`;
			return;
		}
		let cols = [data.early, data.late].map(x => ['safe', 'unsafe'].flatMap(key => {
				let v = x[key].profit, extra = Math.min(x[key].extra, Math.max(0, v));
				return [{ key: key, v: v - extra }, { key: key, v: extra, more: true }].filter(p => Math.abs(p.v) >= 0.5);
			})),
			side = (c, sign) => c.reduce((n, p) => n + Math.max(0, p.v * sign), 0),
			up = Math.max(1, ...cols.map(c => side(c, 1))), down = Math.max(0, ...cols.map(c => side(c, -1))), scale = (bottom - top) / (up + down), zero = top + up * scale,
			label = v => InvestChart.FigShort(v), values = cols.flat().map(p => label(p.v)),
			room = Math.ceil(InvestChart.TextWidth(box, values.concat('+0'))) + 4, half = w / 2, wide = Math.max(8, Math.min(44, half - room - 6)),
			svg = [`<svg width="${w}" height="${h}"><defs>${['unsafe', 'safe'].map(k => `<pattern id="is-then-${k}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="${InvestChart.OutColor(k)}" fill-opacity="0.25"/><rect width="2" height="5" fill="${InvestChart.OutColor(k)}"/></pattern>`).join('')}</defs>`];
		cols.forEach((c, i) => {
			let x = i * half + Math.max(2, (half - wide - room) / 2), y = zero, low = zero, part = i ? data.late : data.early, lastText = Infinity;
			for (let p of c) {
				let size = Math.abs(p.v) * scale, from = p.v > 0 ? (y -= size) : low, mid = from + size / 2 + 3;
				if (p.v < 0) low += size;
				svg.push(`<rect x="${x.toFixed(1)}" y="${from.toFixed(1)}" width="${wide.toFixed(1)}" height="${Math.max(1, size - 1).toFixed(1)}" fill="${p.more ? `url(#is-then-${p.key})` : InvestChart.OutColor(p.key)}"/>`);
				// thin parts: the values must not run into each other, the tooltip has them all
				if (size >= 7 && Math.abs(lastText - mid) >= 9) svg.push(text(x + wide + 3, lastText = mid, label(p.v), 'start', p.v < 0 ? 'is-loss' : ''));
			}
			svg.push(text(x + wide / 2, y - 3, label(part.profit), 'middle', 'is-sum'), text(x + wide / 2, bottom + 11, i ? FH.t('Boxes.InvestChart.Friends.Now') : InvestChart.ThenName(part), i || x + wide / 2 > 24 ? 'middle' : 'start'));
		});
		svg.push(InvestChart.FlowLegend(box, 2, top - 15), `<line x1="2" x2="${w - 2}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}" stroke="rgba(255,255,255,0.25)"/></svg>`);
		box.innerHTML = svg.join('');
		box.thenGeo = data;
	},


	/**
	 * The column under the mouse: profit per day, return and number of both, what the higher boost added.
	 */
	HoverThen: (panel, x) => {
		InvestChart.Hover(null);
		let box = $(panel).children('div')[0], data = box?.thenGeo, $tip = $('#invest-chart .is-tip');
		if (!data || x === null) return $tip.hide();
		let late = x >= box.clientWidth / 2, p = late ? data.late : data.early, t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Flow.' + key), o), extra = p.unsafe.extra + p.safe.extra;
		$tip.html([`<strong>${InvestChart.ThenName(p)}</strong> · ${t('ThenBoost', { from: p.boost[0], to: p.boost[1] })}`,
			t('ThenSum', { value: InvestStats.Signed(p.profit) })].concat(['unsafe', 'safe'].map(k =>
			`<i style="background:${InvestChart.OutColor(k)}"></i>${t(k)}: <b>${InvestStats.Signed(p[k].profit)}</b>${p[k].fp > 0 ? ` (${InvestChart.FigShort(p[k].profit / p[k].fp * 100, true)})` : ''} · ${t('ThenCount', { n: InvestStats.Num(p[k].n) })}`),
			late ? t('ThenExtra', { value: InvestStats.Signed(extra), rest: InvestStats.Signed(p.profit - extra) }) : '',
			late && p.est ? `<small>${t('ThenEst')}</small>` : '').filter(Boolean).join('<br>')).show();
		InvestChart.PlaceTip($tip, panel, x);
	},


	OutColor: (key) => InvestChart.Outs.find(x => x.key === key).color,


	// both names at the top left of the plot
	FlowLegend: (box, x, y) => ['unsafe', 'safe'].map(k => {
		let name = FH.t('Boxes.InvestChart.Flow.' + k), at = x;
		x += InvestChart.TextWidth(box, [name]) + 18;
		return `<circle cx="${at + 3}" cy="${y - 3}" r="3" fill="${InvestChart.OutColor(k)}"/><text x="${at + 9}" y="${y}">${name}</text>`;
	}).join(''),


	/**
	 * Profit of the unsafe and the safe ones as two lines, the area between them has the colour of the one that is ahead.
	 */
	DrawFlowTime: (box, points) => {
		if (!box) return;
		let w = box.clientWidth, h = box.clientHeight, near = InvestChart.Charts[0],
			top = near?.chartArea?.top ?? 15, bottom = h - (near?.chartArea ? near.height - near.chartArea.bottom : 15), right = w - 4,
			text = (x, y, value, anchor) => `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" text-anchor="${anchor}">${value}</text>`;
		box.flowGeo = null;
		if (points.length < 2) {
			box.innerHTML = `<svg width="${w}" height="${h}">${text(w / 2, (top + bottom) / 2, FH.t('Boxes.InvestChart.Flow.None'), 'middle')}</svg>`;
			return;
		}
		let vs = points.flatMap(p => [p.unsafe.profit, p.safe.profit]), lo = Math.min(...vs), hi = Math.max(...vs), room = (hi - lo) * InvestChart.Room || 1;
		lo -= room;
		hi += room;
		let axis = { min: lo, max: hi }, label = v => InvestChart.FigShort(v).replace('+', '');
		InvestChart.ValueTicks(axis, 3);
		// room for the widest label, also with much bigger values
		let left = Math.max(24, Math.ceil(InvestChart.TextWidth(box, axis.ticks.map(x => label(x.value)))) + 4),
			t0 = points[0].time, t1 = points.at(-1).time,
			X = time => left + (time - t0) / Math.max(1, t1 - t0) * (right - left), Y = v => bottom - (v - lo) / (hi - lo) * (bottom - top),
			keys = ['unsafe', 'safe'], line = {}, svg = [];
		for (let k of keys) line[k] = GBLevels.Path(points.map(p => [X(p.time), Y(p[k].profit)]));
		// the area below one line, cut to what is above the other one
		let close = (k, y) => `${line[k]}L${X(t1).toFixed(2)},${y}L${X(t0).toFixed(2)},${y}Z`;
		svg.push(`<svg width="${w}" height="${h}"><defs>${keys.map(k => `<clipPath id="is-flow-above-${k}"><path d="${close(k, 0)}"/></clipPath>`).join('')}</defs>`);
		for (let { value } of axis.ticks) svg.push(`<line x1="${left}" x2="${right}" y1="${Y(value).toFixed(1)}" y2="${Y(value).toFixed(1)}" stroke="rgba(255,255,255,${value ? 0.055 : 0.25})"/>`, text(left - 3, Y(value) + 3, label(value), 'end'));
		keys.forEach((k, i) => svg.push(`<path d="${close(k, h)}" clip-path="url(#is-flow-above-${keys[1 - i]})" fill="${InvestChart.OutColor(k)}" fill-opacity="0.3"/>`));
		for (let k of keys) svg.push(`<path d="${line[k]}" fill="none" stroke="${InvestChart.OutColor(k)}" stroke-width="1.7"/>`, `<circle cx="${X(t1).toFixed(1)}" cy="${Y(points.at(-1)[k].profit).toFixed(1)}" r="2.2" fill="${InvestChart.OutColor(k)}"/>`);
		svg.push(`<line class="is-cursor" y1="${top}" y2="${bottom.toFixed(1)}" stroke="rgba(255,255,255,0.4)" visibility="hidden"/>`,
			keys.map(k => `<circle class="is-dot" data-key="${k}" r="2.5" fill="${InvestChart.OutColor(k)}" visibility="hidden"/>`).join(''),
			text(left, bottom + 11, moment(t0).format('DD.MM.'), 'start'), text(w - 1, bottom + 11, FH.t('Boxes.InvestChart.Friends.Now'), 'end'), InvestChart.FlowLegend(box, left + 3, top + 8), '</svg>');
		box.innerHTML = svg.join('');
		box.flowGeo = { X: X, Y: Y, points: points };
	},


	/**
	 * Outcome over time: profit and return of both up to the point under the mouse, and who is ahead by how much.
	 */
	HoverFlowTime: (panel, x) => {
		InvestChart.Hover(null);
		let box = $(panel).children('div')[0], geo = box?.flowGeo, $tip = $('#invest-chart .is-tip'),
			p = geo && x !== null ? geo.points.reduce((best, q) => Math.abs(geo.X(q.time) - x) < Math.abs(geo.X(best.time) - x) ? q : best) : null;
		box?.querySelectorAll('.is-cursor, .is-dot').forEach(el => el.setAttribute('visibility', p ? 'visible' : 'hidden'));
		if (!p) return $tip.hide();
		let px = geo.X(p.time), t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Flow.' + key), o), lead = Math.round(p.unsafe.profit - p.safe.profit),
			gone = p === geo.points.at(-1) ? InvestChart.Data.out.find(o => o.key === 'unsafe')?.goneFp : 0, cursor = box.querySelector('.is-cursor');
		for (let at of ['x1', 'x2']) cursor.setAttribute(at, px.toFixed(1));
		box.querySelectorAll('.is-dot').forEach(el => {
			el.setAttribute('cx', px.toFixed(1));
			el.setAttribute('cy', geo.Y(p[el.dataset.key].profit).toFixed(1));
		});
		$tip.html([`<strong>${moment(p.time).format('DD.MM.YYYY HH:mm')}</strong>`].concat(['unsafe', 'safe'].map(k =>
			`<i style="background:${InvestChart.OutColor(k)}"></i>${t(k)}: <b>${InvestStats.Signed(p[k].profit)}</b>${p[k].fp ? ` (${InvestStats.Signed(p[k].profit / p[k].fp * 100)}%)` : ''}`),
			lead ? t('Lead', { who: t(lead > 0 ? 'unsafe' : 'safe'), value: InvestStats.Num(Math.abs(lead)) }) : '',
			gone ? `<small>${t('Gone', { fp: InvestStats.Num(gone) })}</small>` : '').filter(Boolean).join('<br>')).show();
		InvestChart.PlaceTip($tip, panel, px);
	},


	DrawFlow: (box, fan) => {
		if (!box || !fan) return;
		fan = fan.filter(x => x.n).map(x => x.open ? Object.assign({}, x, { rw: 0 }) : x);
		// Outcome: net and return on the right instead of what came back
		let net = fan.some(x => x.open !== undefined),
						// no values on the left (wish of the user, 20.12.2026): the bands start at the edge, the values on the right are
			// short, their mark lies above them
			w = box.clientWidth, h = box.clientHeight, near = InvestChart.Charts[0], gap = 2, left = 2,
			// 1.6k, 29.5k, 295k, 1.2M: never more than four digits and signs
			brief = v => {
				let a = Math.abs(Math.round(v)), unit = a >= 999500 ? 'M' : a >= 1000 ? 'k' : '', n = a / (unit === 'M' ? 1e6 : unit ? 1e3 : 1);
				return n.toLocaleString(FH.t('Local'), { maximumFractionDigits: n >= 99.95 ? 0 : 1 }) + unit;
			},
			short = v => (v > 0 ? '+' : v < 0 ? '−' : '') + brief(v),
			// the two lines on the right of each band; the open ones have no outcome yet: how many are running and with how much
			// otherwise profit and return, short and in the same colour (wish of the user, 20.12.2026: what came back is gone, the
			// pale % could not be read)
			values = fan.map(x => !net ? [brief(x.rw)] : x.open ? ['⧗ ' + brief(x.n), '⧗ ' + brief(x.fp)]
				: [short(x.profit)].concat(x.fp ? short(x.profit / x.fp * 100) + '%' : [])),
			// the bands leave as much room as the widest value needs (21.12.2026: "⧗ 29.5k" lost its k at the edge)
			right = w - Math.max(net ? 32 : 28, Math.ceil(InvestChart.TextWidth(box, values.flat())) + 5),
			// same height as the plot of the other panels
			top = near?.chartArea?.top ?? 15, bottom = h - (near?.chartArea ? near.height - near.chartArea.bottom : 15), zero = Math.round(bottom) - 0.5,
			sum = key => fan.reduce((n, x) => n + x[key], 0),
			scale = (bottom - top - gap * fan.length) / Math.max(sum('fp'), sum('rw'), 1),
			column = key => {
				let y = bottom - gap * fan.length - sum(key) * scale;
				return fan.map(x => {
					let from = y, size = x[key] * scale;
					y += size + gap;
					return [from, from + Math.max(size, 1)].map(v => v.toFixed(1));
				});
			},
			a = column('fp'), b = column('rw'), mid = (left + right) / 2,
			// marks and values show the details as well, a thin band is hard to hit
			text = (x, y, value, anchor, band = '', cls = '') => `<text${band !== '' ? ` data-band="${band}"` : ''}${cls ? ` class="${cls}"` : ''} x="${x}" y="${y.toFixed(1)}" text-anchor="${anchor}">${value}</text>`,
			mark = (x, y, color, band) => `<line data-band="${band}" x1="${x}" x2="${x + 14}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${color}" stroke-width="2"/>`;
		box.innerHTML = `<svg width="${w}" height="${h}"><defs><linearGradient id="is-open-fade"><stop offset="0" stop-color="#d28e05"/><stop offset="1" stop-color="#d28e05" stop-opacity="0.05"/></linearGradient></defs>` + fan.map((x, i) => {
			let [a0, a1] = a[i], [b0, b1] = b[i], y = top + (bottom - top) * (i + 0.5) / fan.length, m = ((+b0 + +b1) / 2).toFixed(1), end = right - 14,
				// the outcome of the open ones is not known: the band runs out
				path = x.open ? `M${left},${a0} C${mid},${a0} ${mid},${m} ${end},${m} C${mid},${m} ${mid},${a1} ${left},${a1}Z`
					: `M${left},${a0} C${mid},${a0} ${mid},${b0} ${right},${b0} L${right},${b1} C${mid},${b1} ${mid},${a1} ${left},${a1}Z`,
				tx = right + 3,
				// first line of the values, the mark lies above it
				first = !net ? y + 3 : y,
				outText = values[i].map((v, line) => text(tx, first + line * 9, v, 'start', i, net && !x.open && x.profit < 0 ? 'is-loss' : '')).join('');
			return `<path data-band="${i}" fill="${x.open ? 'url(#is-open-fade)' : x.color}" d="${path}"/>`
				+ mark(tx, first - 9, x.color, i) + outText;
		}).join('') + `<line x1="${left}" x2="${right}" y1="${zero}" y2="${zero}" stroke="rgba(255,255,255,0.2)"/>`
			// output: the width of a band is FP, not profit (the user read it as profit, 19.12.2026)
			// the label of the right side runs to the edge; the left one only if both fit (20.12.2026: they ran into each other)
			+ (() => {
				let inText = FH.t('Boxes.InvestChart.Flow.In'), outText = FH.t('Boxes.InvestChart.Flow.Out');
				return ((inText.length + outText.length) * 4.6 + 8 < w ? text(left, bottom + 11, inText, 'start') : '') + text(w - 1, bottom + 11, outText, 'end');
			})() + '</svg>';
	},


	// width of the widest text in the drawings of the box (font of their svg)
	TextWidth: (box, texts) => {
		let svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), el = document.createElementNS('http://www.w3.org/2000/svg', 'text');
		box.appendChild(svg).appendChild(el);
		let width = Math.max(0, ...texts.map(text => {
			el.textContent = text;
			return el.getComputedTextLength();
		}));
		svg.remove();
		return width;
	},


	FriendsText: (v, sign = true) => {
		if (v === null || v === undefined) return '–';
		// small values keep two digits: gold BP per friend are about 0.04 a day (21.12.2026: it showed 0)
		let a = Math.abs(v), text = a >= 1000 ? InvestChart.Short(Math.round(a), 1) : a >= 10 ? FH.HTML.Format(Math.round(a)) : a >= 1 ? (Math.round(a * 10) / 10).toLocaleString(FH.t('Local'))
			: a ? a.toLocaleString(FH.t('Local'), { maximumSignificantDigits: 2 }) : '0';
		return (sign && v > 0 && text !== '0' ? '+' : v < 0 && text !== '0' ? '−' : '') + text;
	},


	// figure above the panel: how many snipe friends are worth their slot now
	FriendsFigure: (data, classes) => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Friends.' + key), o), now = data.days.at(-1);
		return `<span class="is-figure is-friends-fig${classes}" style="--line:${InvestChart.Color('friends')}" title="${FH.HTML.escapeHtml(t('FigureDesc'))}">`
			+ `<small>${t('Figure')}</small><b>${now.keep} <em>${t('OfAll', { n: now.all })}</em></b></span>`;
	},


	// figures that grow without limit stay short (rule of the project): from 10,000 1.2k, from 1,000,000 1.2M, % alike
	FigShort: (v, pct = false) => {
		if (v === null || v === undefined) return '–';
		let a = Math.abs(v), sign = v > 0 && Math.round(a * 10) ? '+' : v < 0 && Math.round(a * 10) ? '−' : '',
			text = a >= 1e6 ? (a / 1e6).toLocaleString(FH.t('Local'), { maximumFractionDigits: 1 }) + 'M'
				: a >= 1e4 ? (a / 1e3).toLocaleString(FH.t('Local'), { maximumFractionDigits: 1 }) + 'k' : InvestChart.FriendsText(a, false);
		return sign + text + (pct ? '%' : '');
	},


	/**
	 * One bar per day (keep, test, swap), now wider and apart; beside it the numbers of now, a click opens their list.
	 */
	DrawFriends: (panel, data) => {
		let box = $(panel).children('div')[0];
		if (!box || !data) return;
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Friends.' + key), o),
			w = box.clientWidth, h = box.clientHeight, near = InvestChart.Charts[0], esc = FH.HTML.escapeHtml,
			top = near?.chartArea?.top ?? 15, bottom = h - (near?.chartArea ? near.height - near.chartArea.bottom : 15),
			left = 4, right = w - 58, days = data.days, now = days.at(-1), most = Math.max(1, ...days.map(x => x.all)),
			// now as wide as 2.4 bars
			unit = (right - left - (days.length > 1 ? 3 : 0)) / (days.length - 1 + 2.4), svg = [`<svg width="${w}" height="${h}">`], bars = [];
		days.forEach((day, i) => {
			let last = i === days.length - 1, x = left + i * unit + (last && i ? 3 : 0), wide = (last ? 2.4 * unit : unit) - (last ? 0 : 1.2), y = bottom;
			bars.push({ x: x, to: x + wide, day: day });
			for (let kind of ['keep', 'test', 'swap']) {
				if (!day[kind]) continue;
				let high = day[kind] / most * (bottom - top);
				y -= high;
				svg.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0.5, wide).toFixed(1)}" height="${Math.max(0.5, high - 0.8).toFixed(1)}" fill="${InvestChart.WorthColors[kind]}"/>`);
			}
		});
		svg.push(`<line x1="${left}" x2="${right}" y1="${bottom}" y2="${bottom}" stroke="rgba(255,255,255,0.25)"/>`,
			days.length > 3 ? `<text x="${left}" y="${bottom + 11}">${moment(days[0].time).format('DD.MM.')}</text>` : '',
			`<text x="${right}" y="${bottom + 11}" text-anchor="end">${t('Now')}</text></svg>`);
		let high = Math.min(34, (bottom - top) / 3);
		box.innerHTML = svg.join('') + InvestChart.WorthKinds.map((kind, i) =>
			`<button class="is-worth-kind${InvestChart.WorthOpen === kind ? ' on' : ''}" data-worth-open="${kind}" title="${esc(t(kind + 'Desc', { n: InvestChart.WorthMin }))}" style="--line:${InvestChart.WorthColors[kind]};left:${right + 6}px;top:${(top + i * (bottom - top) / 3).toFixed(1)}px;height:${high.toFixed(1)}px"><b>${now[kind]} <i>▸</i></b><span>${t(kind)}</span></button>`).join('');
		box.worthBars = bars;
		$(panel).children('span').html(`<em>${t('Snipe')}</em><u class="is-pick on" data-worth-open="any" title="${esc(t('RulesDesc'))}">${Object.entries(data.set.rules).filter(([k, x]) => x.on).map(([k]) => t('Rule.' + k)).join(' ' + t('Or') + ' ')}</u>`);
	},


	/**
	 * Bar under the mouse: its day and how many friends were in each group.
	 */
	HoverFriends: (panel, x) => {
		InvestChart.Hover(null);
		let bars = $(panel).children('div')[0]?.worthBars, $tip = $('#invest-chart .is-tip'), t = key => FH.t('Boxes.InvestChart.Friends.' + key),
			bar = x === null ? null : bars?.find((b, i) => x >= b.x && x < (bars[i + 1]?.x ?? b.to));
		if (!bar) return $tip.hide();
		$tip.html([`<strong>${bar.day.live ? t('Now') : moment(bar.day.time).format('DD.MM.YYYY')}</strong> · ${FH.helper.str.Replacer(t('OfAll'), { n: bar.day.all })}`]
			.concat(InvestChart.WorthKinds.toReversed().map(kind => `<i style="background:${InvestChart.WorthColors[kind]}"></i>${t(kind)}: <b>${bar.day[kind]}</b>`), bar.day.live ? `<small>${t('LiveDesc')}</small>` : []).join('<br>')).show();
		InvestChart.PlaceTip($tip, panel, x);
	},


	/**
	 * Another choice: only the friends panel, its figure and its list are drawn again, from the same bookings.
	 */
	WorthDraw: () => {
		let from = InvestChart.WorthFrom, panel = $('#invest-chart .is-friends')[0];
		if (!from) return;
		let data = InvestChart.Worth(from.all, from.d, from.s), $figure = $('#invest-stats .is-friends-fig');
		if (InvestChart.Data) InvestChart.Data.friends = data;
		if ($figure.length) $figure.replaceWith(InvestChart.FriendsFigure(data, $figure.hasClass('on') ? ' on' : ''));
		if (panel) InvestChart.DrawFriends(panel, data);
		InvestChart.WorthList();
	},


	/**
	 * List of a group beside the panel: what counts (click: on / off, its minimum: the next one), the friends with their values
	 * per week, the star keeps one for good. Only shows, removing a friend is up to the player.
	 */
	WorthList: () => {
		let $old = $('#invest-stats .is-worth'), scroll = $old.attr('data-kind') === InvestChart.WorthOpen ? $old.children('div').last().scrollTop() || 0 : 0,
			kind = InvestChart.WorthOpen, data = InvestChart.Data?.friends, panel = $('#invest-chart .is-friends')[0];
		$old.remove();
		if (!kind || !data || !panel) return;
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Friends.' + key), o), esc = FH.HTML.escapeHtml, rules = data.set.rules, keys = Object.keys(rules),
			num = v => InvestChart.FigShort(v).replace('+', ''),
			// how far above or below the best of its minimums
			rank = f => Math.max(...keys.filter(k => rules[k].on).map(k => f.v[k] / rules[k].min)),
			list = data.list.filter(f => f.kind === kind).sort(kind === 'keep' ? (a, b) => b.pin - a.pin || rank(b) - rank(a) : kind === 'swap' ? (a, b) => rank(a) - rank(b) : (a, b) => a.n - b.n || b.running - a.running),
			$list = $(`<div class="is-worth" data-kind="${kind}" style="--line:${InvestChart.WorthColors[kind]}"><strong>${t(kind + 'Title')}</strong><div class="is-worth-rules"><small>${t('PerWeek')}</small>${keys.map(k =>
				`<span class="${rules[k].on ? 'on' : ''}"><u data-worth-rule="${k}" title="${esc(t('Rule.' + k + 'Desc'))}">${t('Rule.' + k)}</u><u data-worth-min="${k}" title="${esc(t('MinDesc'))}">≥ ${num(rules[k].min)}</u></span>`).join('')}<u class="is-worth-close" data-worth-open="${kind}">×</u></div>`
				+ `<div><table><thead><tr><th>${t('Player')}</th>${keys.map(k => `<th>${t('Rule.' + k)}</th>`).join('')}<th>${t('Running')}</th><th></th></tr></thead><tbody>${list.map(f => `<tr><td title="${esc(f.name)}">${esc(f.name)}</td>`
				+ keys.map(k => `<td class="${!rules[k].on ? 'is-off' : f.v[k] >= rules[k].min ? 'is-good' : Math.round(f.v[k]) < 0 ? 'is-loss' : ''}">${num(f.v[k])}</td>`).join('')
				+ `<td>${f.running}</td><td class="is-worth-pin${f.pin ? ' on' : ''}" data-worth-pin="${f.id}" title="${esc(t('PinDesc'))}">★</td></tr>`).join('')}</tbody></table></div></div>`).appendTo('#invest-stats'),
			stats = $('#invest-stats')[0].getBoundingClientRect(), at = panel.getBoundingClientRect(), body = $('#InvestmentBody')[0].getBoundingClientRect(),
			top = ($('#invest-stats .is-figures')[0]?.getBoundingClientRect().top ?? at.top) - stats.top + 2, free = at.right - stats.left + 6,
			room = stats.width - free - 4, wide = Math.min(320, room >= 280 ? room : stats.width - 8);
		$list.css({ top: top, width: wide, height: Math.max(120, body.bottom - stats.top - top - 6),
			// right of the panel, left of it if there is no room
			left: room >= 280 ? free : Math.max(4, at.left - stats.left - wide - 6) });
		$list.children('div').last().scrollTop(scroll);
	},


	/**
	 * Details of a band: in → out, then profit and loss of the single investments and what is left of both.
	 */
	HoverFan: (index, panel, x) => {
		InvestChart.Hover(null);
		let band = InvestChart.Data?.[panel.dataset.flow]?.filter(x => x.n)[index], $tip = $('#invest-chart .is-tip').toggle(!!band);
		if (!band) return;
		let t = key => FH.t('Boxes.InvestChart.' + key), profit = band.rw - band.fp,
			minus = n => n < 0 ? '−' + InvestStats.Num(-n) : '0';
		if (band.open) {
			$tip.html([`<strong>${FH.HTML.escapeHtml(band.name)}</strong>`, FH.helper.str.Replacer(t('Count'), { n: InvestStats.Num(band.n) }),
				FH.helper.str.Replacer(t('Open'), { fp: InvestStats.Num(band.fp) })].join('<br>') + InvestChart.SizeBars(band));
			return InvestChart.PlaceTip($tip, panel, x);
		}
		$tip.html([`<strong>${FH.HTML.escapeHtml(band.name)}</strong>`,
			`${InvestStats.Num(band.fp)} → <b>${InvestStats.Num(band.rw)}</b>`,
			`${t('Gain')}: ${InvestStats.Signed(band.plus)} · ${t('Loss')}: ${minus(band.minus)}`,
			`${t('Net')}: <b>${InvestStats.Signed(profit)}</b>${band.fp ? ` (${InvestStats.Signed(profit / band.fp * 100)}%)` : ''}`,
			band.done === undefined ? FH.helper.str.Replacer(t('Count'), { n: InvestStats.Num(band.n) })
				: FH.helper.str.Replacer(t('Counted'), { done: InvestStats.Num(band.done), safe: InvestStats.Num(band.safe) }),
			band.gone ? FH.helper.str.Replacer(t('Gone'), { n: InvestStats.Num(band.gone), fp: InvestStats.Num(band.goneFp) }) : ''].filter(Boolean).join('<br>') + InvestChart.SizeBars(band));
		InvestChart.PlaceTip($tip, panel, x);
	},


	/**
	 * Index of the time under the mouse on an axis, null if none or outside of it (the net bank has a shorter one).
	 */
	At: (xs) => {
		let t = InvestChart.Active;
		if (t === null || !xs?.length || t < xs[0] || t > xs.at(-1)) return null;
		return xs.reduce((best, x, i) => Math.abs(x - t) < Math.abs(xs[best] - t) ? i : best, 0);
	},


	/**
	 * Net bank: where the points are drawn. One hour is only 2-3 px wide and now is at most one hour after the last step, so a
	 * jump of now was thinner than a pixel right after the full hour. Now gets a whole step to rise or fall and stays for
	 * the rest of NetNow (wish of the user, 21.12.2026). Only the drawing: xs, tooltip and values keep the real time.
	 * One place more than xs, the last one repeats the value of now; null with too few points.
	 */
	Places: (xs) => {
		if (xs.length < 3) return null;
		let last = xs.at(-2), step = last - xs.at(-3);
		return xs.slice(0, -1).concat([last + step, last + InvestChart.NetNow * step]);
	},


	TimeText: (index, axis = InvestChart.Data.axis) => {
		let { mode } = InvestChart.Data, x = axis.xs[index];
		// the points are the ends of the steps: midnight belongs to the day before
		return mode === 'sum' ? moment(x - (axis.days && index ? 1 : 0)).format(axis.days ? 'DD.MM.YYYY' : 'DD.MM.YYYY HH:mm')
			: moment(x).format('DD.MM.YYYY') + (mode === 'week' ? ' – ' + moment(axis.ends[index]).format('DD.MM.YYYY') : '');
	},


	/**
	 * Small box below the button: a value over time; finished and running investments are two lines in one chart (wish of the
	 * user, 21.12.2026), both are numbers of investments.
	 */
	ShowRatio: (kind) => {
		clearTimeout(InvestChart.OpenTimer);
		if (InvestChart.Open?.kind === kind) return;
		InvestChart.HideRatio();
		// the tab was left or the window lost the focus before the timer ran (wish of the user, 20.12.2026)
		if (!$('#invest-stats').is(':visible') || !document.hasFocus()) return;
		let button = $(`#invest-stats [data-chart-ratio="${kind}"]`)[0],
			views = (kind === 'inv' ? InvestChart.InvViews : [kind]).map(key => ({ key: key, points: InvestChart.OwnPoints(key), active: null })).filter(v => v.points.length);
		if (!button || !views.length) return;
		let $stats = $('#invest-stats'), $view = $('<div class="is-ratio"><div class="is-view"><span></span><div><canvas></canvas></div></div></div>').appendTo($stats),
			body = $('#InvestmentBody')[0].getBoundingClientRect(), stats = $stats[0].getBoundingClientRect(), at = button.getBoundingClientRect(),
			size = Math.max(120, Math.min(180, body.bottom - at.bottom - 10)),
			// two lines: wider, both names stand above
			width = views.length > 1 ? Math.min(280, stats.width - 8) : size;
		$view.css({ width: width, height: size, top: at.bottom - stats.top + 4, left: Math.max(4, Math.min(at.left - stats.left, stats.width - width - 4)) });
		InvestChart.Open = { kind: kind, views: views };
		InvestChart.Open.chart = new Chart($view.find('canvas')[0], InvestChart.OwnConfig(views));
		InvestChart.OwnHeads();
	},


	/**
	 * Closes the view and forgets a pinned one: leaving the tab, the town hall or the window, opening the box.
	 */
	CloseRatio: () => {
		InvestChart.Pinned = false;
		$('#invest-stats [data-chart-ratio]').removeClass('btn-active');
		InvestChart.HideRatio();
		InvestChart.WorthOpen = null;
		$('#invest-stats .is-worth').remove();
		$('#invest-stats .is-worth-kind').removeClass('on');
	},


	HideRatio: () => {
		clearTimeout(InvestChart.OpenTimer);
		InvestChart.Open?.chart?.destroy();
		InvestChart.Open = null;
		$('#invest-stats .is-ratio').remove();
	},


	OwnColor: (key) => InvestChart.Colors[InvestChart.OwnViews[key].color],


	// at most three digits: 1,2M, 950K, 210
	OwnText: (v) => {
		let a = Math.abs(v), local = FH.t('Local'), f = (n, d) => n.toLocaleString(local, { maximumFractionDigits: d });
		return a >= 1e9 ? f(v / 1e9, a >= 1e10 ? 0 : 1) + 'B' : a >= 1e6 ? f(v / 1e6, a >= 1e7 ? 0 : 1) + 'M' : a >= 1e4 ? f(v / 1e3, 0) + 'K' : f(v, 0);
	},


	/**
	 * Own points, battles, blueprints or goods over time: the rows themselves (not the time steps of the big curves), so a
	 * jump stays a jump (19.12.2026: the user saw a straight line). From the value at the start of the period on, up to the
	 * last row; more than MaxOwn rows keep the last row of each step. The time before the recording is reconstructed
	 * (tracking, est, or Goods) and drawn the same.
	 */
	MaxOwn: 400,
	OwnPoints: (key, days = InvestStats.Load().days) => {
		let rows = InvestChart.Own.filter(r => typeof r[key] === 'number');
		if (!rows.length) return [];
		let start = Math.max(rows[0].time, days ? Date.now() - days * InvestStats.Day : 0),
			before = rows.findLast(r => r.time <= start) || rows[0],
			points = [{ x: start, y: before[key] }].concat(rows.filter(r => r.time > start).map(r => ({ x: r.time, y: r[key] })));
		if (points.length > InvestChart.MaxOwn) {
			let step = (points.at(-1).x - start) / InvestChart.MaxOwn, kept = new Map();
			for (let p of points) kept.set(Math.floor((p.x - start) / step), p);
			points = [points[0], ...[...kept.values()].filter(p => p !== points[0])];
		}
		return points;
	},


	/**
	 * Name and value of each line above the open view, with the mouse on it the time too.
	 */
	OwnHeads: () => {
		let { views, chart, kind } = InvestChart.Open, t = text => FH.t('Boxes.InvestChart.' + text), first = views[0];
		$('#invest-stats .is-view > span').attr('title', t('Desc.' + kind)).html(views.map(({ key, points, active }) => {
			let p = points[active ?? points.length - 1], growth = p.y - points[0].y;
			return `<i style="background:${InvestChart.OwnColor(key)}"></i>${FH.HTML.escapeHtml(t('Metric.' + key))} <b>${InvestChart.OwnViews[key].inv ? InvestChart.OwnText(p.y) : InvestStats.Num(p.y)}</b>`
				+ (active === null ? ` (${growth >= 0 ? '+' : ''}${InvestChart.OwnText(growth)})` : '');
		}).join(' ') + (first.active === null ? '' : ` · ${moment(InvestChart.Open.time ?? first.points[first.active].x).format('DD.MM. HH:mm')}`));
		chart.draw();
	},


	// views: one line each, active = index of its point under the mouse, null = the last one
	OwnConfig: (views) => {
		let ink = 'rgba(216,207,196,0.75)', min = Math.min(...views.map(v => v.points[0].x)), max = Math.max(...views.map(v => v.points.at(-1).x)), days = max - min > 3 * InvestStats.Day,
			ticks = { color: ink, font: { size: 9 }, autoSkip: false, maxRotation: 0 };
		return {
			type: 'line',
			data: { datasets: views.map(view => [InvestChart.OwnColor(view.key), view.points, view]).map(([color, points, view]) => ({
				// straight lines between the rows: a jump in 30 minutes must look like one
				data: points, borderColor: color, borderWidth: 2, tension: 0, clip: 8,
				backgroundColor: InvestChart.Fill(color, views.length > 1 ? '30' : '50'), fill: 'origin',
				pointBackgroundColor: color, pointBorderColor: '#2a2522', pointBorderWidth: 1.5,
				pointRadius: ctx => ctx.dataIndex === (view.active ?? points.length - 1) ? 4 : 0
			})) },
			options: {
				animation: false, responsive: true, maintainAspectRatio: false, events: [],
				layout: { padding: { top: 6, right: 8 } },
				plugins: { legend: { display: false }, tooltip: { enabled: false } },
				scales: {
					x: { type: 'time', min: min, max: max, border: { display: false }, afterBuildTicks: InvestChart.TimeTicks,
						ticks: { ...ticks, padding: 2, callback: v => moment(v).format(days ? 'DD.MM.' : 'HH:mm') }, grid: { display: false, drawTicks: false } },
					y: { bounds: 'data', border: { display: false }, afterBuildTicks: InvestChart.ValueTicks,
						// fitted to the curve like the other ones, 0 does not have to be in it
						afterDataLimits: axis => {
							let room = (axis.max - axis.min) * InvestChart.Room || Math.abs(axis.max) * InvestChart.Room || 1;
							axis.max += room;
							axis.min -= room;
						},
						ticks: { ...ticks, callback: v => InvestChart.OwnText(v) },
						grid: { drawTicks: false, color: 'rgba(255,255,255,0.055)' } }
				}
			}
		};
	},


	Destroy: () => {
		InvestChart.HideRatio();
		for (let chart of InvestChart.Charts) chart.destroy();
		InvestChart.Charts = [];
		InvestChart.Data = InvestChart.Active = null;
	},


	/**
	 * @param id render id of the tab, a newer rendering cancels this one
	 */
	Draw: async (all, d, s, id) => {
		try { await FH.helper.loadChartJS(); }
		catch (e) { console.warn('[InvestChart]', e); }
		let $box = $('#invest-chart');
		if (id !== InvestStats.RenderId || !$box.length || typeof Chart === 'undefined') return;

		let data = InvestChart.Data = InvestChart.Series(all, InvestChart.Rows, d, s),
			panels = InvestChart.Kinds.map(k => data.series.filter(x => x.group === k)).filter(p => p.length),
			// the names in the first panel need the whole line, so the Arc marks have their labels above the profit
			labels = Math.max(0, panels.findIndex(p => p[0].group === 'flow')),
			t = key => FH.t('Boxes.InvestChart.' + key),
			flow = (key, title, desc) => `<div class="is-fan" data-flow="${key}"><span title="${FH.HTML.escapeHtml(desc)}">${title}</span><div></div></div>`,
			parts = panels.map(p => `<div class="is-panel${p[0].pale ? ' is-pale' : ''}"><span></span><div><canvas></canvas></div></div>`
),
			flowAt = panels.findIndex(p => p[0].group === 'flow'), spentAt = panels.findIndex(p => p[0].group === 'spent');
		// the friends: right of the profit, otherwise before the spent ones
		if (s.chart.metrics.includes('friends')) {
			let friends = `<div class="is-fan is-friends" data-flow="friends"><span title="${FH.HTML.escapeHtml(t('Friends.Desc'))}"></span><div></div></div>`;
			if (flowAt >= 0) parts[flowAt] += friends;
			else parts.splice(spentAt < 0 ? parts.length : spentAt, 0, friends);
		}
		// how they ended: right of the profit, otherwise before the spent ones
		if (s.chart.metrics.includes('out')) {
			let out = flow('out', t('Metric.flow'), t('Desc.flow') + (s.days ? '\n' + t('Desc.flowDays') : ''));
			if (flowAt >= 0) parts[flowAt] += out;
			else parts.splice(spentAt < 0 ? parts.length : spentAt, 0, out);
		}
		$box.html(parts.join('') + '<div class="is-tip"></div>');
		// new panels need their height even at the same size
		$box[0].fitKey = null;
		InvestChart.Fit();
		// net bank: only its own last days on its own axis, moving along (20.12.2026)
		let netAxis = null;
		if (data.mode === 'sum' && panels[0]?.[0].kind === 'bank') {
			let days = InvestChart.NetOwn(s) || s.days;
			netAxis = data.axis;
			if (days !== s.days) {
				let net = InvestChart.Series(all, InvestChart.Rows, d, Object.assign({}, s, { days: days, step: InvestChart.NetSteps[days], chart: Object.assign({}, s.chart, { metrics: ['net'] }) }));
				panels[0] = net.series.filter(x => x.group === 'bank');
				netAxis = net.axis;
			}
			InvestChart.Stack(panels[0], netAxis.xs, s.chart.net);
			netAxis = Object.assign({}, netAxis, { net: days, places: InvestChart.Places(netAxis.xs) });
		}
		panels.forEach((p, i) => {
			let axis = i === 0 && netAxis ? netAxis : data.mode === 'sum' && p[0].rate ? Object.assign({}, data.axis, { places: InvestChart.BarPlaces(data.axis) }) : data.axis,
				chart = new Chart($box.find('canvas')[i], InvestChart.Config(axis, p, s.chart, d.boosts || [], i === labels));
			chart.investSeries = p;
			chart.investAxis = axis;
			InvestChart.Charts.push(chart);
		});
		// now the height of the plots is known
		InvestChart.DrawFan();
		InvestChart.Heads();
		// the names take room from the labels of the Arc marks
		InvestChart.Charts[labels]?.draw();
		if (InvestChart.Pinned) InvestChart.ShowRatio(InvestChart.Pinned);
		InvestChart.WorthList();
	},


	// vertical gradient of the series colour, strong at the line and gone at the bottom
	Fill: (color, strength) => (ctx) => {
		let area = ctx.chart.chartArea;
		if (!area) return 'transparent';
		let g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
		g.addColorStop(0, color + strength);
		g.addColorStop(1, color + '00');
		return g;
	},


	/**
	 * Three or four round values (0 only if it is in the range), the curve uses the whole height (the built-in ones waste up to half of it).
	 */
	ValueTicks: (axis, parts = 3.5) => {
		let raw = (axis.max - axis.min) / parts,
			power = 10 ** Math.floor(Math.log10(raw)),
			step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= raw) || raw;
		axis.ticks = [];
		for (let i = Math.ceil(axis.min / step); i * step <= axis.max; i++) axis.ticks.push({ value: +(i * step).toPrecision(12) });
	},


	/**
	 * Evenly spaced times, as many as fit.
	 */
	FewDays: (span) => span > InvestStats.Day && span <= 4 * InvestStats.Day,


	TimeTicks: (axis, net) => {
		let span = axis.max - axis.min;
		if (InvestChart.FewDays(span)) {
			// every midnight; in the net bank not under its label at the right end
			let ticks = [];
			for (let m = moment(axis.min).startOf('day').add(1, 'day'); +m <= axis.max; m.add(1, 'day')) ticks.push(+m);
			axis.ticks = ticks.filter(x => !net || (axis.max - x) / span * axis.width > 46).map(x => ({ value: x }));
			return;
		}
		let
			unit = span > 3 * InvestStats.Day ? 'day' : 'hour',
			n = Math.max(2, Math.floor(axis.width / 80)),
			times = Array.from({ length: n }, (x, i) => +moment(axis.min + span * (i + 0.5) / n).startOf(unit));
		axis.ticks = [...new Set(times)].filter(x => x >= axis.min).map(x => ({ value: x }));
	},


	Short: (v, digits = 2) => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString(FH.t('Local'), { maximumFractionDigits: digits }) + 'k' : v.toLocaleString(FH.t('Local')),


	/**
	 * Background of the return strip below the profit.
	 */
	StripBack: () => ({
		id: 'investStrip',
		beforeDatasetsDraw: (chart) => {
			let scale = chart.scales.pct, area = chart.chartArea, ctx = chart.ctx;
			if (!scale) return;
			ctx.save();
			ctx.fillStyle = 'rgba(0,0,0,0.16)';
			ctx.fillRect(area.left, scale.top, area.right - area.left, scale.bottom - scale.top);
			ctx.restore();
		}
	}),


	// labels = with the labels of the Arc marks
	Config: ({ xs, days, net, places }, series, c, boosts, labels) => {
		let sum = c.mode === 'sum',
			// never more than MaxSteps, so the bars of a total do not get thinner and thinner
			rate = sum && series[0].rate,
			// day / week: curves as well, one point per day or week (wish of the user, 19.12.2026)
			bars = rate,
			ink = 'rgba(216,207,196,0.75)',
			stack = sum && series[0].kind === 'bank',
			// net bank in shares (100 %), see Stack
			share = stack && c.net !== 'fp',
			start = xs[0],
			// return as a strip below the profit, on its own scale
			pct = series.find(x => x.kind === 'pct'), strip = !!pct && series.length > 1;
		if (pct) pct.axis = strip ? 'pct' : 'y';
		let datasets = series.map((x, n) => {
				let data = (places ?? xs).map((t, i) => ({ x: t, y: (x.drawn ?? x.values)[Math.min(i, xs.length - 1)] })), axis = x.axis ?? 'y';
				if (bars) return { type: 'bar', data: data, yAxisID: axis, grouped: !strip, backgroundColor: ctx => x.color + (InvestChart.Active === null || ctx.dataIndex === InvestChart.At(xs) ? 'ff' : 'b0'), borderRadius: 2, barThickness: rate ? 'flex' : undefined, maxBarThickness: 16, categoryPercentage: 0.8, barPercentage: 0.9 };
				if (stack) return {
					// 100 %: straight between the points, curves of neighbouring layers could cross (20.12.2026)
					type: 'line', data: data, borderColor: !share && n === series.length - 1 ? InvestChart.TopEdge : '#2d2825', borderWidth: !share && n === series.length - 1 ? 1.5 : 1, spanGaps: true, ...(share ? { tension: 0 } : { cubicInterpolationMode: 'monotone' }),
					backgroundColor: x.color + 'c8', fill: n ? '-1' : 'origin', pointRadius: 0
				};
				let few = x.values.filter(v => v !== null).length < 3;
				return {
					type: 'line', data: data, yAxisID: axis,
					borderColor: x.color, borderWidth: 2, borderCapStyle: 'round', borderJoinStyle: 'round',
					// monotone: rounded, but never above or below the real values
					cubicInterpolationMode: 'monotone', spanGaps: true,
					backgroundColor: InvestChart.Fill(x.color, series.length > 1 ? '38' : '66'), fill: axis === 'pct' ? false : 'origin',
					// only the current end is marked
					pointRadius: ctx => few && ctx.raw?.y !== null || ctx.dataIndex === xs.length - 1 ? 3.5 : !sum && ctx.raw?.y !== null && xs.length <= InvestChart.MaxBars ? 2 : 0,
					pointBackgroundColor: x.color, pointBorderColor: '#2a2522', pointBorderWidth: 1.5, clip: 8
				};
			});
		// fitted to the curve, the same room above and below, 0 does not have to be in it
		let scale = (x, parts) => ({
				afterDataLimits: axis => {
					// bars start at 0 (Chart.js), changes per day / week are read against 0: it must be in the range
					if (bars || !sum) {
						axis.min = Math.min(axis.min, 0);
						axis.max = Math.max(axis.max, 0);
					}
					let room = (axis.max - axis.min) * InvestChart.Room || Math.abs(axis.max) * InvestChart.Room || 1;
					axis.max += room;
					axis.min -= room;
				},
				afterBuildTicks: axis => InvestChart.ValueTicks(axis, parts),
				bounds: 'data', border: { display: false },
				ticks: { color: ink, font: { size: 9 }, autoSkip: false, callback: v => InvestChart.Short(v) + (x?.kind === 'pct' ? '%' : '') },
				grid: { drawTicks: false, color: ctx => ctx.tick.value === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.055)' }
			}),
			// stacked: Chart.js puts the first one at the bottom (tried on 19.12.2026)
			scales = strip ? {
				// low strip: fewer labels
				pct: { ...scale(pct, 2), stack: 'flow', stackWeight: InvestChart.Strip.weight },
				y: { ...scale(series.find(x => x !== pct)), stack: 'flow', stackWeight: 1 - InvestChart.Strip.weight }
			} : { y: share ? {
				// 100 % surface: fixed scale, no room
				min: 0, max: 100, border: { display: false },
				afterBuildTicks: axis => { axis.ticks = [0, 25, 50, 75, 100].map(v => ({ value: v })); },
				ticks: { color: ink, font: { size: 9 }, autoSkip: false, callback: v => v + '%' },
				grid: { drawTicks: false, color: 'rgba(255,255,255,0.055)' }
			} : scale(series[0]) };
		return {
			data: { datasets: datasets },
			options: {
				// the mouse is handled for all panels together (Hover)
				animation: false, responsive: true, maintainAspectRatio: false, events: [],
				layout: { padding: { top: 15, right: 10 } },
				plugins: { legend: { display: false }, tooltip: { enabled: false } },
				scales: {
					x: {
						type: 'time', min: start, max: (places ?? xs).at(-1), offset: bars,
						afterBuildTicks: axis => InvestChart.TimeTicks(axis, net !== undefined),
						// 1–4 days: the days with weekday at midnight (net bank, 20.12.2026: the hours alone were unclear)
						ticks: { color: ink, font: { size: 9 }, padding: 2, maxRotation: 0, autoSkip: false, callback: v => moment(v).format(xs.at(-1) - start > 300 * InvestStats.Day ? 'MM.YY'
							: InvestChart.FewDays(xs.at(-1) - start) ? 'dd D.' : days || xs.at(-1) - start > 3 * InvestStats.Day ? 'DD.MM.' : 'HH:mm') },
						grid: { display: false, drawTicks: false }, border: { display: false }
					},
					...scales
				}
			},
			plugins: [InvestChart.Crosshair(xs, bars ? [] : series, places)].concat(strip ? [InvestChart.StripBack()] : [], share ? [InvestChart.Frame()] : [], net !== undefined ? [InvestChart.NetLabel(net, series, share)] : [], c.arc && labels ? [InvestChart.ArcMarks(xs, boosts, c.mode, labels)] : [])
		};
	},


	/**
	 * Net bank: what the x axis shows ("net · 3d") at its right end, like the labels below the outcome; in shares also the
	 * size of the 100 % at the top (all layers, at the mouse or now), so the growth is not lost (wish of the user, 20.12.2026).
	 */
	NetLabel: (days, series, share) => ({
		id: 'investNet',
		afterDatasetsDraw: (chart) => {
			let a = chart.chartArea, ctx = chart.ctx, i = InvestChart.At(chart.investAxis?.xs) ?? series[0].levels.length - 1,
				total = series.reduce((sum, x) => sum + Math.max(x.levels[i] ?? 0, 0), 0);
			ctx.save();
			ctx.font = '9px sans-serif';
			ctx.fillStyle = 'rgba(216,207,196,0.75)';
			ctx.textAlign = 'right';
			ctx.textBaseline = 'top';
			ctx.fillText(FH.t('Boxes.InvestChart.NetAxis') + (days ? ' · ' + FH.helper.str.Replacer(FH.t('Boxes.InvestChart.NetAxisDays'), { n: days }) : ''), a.right, a.bottom + 3);
			if (share && total) {
				ctx.textAlign = 'left';
				ctx.fillStyle = 'rgba(255,255,255,0.85)';
				ctx.fillText(InvestChart.Short(Math.round(total), 1), a.left + 3, a.top + 3);
			}
			ctx.restore();
		}
	}),


	/**
	 * Thin frame around the 100 % surface, so its edges look clean (wish of the user, 20.12.2026).
	 */
	Frame: () => ({
		id: 'investFrame',
		afterDatasetsDraw: (chart) => {
			let a = chart.chartArea, ctx = chart.ctx;
			ctx.save();
			ctx.strokeStyle = 'rgba(216,207,196,0.35)';
			ctx.lineWidth = 1;
			ctx.strokeRect(Math.round(a.left) + 0.5, Math.round(a.top) + 0.5, Math.round(a.right - a.left) - 1, Math.round(a.bottom - a.top) - 1);
			ctx.restore();
		}
	}),


	/**
	 * Line at the time under the mouse, with a dot on every curve that has a value there.
	 */
	Crosshair: (xs, series, places) => ({
		id: 'investCrosshair',
		afterDatasetsDraw: (chart) => {
			let i = InvestChart.At(xs);
			if (i === null) return;
			let x = chart.scales.x.getPixelForValue((places ?? xs)[i]), ctx = chart.ctx;
			InvestChart.VLine(chart, x, 'rgba(255,255,255,0.4)', []);
			for (let v of series) {
				let y = (v.drawn ?? v.values)[i];
				if (y === null) continue;
				ctx.save();
				ctx.beginPath();
				ctx.arc(x, chart.scales[v.axis ?? 'y'].getPixelForValue(y), 4, 0, 2 * Math.PI);
				ctx.fillStyle = v.color;
				ctx.strokeStyle = '#2a2522';
				ctx.lineWidth = 1.5;
				ctx.fill();
				ctx.stroke();
				ctx.restore();
			}
		}
	}),


	VLine: (chart, x, color, dash) => {
		let ctx = chart.ctx, area = chart.chartArea;
		ctx.save();
		ctx.strokeStyle = color;
		ctx.setLineDash(dash);
		ctx.beginPath();
		ctx.moveTo(x, area.top);
		ctx.lineTo(x, area.bottom);
		ctx.stroke();
		ctx.restore();
	},


	/**
	 * Vertical marks where the own Arc bonus has changed; marks close to each other share the label of the last one.
	 */
	ArcMarks: (xs, boosts, mode, labels) => ({
		id: 'investArc',
		afterDatasetsDraw: (chart) => {
			let marks = boosts.slice(1).filter((b, i) => b.c !== boosts[i].c).map(b => ({
				text: FH.t('Boxes.InvestChart.Arc') + ' ' + b.c + '%',
				x: b.t >= xs[0] ? chart.scales.x.getPixelForValue(mode === 'sum' ? b.t : InvestChart.Bucket(b.t, mode)) : NaN
			})).filter(m => m.x >= chart.chartArea.left && m.x <= chart.chartArea.right);
			marks.forEach((m, i) => {
				InvestChart.VLine(chart, m.x, 'rgba(255,181,57,0.35)', [2, 4]);
				// no label in the plot any more (wish of the user, 21.12.2026): "Arc" stands in the head beside the other names
				if (true) return;
				let ctx = chart.ctx;
				ctx.save();
				ctx.fillStyle = '#ffb539';
				ctx.font = '10px sans-serif';
				let right = m.x > chart.chartArea.right - 60;
				ctx.textAlign = right ? 'right' : 'left';
				// the names of the values sit at the left end. Width of their text, not of the line: it spans the whole panel since
				// 20.12.2026 and pushed the label out of the chart (it was gone)
				let range = document.createRange();
				range.selectNodeContents(chart.canvas.parentNode.previousElementSibling);
				let names = range.getBoundingClientRect().width;
				ctx.fillText(m.text, Math.min(chart.width - 2, Math.max(m.x, names + 10 + (right ? ctx.measureText(m.text).width : 0))), chart.chartArea.top - 4);
				ctx.restore();
			});
		}
	}),


	Set: (change) => InvestStats.Set({ chart: Object.assign(InvestStats.Load().chart, change) }),


	Bind: ($box) => {
		// new states while the chart is open
		clearInterval(InvestChart.Timer);
		InvestChart.Timer = setInterval(() => {
			if ($('#invest-chart').is(':visible') && !$('#invest-stats:hover').length) InvestStats.Refresh();
		}, 60000);
		InvestChart.Observer?.disconnect();
		InvestChart.Observer = new ResizeObserver(() => InvestChart.Fit());
		InvestChart.Observer.observe($('#InvestmentBody')[0]);
		InvestChart.Observer.observe($box[0]);
		$box.on('click', '[data-chart-mode]', function () { InvestChart.Set({ mode: this.dataset.chartMode }); })
			.on('click', '[data-chart-arc]', () => InvestChart.Set({ arc: !InvestStats.Load().chart.arc }))
			.on('click', '[data-chart-metric]', function () {
				let m = InvestChart.Metrics[this.dataset.chartMetric].panel ?? this.dataset.chartMetric, c = InvestStats.Load().chart,
					// profit and its return share one figure (21.12.2026)
					both = m === 'profit' ? ['profit', 'percent'] : [m],
					metrics = c.metrics.includes(m) ? c.metrics.filter(x => !both.includes(x)) : c.metrics.concat(both);
				// at least one value stays
				if (metrics.length) InvestChart.Set({ metrics: Object.keys(InvestChart.Metrics).filter(x => metrics.includes(x)) });
			})
			.on('mousemove', '.is-panel', function (e) {
				let chart = InvestChart.Charts[$(this).index('#invest-chart .is-panel')], xs = chart?.investAxis?.xs, places = chart?.investAxis?.places ?? xs;
				if (!chart || !xs) return;
				let time = chart.scales.x.getValueForPixel(e.clientX - chart.canvas.getBoundingClientRect().left),
					near = xs.reduce((best, x, i) => Math.abs(places[i] - time) < Math.abs(places[best] - time) ? i : best, 0);
				// the time of the nearest point of this panel, the other panels show their point nearest to it
				InvestChart.Hover(xs[near], this);
			})
			.on('mouseleave', '#invest-chart', () => InvestChart.Hover(null))
			.on('click', '[data-chart-ratio]', function () {
				let kind = this.dataset.chartRatio;
				InvestChart.Pinned = InvestChart.Pinned === kind ? false : kind;
				// braces: toggle returns false and that would end each() after the first one
				$('#invest-stats [data-chart-ratio]').each((i, el) => { el.classList.toggle('btn-active', el.dataset.chartRatio === InvestChart.Pinned); });
				if (InvestChart.Pinned) InvestChart.ShowRatio(kind);
				else InvestChart.HideRatio();
			})
			// a short stay on the button opens the view, it stays while the mouse is on one of the two
			.on('mouseenter', '[data-chart-ratio]', function () {
				let kind = this.dataset.chartRatio;
				clearTimeout(InvestChart.OpenTimer);
				InvestChart.OpenTimer = setTimeout(() => InvestChart.ShowRatio(kind), InvestChart.OpenDelay);
			})
			.on('mouseenter', '.is-ratio', () => clearTimeout(InvestChart.OpenTimer))
			.on('mouseleave', '[data-chart-ratio], .is-ratio', () => {
				clearTimeout(InvestChart.OpenTimer);
				// a pinned view comes back when another one was only looked at
				InvestChart.OpenTimer = setTimeout(() => InvestChart.Pinned ? InvestChart.ShowRatio(InvestChart.Pinned) : InvestChart.HideRatio(), InvestChart.CloseDelay);
			})
			// every line shows its value at the moment of the nearest point
			.on('mousemove', '.is-ratio', (e) => {
				let open = InvestChart.Open;
				if (!open) return;
				let mouse = open.chart.scales.x.getValueForPixel(e.clientX - open.chart.canvas.getBoundingClientRect().left);
				if (mouse === undefined || mouse === null) return;
				open.time = open.views.flatMap(v => v.points).reduce((best, p) => Math.abs(p.x - mouse) < Math.abs(best - mouse) ? p.x : best, open.views[0].points[0].x);
				for (let v of open.views) v.active = Math.max(0, v.points.findLastIndex(p => p.x <= open.time));
				open.chart.update('none');
				InvestChart.OwnHeads();
			})
			.on('mouseleave', '.is-ratio', () => {
				if (!InvestChart.Open) return;
				for (let v of InvestChart.Open.views) v.active = null;
				InvestChart.Open.chart.update('none');
				InvestChart.OwnHeads();
			})
			.on('mousemove', '.is-fan', function (e) {
				let x = e.clientX - this.getBoundingClientRect().left;
				if (this.dataset.flow === 'friends') InvestChart.HoverFriends(this, x);
				else if (InvestChart.FlowView === 'time') InvestChart.HoverFlowTime(this, x);
				else if (InvestChart.FlowView === 'then') InvestChart.HoverThen(this, x);
				else InvestChart.HoverFan(e.target.dataset?.band ?? -1, this, x);
			})
			.on('mouseleave', '.is-fan', function () { this.dataset.flow === 'friends' ? InvestChart.HoverFriends(this, null) : InvestChart.FlowView === 'time' ? InvestChart.HoverFlowTime(this, null) : InvestChart.FlowView === 'then' ? InvestChart.HoverThen(this, null) : InvestChart.HoverFan(-1, this); })
			// outcome: now / over time / before, only this panel is drawn again
			.on('click', '[data-flow-view]', function () {
				InvestChart.FlowView = this.dataset.flowView;
				$('#invest-chart .is-tip').hide();
				InvestChart.DrawOut($(this).closest('.is-fan')[0]);
			})
			// net bank: 2 / 7 days / all
			.on('click', '[data-net-days]', function () { InvestChart.Set({ netDays: Number(this.dataset.netDays) }); })
			// friends panel: list of a group (any = the first one, by what counts), what counts, its minimum, always keep
			.on('click', '[data-worth-open]', function () {
				let kind = this.dataset.worthOpen;
				InvestChart.WorthOpen = kind === 'any' ? InvestChart.WorthOpen ? null : 'swap' : InvestChart.WorthOpen === kind ? null : kind;
				$('#invest-chart .is-tip').hide();
				InvestChart.WorthDraw();
			})
			.on('click', '[data-worth-rule]', function () {
				let set = InvestChart.WorthSettings(), rule = set.rules[this.dataset.worthRule];
				// at least one counts
				if (rule.on && Object.values(set.rules).filter(x => x.on).length < 2) return;
				rule.on = !rule.on;
				InvestChart.WorthSave(set);
			})
			.on('click', '[data-worth-min]', function () {
				let set = InvestChart.WorthSettings(), rule = set.rules[this.dataset.worthMin], steps = InvestChart.WorthRules[this.dataset.worthMin].steps;
				rule.min = steps[(steps.indexOf(rule.min) + 1) % steps.length];
				rule.on = true;
				InvestChart.WorthSave(set);
			})
			.on('click', '[data-worth-pin]', function () {
				let set = InvestChart.WorthSettings(), id = this.dataset.worthPin;
				if (set.pins[id]) delete set.pins[id];
				else set.pins[id] = 1;
				InvestChart.WorthSave(set);
			});
	}
};


// gear in the tab "Stats": the view of the net bank (wish of the user, 20.12.2026), the other tabs keep their settings
{
	let show = Investment.ShowInvestmentSettings;
	Investment.ShowInvestmentSettings = () => {
		if (!$('.investment-tabs .horizontal li.active').hasClass('tab-stats')) return show();
		let t = key => FH.t('Boxes.InvestChart.' + key), c = InvestStats.Load().chart;
		$('#InvestmentSettingsBox').html(`<p>${t('NetView')}:</p><p class="ic-net-view">`
			+ ['share', 'fp'].map(v => `<button class="btn btn-slim${c.net === v ? ' btn-active' : ''}" data-net-view="${v}" title="${FH.HTML.escapeHtml(t('NetView.' + v + 'Desc'))}">${t('NetView.' + v)}</button>`).join(' ')
			+ '</p>');
	};
	$(document).on('click', '#InvestmentSettingsBox [data-net-view]', function () {
		$(this).addClass('btn-active').siblings().removeClass('btn-active');
		InvestChart.Set({ net: this.dataset.netView });
	});
}
