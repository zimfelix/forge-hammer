/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: tabs "BP" and "Goods" of the investments box (19.12.2026, wish of the user, from the draft
 * dev/mockups/bp-goods2.html). They replace the tab "Depth".
 *  - BP: three (or 3 x 2) great buildings side by side, chosen by the user, with net blueprints, growth and own goals in
 *    steps (e.g. Arc 50 -> 100); right net bronze and net gold over all great buildings.
 *  - Goods: own goals (next era, target era from the research data, blueprints of a great building by exchange) with
 *    stock against need per good; right net goods and one era or good of free choice.
 * Data only from what the game sends anyway: blueprints from the tracking module (table blueprints), goods from the stats
 * module (statsTreasurePlayerH/D), the ledger before (tracking, table goods) and the stock of the game (FH.RessourceStock),
 * research from the technologies module. Nothing is requested.
 */

let InvestDepth = {

	// colours of the columns, the same as the charts of the tab "statistics" (checked for colour blindness)
	Colors: ['#e24d8b', '#338ced', '#0aac23', '#d28e05', '#9887ef', '#00a888'],
	Bronze: '#d98b5a',
	Gold: '#e2a93b',
	Periods: () => InvestStats.Periods,
	RenderId: 0,
	Timer: null,
	Observer: null,
	// blueprints per great building: { gb: [{ time, c, g }] }
	Snaps: {},
	// exchange costs per great building (last answer)
	Costs: {},
	Bookings: [],
	// bookings as stored by the tracking module, with e = city entity id and g = gold level (for working back the BP)
	Raw: [],


	t: (key, values) => FH.helper.str.Replacer(FH.t('Boxes.InvestDepth.' + key), values || {}),
	Num: (n) => InvestStats.Num(Math.round(n)),
	Short: (n) => Math.abs(n) >= 10000 ? InvestChart.OwnText(n) : InvestStats.Num(Math.round(n)),
	Dec: (n) => FH.HTML.Format(Math.round(n * 10) / 10),
	esc: (s) => FH.HTML.escapeHtml(String(s ?? '')),


	/**
	 * Settings of a tab (key InvestBP / InvestGoods) merged with its defaults.
	 */
	Load: (key, defaults) => Object.assign({}, defaults, JSON.parse(FH.Storage.getItem(key) || '{}') || {}),
	Save: (key, defaults, change) => FH.Storage.setItem(key, JSON.stringify(Object.assign(InvestDepth.Load(key, defaults), change))),


	GbName: (gb) => FH.Main.CityEntities?.[gb]?.name || gb,
	EraOf: (gb) => FH.Main.CityEntities?.[gb]?.requirements?.min_era,
	EraShort: (era) => era && Technologies.Eras[era] ? FH.t('Eras.' + Technologies.Eras[era] + '.short') : '',
	EraLong: (era) => era && Technologies.Eras[era] ? FH.t('Eras.' + Technologies.Eras[era]) : era || '',
	GoodName: (id) => FH.Goods.Data?.[id]?.name || FH.Goods.List?.find(g => g.id === id)?.name || id,


	/**
	 * The goods of every era: { EraName: [5 ids] }, as the stats module builds them (Stats.ResMap).
	 */
	EraGoods: () => {
		if (typeof Stats !== 'undefined' && Stats.PlayableEras?.length) return Object.fromEntries(Stats.PlayableEras.map(e => [e, Stats.ResMap[e] || []]));
		let out = {}, list = FH.Goods.List || [];
		for (let era = Technologies.Eras.BronzeAge; era < Technologies.Eras.NextEra; era++) {
			let name = Technologies.EraNames[era], ids = list.slice((era - 2) * 5, (era - 1) * 5).map(g => g.id);
			if (name && ids.length) out[name] = ids;
		}
		return out;
	},


	/**
	 * Blueprints of every great building after each answer that names them all (a reward or the inventory of one great
	 * building). A piece without amount has none. The exchange costs come along.
	 */
	LoadBlueprints: async () => {
		let rows = [];
		try { rows = typeof Tracking !== 'undefined' && Tracking.db ? await Tracking.db.blueprints.orderBy('time').toArray() : []; }
		catch (e) { console.warn('[InvestDepth]', e); }
		let snaps = {}, costs = {};
		for (let r of rows) {
			let d = r.data;
			if (r.method === 'getExchangeCosts' && d?.cityEntityId) costs[d.cityEntityId] = { time: r.time, left: d.exchangesLeft, costs: d.costs?.resources || {} };
			// every answer with a GB and its pieces is a full stock (since 20.12.2026 not only newReward and the inventory, so
			// unlocking, exchanging or rewards of other kinds count too, if they carry the pieces)
			// 2:1 exchange (npcTradeIn, seen 20.12.2026): the request names the pieces given, the answer the piece received;
			// no full stock, so it moves the last stock of that GB
			if (r.method === 'npcTradeIn' && d?.building_id) {
				let last = snaps[d.building_id]?.at(-1), tier = p => p?.tier?.value === 'gold' ? 'g' : 'c';
				if (!last) continue;
				let next = { time: r.time, c: last.c, g: last.g, pc: last.pc?.slice(), pg: last.pg?.slice(), max: r.max ?? last.max },
					move = (p, n) => {
						let k = tier(p), i = Number(p.piece_number) || 0;
						next[k] += n;
						if (next['p' + k] && i >= 0 && i < 9) next['p' + k][i] = Math.max(0, next['p' + k][i] + n);
					};
				for (let p of [].concat(r.request?.[0] || [])) if (p?.building_id === d.building_id) move(p, -(Number(p.amount) || 0));
				move(d, Number(d.amount) || 0);
				snaps[d.building_id].push(Object.assign(next, { c: Math.max(0, next.c), g: Math.max(0, next.g) }));
				continue;
			}
			let list = Array.isArray(d?.blueprints) ? d.blueprints : d?.blueprints?.blueprints,
				gb = d?.cityentity_id || d?.blueprints?.buildingId;
			if (!gb || !Array.isArray(list)) continue;
			// pc / pg = pieces of bronze and gold, for the exchange (H4, 20.12.2026); numbered 0–8, piece 0 comes without
			// piece_number (seen in the backup of 19.12.2026)
			let c = 0, g = 0, pc = Array(9).fill(0), pg = Array(9).fill(0);
			for (let p of list) {
				if (p.building_id && p.building_id !== gb) continue;
				let n = Number(p.amount) || 0, i = Number(p.piece_number) || 0, gold = p.tier?.value === 'gold';
				if (gold) g += n;
				else c += n;
				if (i >= 0 && i < 9) (gold ? pg : pc)[i] += n;
			}
			(snaps[gb] ||= []).push({ time: r.time, c: c, g: g, pc: pc, pg: pg, max: r.max ?? null });
		}
		// unlocking a level sends no blueprint answer (seen 19.12.2026): if more levels are unlocked now than when the last
		// stock was seen, each piece is short by the sets of those levels (UnlockCosts, like InvestBP.Goal), until the next answer
		if (typeof GBLevels !== 'undefined' && typeof GreatBuildings !== 'undefined') for (let gb of Object.keys(snaps)) {
			let last = snaps[gb].at(-1), unlock = GreatBuildings.Levels?.[gb]?.UnlockCosts, now = null;
			try { now = GBLevels.State(GBLevels.Entity(gb)).max; } catch (e) { now = null; }
			if (!unlock || typeof last.max !== 'number' || typeof now !== 'number' || now <= last.max) continue;
			let sets = list => (list || []).slice(last.max, now).reduce((n, v) => n + (v || 0), 0), c = sets(unlock.CopperBlueprints), g = sets(unlock.GoldBlueprints);
			if (!c && !g) continue;
			snaps[gb].push({ time: Date.now(), c: Math.max(0, last.c - 9 * c), g: Math.max(0, last.g - 9 * g), pc: last.pc?.map(n => Math.max(0, n - c)),
				pg: last.pg?.map(n => Math.max(0, n - g)), max: now, unlocked: 1 });
		}
		// total = stock + blueprints already spent on the unlocked levels (wish of the user, 20.12.2026): unlocking moves 9
		// from the stock to "spent", so the curves never fall by it. A stock without max takes the next known one, the
		// last ones the unlocked level now
		for (let gb of Object.keys(snaps)) {
			let max = null;
			try { max = typeof GBLevels !== 'undefined' ? GBLevels.State(GBLevels.Entity(gb)).max : null; } catch (e) { max = null; }
			for (let i = snaps[gb].length - 1; i >= 0; i--) {
				let r = snaps[gb][i];
				if (typeof r.max === 'number') max = r.max;
				let spent = InvestBP.Spent(gb, max);
				Object.assign(r, { sc: spent.c, sg: spent.g, tc: r.c + spent.c, tg: r.g + spent.g });
			}
		}
		InvestDepth.Snaps = snaps;
		InvestDepth.Costs = costs;
	},


	/**
	 * A curve of one value from rows { time, v } in the period: the value at the start, every row after it and now.
	 */
	Series: (rows, days) => {
		if (!rows.length) return [];
		let now = Date.now(), start = Math.max(rows[0].time, days ? now - days * InvestStats.Day : 0),
			before = rows.findLast(r => r.time <= start) || rows[0],
			points = [{ x: start, y: before.v }].concat(rows.filter(r => r.time > start).map(r => ({ x: r.time, y: r.v })));
		if (points.at(-1).x < now) points.push({ x: now, y: points.at(-1).y });
		return points;
	},


	/**
	 * Growth per day over the curve, null if it covers less than an hour.
	 */
	Rate: (points) => {
		if (points.length < 2) return null;
		let span = (points.at(-1).x - points[0].x) / InvestStats.Day;
		return span < 1 / 24 ? null : (points.at(-1).y - points[0].y) / Math.max(span, 1);
	},


	/**
	 * Sum of several rows of values over time: every one counts with its last value, before it was first seen with its first
	 * one (20.12.2026: otherwise every GB seen for the first time looked like growth).
	 */
	Total: (lists, key) => {
		let times = [...new Set(lists.flatMap(l => l.map(r => r.time)))].sort((a, b) => a - b);
		return times.map(time => ({ time: time, v: lists.reduce((n, l) => n + ((l.findLast(r => r.time <= time) || l[0])?.[key] || 0), 0) }));
	},


	/**
	 * Evenly spaced points plus the highest and lowest real value between two of them, where it is outside of both: else a
	 * fall and the rise after it are not drawn at all (29.12.2026, goods: 38k in the evening, 45k two hours later).
	 */
	Turns: (even, points) => even.flatMap((a, i) => {
		let b = even[i + 1];
		if (!b) return [a];
		let within = points.filter(p => p.x > a.x && p.x < b.x);
		if (!within.length) return [a];
		let low = within.reduce((m, p) => p.y < m.y ? p : m), high = within.reduce((m, p) => p.y > m.y ? p : m),
			add = [low.y < Math.min(a.y, b.y) ? low : null, high.y > Math.max(a.y, b.y) ? high : null].filter(Boolean);
		return [a].concat(add.sort((p, q) => p.x - q.x));
	}),


	/**
	 * Draws a curve into a .idp element after the layout, in real pixels: straight lines between the real values (a jump
	 * stays a jump), dots on few points, smallest and largest value, start and end of the time. data-goal: dashed line.
	 */
	Plot: (el) => {
		let points = JSON.parse(el.dataset.points || '[]'), color = el.dataset.color, goal = el.dataset.goal ? Number(el.dataset.goal) : null,
			mini = !!el.dataset.mini, smooth = !!el.dataset.smooth, axes = !!el.dataset.axes, w = el.clientWidth, h = el.clientHeight,
			// data-linear: straight between the values (points of a player, only some are known) instead of a stock that jumps
			linear = !!el.dataset.linear, dash = el.dataset.dash ? Number(el.dataset.real) || 0 : 0;
		if (w < 20 || h < 16 || !points.length) { el.innerHTML = ''; return; }
		let L = mini || (smooth && !axes) ? 2 : 26, B = mini ? 2 : 11, T = mini ? 3 : 5, R = mini ? 4 : 6,
			ys = points.map(p => p.y), min = Math.min(...ys), max = Math.max(...ys);
		if (goal !== null && goal <= max * 1.6) max = Math.max(max, goal);
		// data-ref: value at the end of a straight orange line from the first point, for comparison (friends compass, 21.12.2026)
		let ref = el.dataset.ref ? Number(el.dataset.ref) : null;
		if (ref !== null) { min = Math.min(min, ref); max = Math.max(max, ref); }
		let room = ((max - min) || Math.max(1, max * 0.1)) * InvestChart.Room, x0 = points[0].x, x1 = points.at(-1).x || x0 + 1;
		min -= room; max += room;
		let x = v => L + (x1 > x0 ? (v - x0) / (x1 - x0) : 1) * (w - L - R), y = v => T + (h - T - B) * (1 - (v - min) / (max - min)),
			ink = 'rgba(216,207,196,0.6)', id = 'idp' + Math.random().toString(36).slice(2), svg = '',
			d = points.map((p, i) => (i ? 'L' : 'M') + x(p.x).toFixed(1) + ',' + y(p.y).toFixed(1)).join(' ');
		// smooth like the statistics (BP, 20.12.2026): the stock at evenly spaced times, a monotone curve through them, no
		// lines for the smallest and largest value; first and last value stay exact
		if (smooth && points.length > 1 && typeof GBLevels !== 'undefined') {
			// data-steps: more points for a stock that moves within hours (goods, 29.12.2026: 16 were one per 21 h, a dip and
			// the way up again in one night were not drawn)
			let n = Math.min(Number(el.dataset.steps) || 16, Math.max(points.length, 3)), at = v => {
				let i = points.findLastIndex(p => p.x <= v), a = points[i], b = points[i + 1];
				if (i < 0) return points[0].y;
				return !linear || !b || b.x === a.x ? a.y : a.y + (b.y - a.y) * (v - a.x) / (b.x - a.x);
			};
			let even = Array.from({ length: n }, (_, i) => { let v = x0 + (x1 - x0) * i / (n - 1); return { x: v, y: i === n - 1 ? points.at(-1).y : at(v) }; });
			if (el.dataset.steps) even = InvestDepth.Turns(even, points);
			d = GBLevels.Path(even.map(p => [x(p.x), y(p.y)])) || d;
		}
		if (smooth && !mini && !axes) {
			let fmt = InvestStats.Day * 1.5 > x1 - x0 ? 'HH:mm' : 'DD.MM.';
			svg += `<text x="${L}" y="${h - 1}">${moment(x0).format(fmt)}</text><text x="${w - R}" y="${h - 1}" text-anchor="end">${moment(x1).format(fmt)}</text>`;
		}
		else if (!mini) {
			let lo = Math.min(...ys), hi = Math.max(...ys);
			svg += [...new Set([lo, hi])].map(v => `<text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${InvestDepth.Short(v)}</text>`
				+ `<line x1="${L}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,0.05)"/>`).join('');
			let fmt = InvestStats.Day * 1.5 > x1 - x0 ? 'HH:mm' : 'DD.MM.';
			svg += `<text x="${L}" y="${h - 1}">${moment(x0).format(fmt)}</text><text x="${w - R}" y="${h - 1}" text-anchor="end">${moment(x1).format(fmt)}</text>`;
		}
		if (goal !== null) {
			svg += goal <= max
				? `<line x1="${L}" x2="${w - R}" y1="${y(goal)}" y2="${y(goal)}" stroke="${InvestDepth.Gold}" stroke-dasharray="3 3" opacity="0.8"/><text x="${L + 3}" y="${y(goal) + 10}" fill="${InvestDepth.Gold}">${InvestDepth.t('Goal', { n: goal })}</text>`
				: `<text x="${L + 3}" y="${T + 7}" fill="${InvestDepth.Gold}">${InvestDepth.t('Goal', { n: goal })} ↑</text>`;
		}
		svg += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="0.35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`
			+ `<path d="${d} L${x(x1)},${h - B} L${L},${h - B} Z" fill="url(#${id})"/>`;
		if (ref !== null) svg += `<line x1="${x(x0)}" y1="${y(points[0].y)}" x2="${x(x1)}" y2="${y(ref)}" stroke="#e0962f" stroke-opacity="0.7" stroke-width="1.2"/>`;
		// data-dash with data-real: the part before it is an estimate, dashed (points of a player in 👥, 20.12.2026)
		let line = `<path d="${d}" fill="none" stroke="${color}" stroke-width="${mini ? 1.5 : 2}" stroke-linejoin="round"`;
		if (dash > x0 && !mini) {
			let cut = Math.min(x(dash), w);
			svg += `<clipPath id="${id}e"><rect x="0" y="0" width="${cut}" height="${h}"/></clipPath><clipPath id="${id}r"><rect x="${cut}" y="0" width="${Math.max(0, w - cut)}" height="${h}"/></clipPath>`
				+ `${line} stroke-dasharray="4 3" opacity="0.75" clip-path="url(#${id}e)"/>${line} clip-path="url(#${id}r)"/>`;
		}
		else svg += line + '/>';
		if (points.length <= 14 && !smooth) svg += points.slice(1, -1).map(p => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="2" fill="${color}"/>`).join('');
		svg += `<circle cx="${x(x1)}" cy="${y(points.at(-1).y)}" r="3.5" fill="${color}" stroke="#2a2522"/>`;
		el.innerHTML = `<svg width="${w}" height="${h}" fill="${ink}">${svg}<g class="idp-hv" style="display:none"><line y1="${T}" y2="${h - B}" stroke="rgba(244,233,216,0.35)"/>`
			+ `<circle r="3" fill="${color}" stroke="#2a2522"/></g></svg><div class="idp-tip" style="display:none"></div>`;
		el.title = '';
		InvestDepth.Hover(el, points, x, y, x0, x1, L, R, w);
	},


	/**
	 * Reading a curve with the mouse (wish of the user, 20.12.2026): a line at the mouse, the value of that time and its
	 * date. Values before data-real are worked back and get an ≈.
	 */
	Hover: (el, points, x, y, x0, x1, L, R, w) => {
		let real = Number(el.dataset.real) || 0, $hv = $(el).find('.idp-hv'), $tip = $(el).find('.idp-tip');
		el.onmouseleave = () => { $hv.hide(); $tip.hide(); };
		el.onmousemove = (e) => {
			let mx = Math.min(w - R, Math.max(L, e.clientX - el.getBoundingClientRect().left)),
				v = x1 > x0 ? x0 + (mx - L) / (w - L - R) * (x1 - x0) : x1, p = points.findLast(q => q.x <= v) || points[0],
				fmt = x1 - x0 > InvestStats.Day * 1.5 ? 'DD.MM. HH:mm' : 'HH:mm';
			$hv.show().find('line').attr({ x1: mx, x2: mx });
			$hv.find('circle').attr({ cx: mx, cy: y(p.y) });
			$tip.show().html(`${moment(v).format(fmt)} <b>${real && v < real ? '≈ ' : ''}${InvestDepth.Num(p.y)}</b>`)
				.css(mx > w / 2 ? { left: 'auto', right: (w - mx + 5) + 'px' } : { left: (mx + 5) + 'px', right: 'auto' });
		};
	},


	/**
	 * The tab takes the height that is left in the box, the curves are drawn after that.
	 */
	Fit: () => {
		// only with one of its tabs open: ':visible' below forces a layout of the whole box (21.12.2026, speed)
		if (!$('#InvestmentBody .investment-tabs > ul.horizontal > li.tab-bp.active, #InvestmentBody .investment-tabs > ul.horizontal > li.tab-goods.active').length) return;
		let body = $('#InvestmentBody')[0];
		$('#invest-bp, #invest-goods').filter(':visible').each(function () {
			let $wrap = $(this).children('.idw');
			if (!body || !$wrap.length) return;
			$wrap.css('height', Math.max(150, body.getBoundingClientRect().bottom - $wrap[0].getBoundingClientRect().top - 2));
			$(this).find('.idp').each((i, el) => InvestDepth.Plot(el));
		});
	},


	/**
	 * The bar of both tabs: period like in the tab "statistics", then what the tab adds.
	 */
	Bar: (days, attr, rest) => `<div class="is-bar dark-bg">`
		+ `<span class="btn-group">${InvestDepth.Periods().map(v => `<button class="btn btn-slim${v === days ? ' btn-active' : ''}" ${attr}="${v}">${v ? FH.helper.str.Replacer(FH.t('Boxes.InvestStats.Days'), { n: v }) : FH.t('Boxes.InvestStats.All')}</button>`).join('')}</span>`
		+ rest + `</div>`,


	Refresh: async () => {
		let bp = $('#invest-bp').is(':visible'), goods = $('#invest-goods').is(':visible');
		if (!bp && !goods) return;
		let id = ++InvestDepth.RenderId;
		await InvestDepth.LoadBlueprints();
		if (goods) await InvestGoods.LoadData();
		else {
			let d = ProfitTracker.Load() || ProfitTracker.Empty();
			InvestDepth.Bookings = await InvestStats.Bookings(d);
			try { InvestDepth.Raw = typeof Tracking !== 'undefined' && Tracking.db ? await Tracking.db.bookings.toArray() : []; }
			catch (e) { console.warn('[InvestDepth]', e); }
		}
		if (id !== InvestDepth.RenderId) return;
		// right after the start the database is not open yet
		if (typeof Tracking !== 'undefined' && !Tracking.db) setTimeout(InvestDepth.Refresh, 3000);
		// an error shows in the tab instead of leaving it empty
		let html = (f) => { try { return f(); } catch (e) { console.error('[InvestDepth]', e); return `<div class="is-bar dark-bg">⚠ ${InvestDepth.esc(e.message)}</div>`; } };
		if (bp) $('#invest-bp').html(html(InvestBP.Html));
		if (goods) {
			InvestGoods.BigChart?.destroy();
			InvestGoods.BigChart = null;
			$('#invest-goods').html(html(InvestGoods.Html));
			if (InvestGoods.Big) InvestGoods.DrawBig();
		}
		InvestDepth.Fit();
	},


	/**
	 * Period back to all when the player leaves the town hall or the tab, like the tab "statistics".
	 */
	Reset: () => {
		InvestBP.Menu = null;
		InvestGoods.Detail = null;
		InvestGoods.Big = false;
	},


	/**
	 * Called once when the investments box is built.
	 */
	Init: () => {
		FH.HTML.AddCssFile('investdepth');
		InvestBP.Bind($('#invest-bp'));
		InvestGoods.Bind($('#invest-goods'));
		// the box was closed: start with the period all
		InvestDepth.Reset();
		// drawn when a tab is shown: hidden it has no size. Not on click: tabslet ends the click with return false, so it
		// never reaches #InvestmentBody. Its own event "_before" bubbles; one tick later the tab is shown (fading in).
		$('#InvestmentBody').off('_before.investdepth').on('_before.investdepth', '.investment-tabs > ul.horizontal > li.tab-bp, .investment-tabs > ul.horizontal > li.tab-goods', () => setTimeout(InvestDepth.Refresh, 0));
		InvestDepth.Observer?.disconnect();
		InvestDepth.Observer = new ResizeObserver(() => InvestDepth.Fit());
		InvestDepth.Observer.observe($('#InvestmentBody')[0]);
		// new rows while a tab is open, not while the user works in it
		clearInterval(InvestDepth.Timer);
		InvestDepth.Timer = setInterval(() => {
			if ($('#invest-bp:visible, #invest-goods:visible').filter(':hover').length || $('#InvestmentBody .id-edit').length || InvestBP.Menu !== null || InvestGoods.Detail !== null || InvestGoods.Big) return;
			InvestDepth.Refresh();
		}, 60000);
	}
};


// new goods show at once in the goods tab (20.12.2026), after the tracking module has written them
// both answers with the stock (the market sends the bag, seen 20.12.2026: the tab only changed after opening it again)
for (let method of ['getPlayerResources', 'getPlayerResourceBag']) FH.proxy.addHandler('ResourceService', method, () => {
	if ($('#invest-goods').is(':visible') && InvestGoods.Editing === null && InvestGoods.Detail === null && !InvestGoods.Big) setTimeout(InvestDepth.Refresh, 1500);
});

// somebody accepted an offer (live push): the received goods are in the stock of the game at once, so show them (29.12.2026)
{
	let wait = null;
	FH.proxy.addWsHandler('OtherPlayerService', 'newEvent', (data) => {
		if (data.responseData?.type !== 'trade_accepted') return;
		clearTimeout(wait);
		wait = setTimeout(() => { if ($('#invest-goods').is(':visible') && InvestGoods.Editing === null && InvestGoods.Detail === null && !InvestGoods.Big) InvestDepth.Refresh(); }, 1500);
	});
}

// a blueprint answer (reward, opening the blueprints of a GB) shows at once, not only with the next minute (20.12.2026);
// after the tracking module has written it
FH.proxy.addHandler('BlueprintService', 'all', () => {
	if ($('#invest-bp').is(':visible') && InvestBP.Menu === null) setTimeout(InvestDepth.Refresh, 1500);
});


let InvestBP = {

	Key: 'InvestBP',
	// layout 3 = three tall columns, 6 = 3 x 2; slots = chosen great buildings; target = { gb: goal level } (since 20.12.2026,
	// goals = the former goals in blueprints, no longer shown); all kept until the user changes them
	Defaults: { days: 0, layout: 3, slots: [], goals: {}, target: {} },

	Load: () => InvestDepth.Load(InvestBP.Key, InvestBP.Defaults),
	Set: (change) => { InvestDepth.Save(InvestBP.Key, InvestBP.Defaults, change); InvestDepth.Refresh(); },


	/**
	 * Great buildings in the order of the columns: the chosen ones, then the special ones (blue in the investments), then by
	 * stock, then the own ones without blueprints seen yet (they can be chosen for a goal too).
	 */
	Order: (s) => {
		let snaps = InvestDepth.Snaps, special = Investment.GetSpecial(),
			known = Object.keys(snaps).sort((a, b) => (special.includes(b) - special.includes(a)) || (snaps[b].at(-1).c - snaps[a].at(-1).c)),
			own = typeof GBLevels !== 'undefined' ? GBLevels.Entities().map(e => e.cityentity_id) : [],
			all = [...new Set(known.concat(own))],
			slots = s.slots.filter(gb => all.includes(gb));
		return slots.concat(all.filter(gb => !slots.includes(gb)));
	},


	/**
	 * Columns | figures (narrow, one below the other) | net bronze and net gold, which get the room that is left.
	 */
	Html: () => {
		// no period and no 3 x 2 any more: every curve shows all and can be read with the mouse (wish of the user, 20.12.2026)
		let s = Object.assign(InvestBP.Load(), { days: 0 }), t = InvestDepth.t, snaps = InvestDepth.Snaps, order = InvestBP.Order(s),
			count = 3, shown = order.slice(0, count), bar = '';
		if (!shown.length) return `<div class="idw"><p class="id-empty">${t('NoBlueprints')}</p></div>`;

		let tracker = ProfitTracker.Peek() || ProfitTracker.Empty(), table = ProfitTracker.BPTable(InvestDepth.Raw.concat(Object.values(tracker.open)));
		InvestBP.Pasts = Object.fromEntries(Object.keys(snaps).map(gb => [gb, InvestBP.Past(gb, tracker, table)]));
		InvestBP.Curves = Object.fromEntries(Object.keys(snaps).map(gb => [gb, InvestBP.Between(gb, tracker, table)]));
		let cells = shown.map((gb, i) => InvestBP.Cell(gb, i, s)).join(''),
			all = Object.values(snaps),
			gross = key => all.reduce((n, l) => n + InvestBP.Gross(l, key), 0),
			// every GB worked back to the start before its first stock seen (Past), the net curves are their sum
			lists = Object.keys(snaps).map(gb => InvestBP.Pasts[gb].concat(InvestBP.Curves[gb])),
			guessed = Math.max(0, ...Object.keys(snaps).filter(gb => InvestBP.Pasts[gb].length).map(gb => snaps[gb][0].time)),
			// with the spent blueprints, so unlocking does not pull the net curves down (wish of the user, 20.12.2026)
			bronzeRows = InvestDepth.Total(lists, 'tc'), goldAll = InvestDepth.Total(lists, 'tg'),
			bronze = InvestDepth.Series(bronzeRows, s.days),
			// net gold starts with the first gold blueprint
			first = goldAll.find(r => r.v > 0), gold = first ? InvestDepth.Series(goldAll.filter(r => r.time >= first.time), s.days) : [],
			real = InvestDepth.Bookings.filter(o => typeof o.bp === 'number' && !o.est && (!s.days || o.date >= Date.now() - s.days * InvestStats.Day)),
			each = real.length ? real.reduce((n, o) => n + o.bp, 0) / real.length : null,
			rate = p => { let r = InvestDepth.Rate(p); return r === null ? '–' : InvestDepth.Dec(r); },
			fig = (label, value, desc) => `<div class="id-fig"${desc ? ` title="${FH.HTML.Tooltip(desc)}"` : ''}><span>${label}</span><b>${value}</b></div>`;

		// one size for all figures, a line between bronze and gold (wish of the user, 20.12.2026)
		let group = (title, color, rows) => `<div class="id-wg"><div class="id-wh" style="color:${color};border-color:${color}">${title}</div>${rows}</div>`;
		let wall = `<div class="id-wall">`
			+ group(t('Bronze'), InvestDepth.Bronze,
				fig(t('Received'), '≥ ' + InvestDepth.Num(gross('c')), t('GrossDesc'))
				+ fig(t('PerInvest'), each === null ? '–' : InvestDepth.Dec(each), t('PerInvestDesc', { n: real.length }))
				+ fig(t('PerDayLabel'), rate(bronze)))
			+ group(t('GoldLabel'), InvestDepth.Gold,
				fig(t('Received'), '≥ ' + InvestDepth.Num(gross('g')), t('GrossDesc'))
				// bookings only know the number of blueprints, not bronze or gold
				+ fig(t('PerInvest'), real.length ? '≈ ' + InvestDepth.Dec(gross('g') / Math.max(real.length, 1)) : '–', t('PerInvestGoldDesc'))
				+ fig(t('PerDayLabel'), rate(gold)))
			+ `</div>`;

		return bar + `<div class="idw id-bpw"><div class="id-grid id-n${count}">${cells}</div>${wall}<div class="id-side">`
			+ InvestBP.Side(t('NetBronze'), bronze, InvestDepth.Bronze, t('NetDesc'), guessed)
			+ InvestBP.Side(t('NetGold'), gold, InvestDepth.Gold, t('NetDesc'), guessed)
			+ `</div></div>` + (InvestBP.Menu !== null ? InvestBP.MenuHtml(s, order) : '');
	},


	/**
	 * Blueprints received at least: the first stock seen and every rise after it.
	 */
	Gross: (list, key) => list.reduce((n, r, i) => n + (i ? Math.max(0, r[key] - list[i - 1][key]) : r[key]), 0),


	/**
	 * Net curve with axes and mouse; real = time of the first stock seen, before it the values are worked back (≈).
	 * No change figure beside the value (wish of the user, 20.12.2026: confusing).
	 */
	Side: (title, points, color, desc, real, extra = '', steps = 0) => {
		let last = points.at(-1)?.y ?? 0;
		return `<div class="id-cell" title="${FH.HTML.Tooltip(desc)}"><div class="id-sh"><span>${title}</span><b style="color:${color}">${InvestDepth.Num(last)}</b>${extra}</div>`
			+ `<div class="idp" data-smooth="1" data-axes="1"${steps ? ` data-steps="${steps}"` : ''}${real ? ` data-real="${real}"` : ''} data-points='${JSON.stringify(points)}' data-color="${color}"></div></div>`;
	},


	/**
	 * A GB worked back from its first stock seen to Start (wish of the user, 21.12.2026: at the start there are 0 of
	 * everything; before, the blueprints spent until the first stock were kept, so the Arc started at 36). The totals (stock +
	 * spent) go from 0 to the exact total of the first stock:
	 *  - blueprints of the investments into this GB at their real time (gold for gold levels, g), each coming in over Ramp
	 *    around it, so the curve is calm and not a stair; scaled down if they would be more than the total;
	 *  - the rest (quests, gifts, fights: time not known) grows exponentially (Growth), like everything else in these days;
	 *  - never less than the levels reached by then have cost (GBLevels.Progress).
	 * Rows { time, tc, tg, est }, never falling; computed anew with every drawing, a real stock always wins.
	 */
	Start: new Date(2026, 11, 16).getTime(),
	Growth: 3,
	Ramp: 12 * 3600000,
	Pasts: {},
	// blueprints of a booking: the exact number, else rebuilt from its final place (0 beyond the paid ones), else BpEach
	BookedBP: (o, d, table) => {
		if (typeof o.bp === 'number') return o.bp;
		return ProfitTracker.BPRebuild(o, d, table) ?? InvestChart.BpEach * (o.c || 1);
	},
	/**
	 * Stocks of a GB for its curve, with the blueprints of the investments finished between two of them at their real time if
	 * they are far apart (28.12.2026: a week away was one jump). Never more than the next stock has, the rest stays there.
	 */
	Curves: {},
	Between: (gb, d, table) => (InvestDepth.Snaps[gb] || []).flatMap((r, i, list) => {
		let before = list[i - 1];
		if (!before || r.time - before.time <= InvestChart.StaleTime) return [r];
		let now = { tc: before.tc, tg: before.tg }, out = [];
		for (let o of InvestDepth.Raw.filter(o => o.e === gb && o.date > before.time && o.date < r.time).sort((a, b) => a.date - b.date)) {
			let key = o.g ? 'tg' : 'tc', n = Math.min(InvestBP.BookedBP(o, d, table), r[key] - now[key]);
			if (n <= 0) continue;
			now[key] += n;
			out.push({ time: o.date, tc: now.tc, tg: now.tg });
		}
		return out.concat(r);
	}),
	Past: (gb, d, table) => {
		let first = InvestDepth.Snaps[gb]?.[0], start = InvestBP.Start;
		// only with a known time before the recording (Tracking.Before): a new installation starts with its first stock
		if (!first || first.time <= start || typeof Tracking === 'undefined' || !Tracking.Before) return [];
		let t1 = first.time,
			mine = InvestDepth.Raw.filter(o => o.e === gb && o.date && o.date < t1)
				.map(o => ({ from: Math.max(start, o.date - InvestBP.Ramp / 2), to: Math.max(start + 1, Math.min(t1 - 1, o.date + InvestBP.Ramp / 2)), k: o.g ? 'g' : 'c', n: InvestBP.BookedBP(o, d, table) })),
			levels = typeof GBLevels !== 'undefined' ? (GBLevels.Progress[gb] || []).filter(p => p.time < t1).map(p => ({ time: p.time, spent: InvestBP.Spent(gb, Math.max(p.level, 1)) })) : [],
			part = Object.fromEntries(['c', 'g'].map(k => {
				let total = first['t' + k] || 0, sum = mine.reduce((n, o) => n + (o.k === k ? o.n : 0), 0), scale = sum > total ? total / sum : 1;
				return [k, { total: total, scale: scale, rest: total - sum * scale }];
			})),
			value = (k, time) => {
				let { total, scale, rest } = part[k],
					grown = (Math.exp(InvestBP.Growth * (time - start) / (t1 - start)) - 1) / (Math.exp(InvestBP.Growth) - 1),
					booked = mine.reduce((n, o) => n + (o.k === k && time > o.from ? o.n * Math.min(1, (time - o.from) / Math.max(1, o.to - o.from)) : 0), 0),
					least = levels.reduce((n, l) => l.time <= time ? Math.max(n, l.spent[k]) : n, 0);
				return Math.min(total, Math.max(least, Math.round(rest * grown + booked * scale)));
			},
			times = new Set([start, t1 - 1].concat(levels.map(l => l.time)));
		for (let t = start; t < t1; t += 2 * 3600000) times.add(t);
		return [...times].sort((x, y) => x - y).map(time => ({ time: time, tc: value('c', time), tg: value('g', time), est: 1 }));
	},


	/**
	 * Way to the goal level of a GB from the table of upstream: FP of the levels (tooltip) and blueprints still to unlock up
	 * to the goal: UnlockCosts in sets of 9 like the part calculator, counted from the unlocked level. null without goal.
	 */
	GoldWeight: 3,
	// short from 1000 on, three digits (1,08K), so the small line never wraps (wish of the user, 20.12.2026)
	Compact: (n) => n < 1000 ? InvestDepth.Num(n) : new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 }).format(n / 1000) + 'K',
	// blueprints spent on the levels unlocked up to max: sets of UnlockCosts × 9 (levels 1–10 come free with the building)
	Spent: (gb, max) => {
		let data = typeof GreatBuildings !== 'undefined' ? GreatBuildings.Levels?.[gb]?.UnlockCosts : null,
			sum = list => (list || []).slice(0, max || 0).reduce((n, c) => n + (c || 0), 0);
		return { c: 9 * sum(data?.CopperBlueprints), g: 9 * sum(data?.GoldBlueprints) };
	},
	Goal: (gb, level, unlocked, to) => {
		let data = GreatBuildings.Levels[gb], costs = data?.FPCosts;
		if (!costs || !to) return null;
		to = Math.min(to, costs.length);
		let from = Math.max(level, unlocked || 0),
			sum = (list, a, b) => (list || []).slice(a, b).reduce((n, c) => n + (c || 0), 0), fp = sum(costs, level, to),
			needC = 9 * sum(data.UnlockCosts?.CopperBlueprints, from, to), needG = 9 * sum(data.UnlockCosts?.GoldBlueprints, from, to),
			// spent on the levels unlocked already: unlocking moves 9 from the stock to here, the bar keeps its height
			spent = InvestBP.Spent(gb, from), spentC = spent.c, spentG = spent.g,
			own = typeof GBLevels !== 'undefined' ? GBLevels.Plan(gb, to).filter(p => p.level > level && p.level <= to).reduce((n, p) => n + p.own, 0) : null;
		return {
			// coins, supplies, medals and goods for unlocking, gold levels need them (wish of the user, 31.12.2026)
			res: typeof GBLevels !== 'undefined' ? GBLevels.Unlock(gb, from, to).filter(r => !/Blueprints$/.test(r.key)) : [],
			to: to, levels: Math.max(to - level, 0), fp: fp, own: own, avg: to > level ? fp / (to - level) : 0, needC: needC, needG: needG, spentC: spentC, spentG: spentG,
			// both kinds: bronze below, gold above. Gold levels need bronze too (3 sets + 2 gold sets each in the table), so the
			// room goes by the blueprints needed, a gold one counting GoldWeight times (wish of the user, 20.12.2026)
			split: needC && needG ? Math.min(0.85, Math.max(0.15, needC / (needC + needG * InvestBP.GoldWeight))) : null
		};
	},


	/**
	 * One column: name (opens the options), blueprints / blueprints needed for the goal (the goal stands out), level / goal
	 * level, then the bar that fills up to the goal beside the curve with Ø per day on it. The figures of the way only in the
	 * tooltip of the bar (wish of the user, 20.12.2026: no descriptions, the curve must not be pressed).
	 */
	Cell: (gb, i, s) => {
		let t = InvestDepth.t, list = InvestDepth.Snaps[gb] || [], now = list.at(-1) || { c: 0, g: 0 }, color = InvestDepth.Colors[i % InvestDepth.Colors.length],
			entity = typeof GBLevels !== 'undefined' ? GBLevels.Entity(gb) : null, state = entity ? GBLevels.State(entity) : { level: 0, max: null },
			goal = InvestBP.Goal(gb, state.level, state.max, s.target[gb]), num = InvestDepth.Num, pct = v => (v * 100).toFixed(1) + '%',
			need = { c: goal?.needC || 0, g: goal?.needG || 0 }, spent = goal ? { c: goal.spentC, g: goal.spentG } : { c: now.sc || 0, g: now.sg || 0 },
			// shown with the blueprints spent on unlocked levels (wish of the user, 20.12.2026): "112 / 630" instead of "49 / 567",
			// so value and curve only grow; the stock itself stays in the tooltip
			tot = k => now[k] + spent[k], all = k => need[k] + spent[k],
			past = InvestBP.Pasts[gb] || [],
			// what is missing, gold first; bronze when gold is full or not needed (wish of the user, 20.12.2026)
			key = need.g && (now.g < need.g || now.c >= need.c) ? 'g' : 'c', other = key === 'g' ? 'c' : 'g',
			points = list.length ? InvestDepth.Series(past.concat(InvestBP.Curves[gb] || list).map(r => ({ time: r.time, v: r['t' + key] ?? r[key] })), s.days) : [],
			rateOf = k => list.length ? InvestDepth.Rate(InvestDepth.Series(list.map(r => ({ time: r.time, v: r['t' + k] ?? r[k] })), s.days)) : null, fillOf = k => need[k] ? Math.min(1, (now[k] + spent[k]) / (need[k] + spent[k])) : 1;

		// the bar fills up from below in the colour of the curve, bright edge on top
		let seg = (from, to, c, top) => to > from ? `<div class="id-f${top ? ' id-top' : ''}" style="bottom:${pct(from)};height:${pct(to - from)};`
			+ `background:linear-gradient(0deg, ${c}33, ${c}bb);border-color:${c}"></div>` : '', fill = '';
		if (goal && goal.split !== null)
			fill = seg(0, fillOf('c') * goal.split, InvestDepth.Bronze, true)
				+ seg(goal.split, goal.split + fillOf('g') * (1 - goal.split), InvestDepth.Gold, true)
				+ `<div class="id-cut" style="bottom:${pct(goal.split)}"></div>`;
		else if (goal) fill = seg(0, need.g ? fillOf('g') : fillOf('c'), need.g ? InvestDepth.Gold : color, true);

		let tip = !goal ? t('NoGoal') : [t('GoalLevel', { n: goal.to }) + (goal.levels ? ': ' + t('LevelsLeft', { n: goal.levels }) : ' ✓')]
			.concat([t('BPNeed') + ': ' + (!need.c && !need.g ? t('NoBPNeeded') : '') + [need.c ? num(now.c) + ' / ' + num(need.c) + ' ' + t('Bronze') : '', need.g ? num(now.g) + ' / ' + num(need.g) + ' ' + t('GoldLabel') : ''].filter(Boolean).join(', ')])
			.concat(goal.levels ? [t('AvgLevel') + ': ' + num(goal.avg) + ' FP', t('FPLeft') + ': ' + num(goal.fp)] : [])
			.concat(goal.levels && goal.own !== null ? [t('OwnPart') + ': ≈ ' + num(goal.own)] : []).join('\n'),
			// stock / needed to unlock up to the goal, bright = missing, goods = the shortest of the five, all numbers in full in the tooltip
			resTip = !goal?.res.length ? '' : [t('UnlockTo', { n: goal.to })].concat(goal.res.flatMap(r => r.list?.length ? r.list : [r]).map(r => `${r.name}: ${r.have === undefined ? '' : num(r.have) + ' / '}${num(r.need)}${r.have < r.need ? ` (−${num(r.need - r.have)})` : r.have === undefined ? '' : ' ✓'}`)).join('\n'),
			res = !resTip ? '' : `<div class="id-res" title="${FH.HTML.Tooltip(resTip)}">${goal.res.map(r => `<span${r.have < r.need ? ' class="id-less"' : ''}>${r.icon}<span>${r.have === undefined ? '' : InvestDepth.Short(r.have) + ' / '}${InvestDepth.Short(r.need)}</span></span>`).join('')}</div>`;
		let gauge = `<div class="id-gauge${goal ? '' : ' id-off'}" title="${FH.HTML.Tooltip(tip)}">${fill}</div>`,
			level = !entity ? t('NotBuilt') : t('Level', { n: state.level }) + (goal ? ` / <b>${goal.to}</b>` : ''),
			// "94 / 2.000": the goal in blueprints stands out; ✓ once there are enough
			// goal already unlocked (no blueprints needed any more): ✓ too (bug, 20.12.2026)
			// stock never seen: "?" with what to do, never 0 (20.12.2026: Arctic Orangery looked "not found")
			value = !list.length ? `<span class="id-unknown" title="${FH.HTML.Tooltip(t('NoStockDesc'))}">?</span>` + (goal && !need.c && !need.g ? ' <span class="id-up">✓</span>' : '')
				: num(tot(key)) + (goal && !need.c && !need.g ? ' <span class="id-up">✓</span>' : '') + (need[key] ? (now[key] >= need[key] ? ' <span class="id-up">✓</span>' : `<span class="id-target"> / ${all(key) >= 10000 ? InvestBP.Compact(all(key)) : num(all(key))}</span>`) : ''),
			short = InvestBP.Compact,
						// a dot in the colour of the kind instead of the word: the level beside it must fit (wish of the user, 20.12.2026)
			small = !list.length ? t('NoStock') : now[other] || need[other] ? `<i class="id-dot" title="${t(other === 'g' ? 'GoldLabel' : 'Bronze')}"></i>` + short(tot(other)) + (need[other] ? ' / ' + short(all(other)) : '') : '',
			// Ø per day of both kinds right above the line, bronze | gold (wish of the user, 20.12.2026)
			day = k => { let r = rateOf(k); return `<span class="${k === 'g' ? 'id-gold' : 'id-bronze'}">${r === null ? '–' : t('PerDay', { n: InvestDepth.Dec(r) })}</span>`; },
			rates = `<span class="id-rates">${day('c')}${list.some(r => r.g) || need.g ? '<i></i>' + day('g') : ''}</span>`;

		return `<div class="id-cell">`
			+ `<div class="id-lab"><span class="id-nm id-open" data-bp-menu="${i}" title="${FH.HTML.Tooltip(t('MenuDesc'))}">${InvestDepth.esc(InvestDepth.GbName(gb))} ▾</span></div>`
			+ `<div class="id-val" style="color:${key === 'g' ? InvestDepth.Gold : color}"${list.length ? ` title="${FH.HTML.Tooltip(t('StockSpent', { now: num(now[key]), spent: num(spent[key]) }) + '\n' + t('Seen', { date: moment(now.time).format('DD.MM. HH:mm') }))}"` : ''}><span class="id-num">${value}</span>${rates}</div>`
			+ `<div class="id-ul"><i style="width:100%;background:${color}"></i></div>`
			+ `<div class="id-gl"><span class="id-lv">${level}</span><span class="${other === 'g' ? 'id-gold' : 'id-bronze'}">${small}</span></div>` + res
			+ `<div class="id-body">${gauge}<div class="id-plot">`
			+ `<div class="idp" data-axes="1" data-smooth="1"${past.length ? ` data-real="${list[0].time}"` : ''} data-points='${JSON.stringify(points)}' data-color="${key === 'g' ? InvestDepth.Gold : color}"></div>`
			+ `</div></div></div>`;
	},


	/**
	 * Small window of a column (wish of the user, 20.12.2026): which GB and its goal level. Both are kept until changed.
	 */
	Menu: null,
	MenuHtml: (s, order) => {
		let t = InvestDepth.t, i = InvestBP.Menu, gb = order[i];
		if (!gb) return '';
		let entity = typeof GBLevels !== 'undefined' ? GBLevels.Entity(gb) : null, level = entity ? GBLevels.State(entity).level : 0,
			top = GreatBuildings.Levels[gb]?.FPCosts?.length || 0, gold = typeof GBLevels !== 'undefined' && GBLevels.IsGold(gb), goal = s.target[gb] || 0,
			// quick picks: the next levels and the usual marks, gold ones only for gold GBs
			picks = [...new Set([level + 1, level + 5, level + 10, Math.ceil((level + 1) / 10) * 10, 80, 100].concat(gold ? [110, 120, 150] : []))]
				.filter(n => n > level && (!top || n <= top)).sort((a, b) => a - b).slice(0, 8);
		return `<div class="id-menu" data-bp-menu-box="${i}"><div class="id-mt">${InvestDepth.esc(InvestDepth.GbName(gb))}<i>${t('Level', { n: level })}</i></div>`
			+ `<div class="id-mh">${t('MenuGoal')}</div>`
			+ `<div class="id-step" data-bp-gb="${gb}" data-bp-level="${level}"><button class="btn btn-slim" data-bp-step="-1">−</button>`
			+ `<input type="number" min="${level + 1}" value="${goal || ''}" placeholder="–" data-bp-target="${gb}">`
			+ `<button class="btn btn-slim" data-bp-step="1">+</button><button class="btn btn-slim id-ok" data-bp-target-save>✓</button></div>`
			+ `<div class="id-chips">${picks.map(n => `<span class="${n === goal ? 'id-on' : ''}${n > 100 && gold ? ' id-gold' : ''}" data-bp-goal="${n}">${n}</span>`).join('')}`
			+ (goal ? `<span class="id-no" data-bp-goal="0">${t('NoGoal')}</span>` : '') + `</div>`
			// list as a small table: GB | goal | gold | bronze (wish of the user, 20.12.2026)
			+ `<div class="id-mh">${t('MenuGB')}</div><div class="id-ml">`
			+ `<div class="id-mrow id-mhead"><span>${t('ColGB')}</span><span>${t('ColGoal')}</span><span class="id-gold">★</span><span class="id-bronze">BP</span></div>`
			// alphabetical, built ones first, then the others pale with a small head, like "My GBs" (wish of the user, 20.12.2026)
			+ InvestBP.MenuGroups(order).map(([head, ids, pale]) => (head ? `<div class="id-mgroup">${head}</div>` : '') + ids.map(id => {
				let l = InvestDepth.Snaps[id]?.at(-1), name = InvestDepth.GbName(id);
				return `<div class="id-mrow${id === gb ? ' id-on' : ''}${pale ? ' id-pale' : ''}" data-bp-pick="${id}"><span title="${InvestDepth.esc(name)}">${InvestDepth.esc(name)}</span>`
					+ `<span>${s.target[id] ? '→ ' + s.target[id] : ''}</span><span class="id-gold">${l?.g || ''}</span><span>${l ? l.c : '–'}</span></div>`;
			}).join('')).join('') + `</div></div>`;
	},
	// [head, ids, pale]: built GBs, then those with blueprints but not built, each by name
	MenuGroups: (order) => {
		let own = new Set(typeof GBLevels !== 'undefined' ? GBLevels.Entities().map(e => e.cityentity_id) : []),
			byName = list => list.sort((a, b) => InvestDepth.GbName(a).localeCompare(InvestDepth.GbName(b))),
			built = byName(order.filter(id => own.has(id))), other = byName(order.filter(id => !own.has(id))), t = InvestDepth.t;
		return [[other.length ? t('ListBuilt', { n: built.length }) : '', built, false]].concat(other.length ? [[t('ListNotBuilt', { n: other.length }), other, true]] : []);
	},


	Bind: ($tab) => {
		let close = () => { if (InvestBP.Menu === null) return; InvestBP.Menu = null; InvestDepth.Refresh(); },
			saveTarget = (value) => {
				let $in = $tab.find('[data-bp-target]'), gb = $in.data('bpTarget'), n = value ?? parseInt($in.val(), 10), target = Object.assign({}, InvestBP.Load().target);
				if (n > 0) target[gb] = n;
				else delete target[gb];
				InvestBP.Menu = null;
				InvestBP.Set({ target: target });
			};
		$tab.on('click', '[data-bp-menu]', function (e) {
				e.stopPropagation();
				let i = Number(this.dataset.bpMenu);
				InvestBP.Menu = InvestBP.Menu === i ? null : i;
				InvestDepth.Refresh().then(() => {
					let $m = $tab.find('.id-menu'), box = $tab[0].getBoundingClientRect(), r = $tab.find(`[data-bp-menu="${i}"]`)[0]?.getBoundingClientRect();
					if (r) {
						// the window stays inside the tab, the list gets the height that is left: else the whole box scrolled
						let top = r.bottom - box.top + 2, room = box.height - top - 4, $l = $m.find('.id-ml');
						if ($m.outerHeight() > room) $l.css('max-height', Math.max(40, $l.outerHeight() - ($m.outerHeight() - room)) + 'px');
						$m.css({ left: Math.min(r.left - box.left, box.width - $m.outerWidth() - 4) + 'px', top: Math.max(0, Math.min(top, box.height - $m.outerHeight() - 4)) + 'px' });
					}
					$m.find('input').trigger('focus');
				});
			})
			// the chosen one swaps places with the column it was in; kept in the storage, not reset by leaving the tab
			.on('click', '[data-bp-pick]', function (e) {
				e.stopPropagation();
				let s = InvestBP.Load(), order = InvestBP.Order(s), i = InvestBP.Menu, j = order.indexOf(this.dataset.bpPick);
				if (i === null || j < 0) return;
				[order[i], order[j]] = [order[j], order[i]];
				InvestBP.Menu = null;
				InvestBP.Set({ slots: order.slice(0, Math.max(i, j) + 1) });
			})
			.on('click', '.id-menu', (e) => e.stopPropagation())
			.on('click', '[data-bp-target-save]', () => saveTarget())
			.on('click', '[data-bp-goal]', function () { saveTarget(Number(this.dataset.bpGoal)); })
			.on('click', '[data-bp-step]', function () {
				let $in = $tab.find('[data-bp-target]'), min = Number($in.attr('min')) || 1, n = parseInt($in.val(), 10) || min - 1;
				$in.val(Math.max(min, n + Number(this.dataset.bpStep))).trigger('focus');
			})
			.on('keydown', '[data-bp-target]', (e) => {
				if (e.key === 'Enter') saveTarget();
				if (e.key === 'Escape') close();
				e.stopPropagation();
			})
			.on('click', close);
	}
};


let InvestGoods = {

	Key: 'InvestGoods',
	// goals: { type: next | era | bp, era, gb, target }; pick = era:<EraName> or good:<id> for the lower curve on the right
	Defaults: { days: 0, goals: [{ type: 'next' }, { type: 'era' }, { type: 'bp', gb: 'X_FutureEra_Landmark1', target: 110 }], pick: '' },
	Editing: null,
	// readings: { time, stock: { good: n } }, the ledger before, the stock now
	Readings: [],
	Ledger: [],
	Netto: [],
	// goods with their source (tracking, goodsflow) and trades others accepted (event log), for the origin
	FlowRows: [],
	Trades: [],
	// goods in own open offers (InvestChart.CalcOffers)
	Offers: { steps: {}, back: {}, start: {}, bought: {}, at: () => 0 },
	InOffers: () => { let ids = Object.values(InvestDepth.EraGoods()).flat(), now = Date.now(); return ids.reduce((n, id) => n + InvestGoods.Offers.at(id, now), 0); },

	// three fixed columns (wish of the user, 20.12.2026): no adding or removing, only editing with ✎; a kind that is
	// missing (removed in an older version) comes back with its default
	Load: () => {
		let s = InvestDepth.Load(InvestGoods.Key, InvestGoods.Defaults), goals = Array.isArray(s.goals) ? s.goals.slice() : [];
		for (let d of InvestGoods.Defaults.goals) if (!goals.some(g => g.type === d.type)) goals.push(Object.assign({}, d));
		return Object.assign(s, { goals: goals });
	},
	Set: (change) => { InvestDepth.Save(InvestGoods.Key, InvestGoods.Defaults, change); InvestDepth.Refresh(); },


	LoadData: async () => {
		let readings = [], ledger = [], netto = [], flow = [], trades = [];
		try {
			if (typeof IndexDB !== 'undefined') {
				await IndexDB.getDB();
				let db = IndexDB.db, hours = await db.statsTreasurePlayerH.orderBy('date').toArray(), first = hours[0] ? +hours[0].date : Infinity,
					end = r => +r.date + InvestStats.Day - 1,
					days = (await db.statsTreasurePlayerD.orderBy('date').toArray()).filter(r => end(r) < first);
				// an hour row is dated at its start but holds the stock up to its end (seen in the backup of 20.12.2026, 06:14: the
				// trades of 05:50 were in the row of 05:00), so it counts at the end of its hour, the running one now
				readings = days.map(r => ({ time: end(r), stock: r.resources || {} })).concat(hours.map(r => ({ time: Math.min(+r.date + 3600000 - 1, Date.now()), stock: r.resources || {} })));
			}
			if (typeof Tracking !== 'undefined' && Tracking.db) ledger = (await Tracking.db.goods.orderBy('time').toArray()).filter(r => !readings.length || r.time < readings[0].time);
			netto = await InvestChart.Goods();
			if (typeof Tracking !== 'undefined' && Tracking.db?.goodsflow) flow = await Tracking.db.goodsflow.orderBy('time').toArray();
			if (typeof EventHandler !== 'undefined' && EventHandler.db) trades = (await EventHandler.db.Events.where('eventtype').equals('trade_accepted').toArray()).map(e => Object.assign({}, e, { time: +e.date })).sort((a, b) => a.time - b.time);
		}
		catch (e) { console.warn('[InvestDepth]', e); }
		InvestGoods.FlowRows = flow;
		InvestGoods.Trades = trades;
		InvestGoods.Readings = await InvestChart.TradesBetween(readings);
		InvestGoods.Offers = await InvestChart.Offers(InvestGoods.Readings);
		InvestGoods.Ledger = ledger;
		InvestGoods.Netto = netto;
	},


	// points of the two small curves, like the big one (Thin)
	Steps: 60,
	Stock: (id) => Number(FH.RessourceStock?.[id] ?? InvestGoods.Readings.at(-1)?.stock?.[id]) || 0,


	/**
	 * Rows { time, v } of the sum of some goods: the ledger (reconstructed), then the readings, at last the stock now. With the
	 * goods in own open offers, they are not lost (29.12.2026).
	 */
	Rows: (ids) => {
		let stock = {}, rows = [], open = time => ids.reduce((n, id) => n + InvestGoods.Offers.at(id, time), 0), sum = () => ids.reduce((n, id) => n + (stock[id] || 0), 0), set = new Set(ids);
		for (let r of InvestGoods.Ledger) {
			if (!set.has(r.good)) continue;
			stock[r.good] = r.stock;
			rows.push({ time: r.time, v: sum() + open(r.time) });
		}
		for (let r of InvestGoods.Readings) {
			for (let id of ids) stock[id] = Number(r.stock[id]) || 0;
			rows.push({ time: r.time, v: sum() + open(r.time) });
		}
		if (FH.RessourceStock) rows.push({ time: Date.now(), v: ids.reduce((n, id) => n + InvestGoods.Stock(id), 0) + open(Date.now()) });
		return rows;
	},


	/**
	 * Change per day of one good over the last 7 days (or since the first reading), with research and trade, null without
	 * a day of data.
	 */
	Flow: (id) => {
		let rows = InvestGoods.Rows([id]), now = Date.now(), from = now - 7 * InvestStats.Day;
		if (!rows.length || now - rows[0].time < InvestStats.Day / 2) return null;
		let start = rows.findLast(r => r.time <= from) || rows[0], span = Math.max(1, (now - Math.max(from, start.time)) / InvestStats.Day);
		return (rows.at(-1).v - start.v) / span;
	},


	/**
	 * Goods the research still needs up to and including an era, as the technologies module counts them (Technologies.CalcBody):
	 * dead ends of the tree (optional research) left out, of a choice the chosen branch or the cheapest. null without data.
	 */
	Research: (eraId) => {
		let all = Technologies.AllTechnologies, progress = Technologies.UnlockedTechnologies;
		if (!all || !progress) return null;
		let techs = Object.assign({}, ...all.map(x => ({ [x.id]: Object.assign({}, x, { children: (x.children || []).slice() }) }))),
			unlocked = progress.unlockedNodes || progress.unlockedTechnologies || [],
			paid = Object.assign({}, ...(progress.inProgressTechnologies || []).map(x => ({ [x.tech_id]: x.researchCostPaid }))),
			need = {}, add = (tech, into) => {
				if (Technologies.Eras[tech.era] > eraId) return;
				let res = Object.assign({}, tech.researchCost?.resources || tech.cost?.resources || {}, tech.requirements?.resources || tech.cost?.resources || {});
				for (let [id, n] of Object.entries(res)) into[id] = (into[id] || 0) + n - (paid?.[tech.id]?.[id] || 0);
			};
		for (let tech of Object.values(techs)) for (let parent of tech.parents || []) if (techs[parent] && !techs[parent].children.includes(tech.id)) techs[parent].children.push(tech.id);
		// without the end of the tree nothing would be left
		let removed = techs.the_unknown_teaser ? 1 : 0;
		while (removed) {
			removed = 0;
			for (let id of Object.keys(techs).filter(id => !techs[id].children.length && id !== 'the_unknown_teaser')) {
				delete techs[id];
				removed++;
				for (let tech of Object.values(techs)) tech.children = tech.children.filter(c => c !== id);
			}
		}
		let queue = ['root'], seen = new Set();
		for (let i = 0; i < queue.length; i++) {
			let tech = techs[queue[i]];
			if (!tech || seen.has(tech.id)) continue;
			seen.add(tech.id);
			queue.push(...tech.children);
			if (tech.__class__ !== 'BranchChoiceCompositeNode') {
				if (!unlocked.includes(tech.id) && !tech.isTeaser) add(tech, need);
				continue;
			}
			let branches = [];
			for (let branch of tech.branches || []) {
				let sum = {}, active = false;
				for (let node of branch.nodes || []) {
					if (unlocked.includes(node.id) || paid[node.id]) active = true;
					if (!unlocked.includes(node.id) && !node.isTeaser && node.__class__ !== 'BranchChoiceCompositeNode') add(node, sum);
				}
				if (active) { branches = [sum]; break; }
				branches.push(sum);
			}
			if (!branches.length) continue;
			let cheapest = branches.reduce((a, b) => Object.values(a).reduce((n, v) => n + v, 0) <= Object.values(b).reduce((n, v) => n + v, 0) ? a : b);
			for (let [id, n] of Object.entries(cheapest)) need[id] = (need[id] || 0) + n;
		}
		return need;
	},


	/**
	 * What the net goods are made of since 16.12.2026 (H5, wish of the user, 20.12.2026): every source net, summed over all
	 * goods of the eras, so the bars add up to the change of the net goods. Trade = received minus given (the profit, not the
	 * turnover), research its own bar below 0. { trade, made, battle, quest, research, other } each { est, real }.
	 *  - Recorded (Tracking, table goodsflow, from the first row on): every change by the source of its answer. Trades others
	 *    accepted, not booked by the live push, come from the event log and are taken out of "other" of the same good.
	 *  - Before, reconstructed (≈): trades from the event log (exact), the ledger of the tracking module up to the first
	 *    reading (made, use = research); then per good and day stock change minus the trades of the day: a rise counts as made
	 *    for goods of the Bronze Age (the only goods the user produced) and as quests for all others (told by the user,
	 *    20.12.2026), a fall as research. What came in and went out on the same day cancels.
	 */
	Origin: () => {
		let out = Object.fromEntries(InvestGoods.Kinds.map(k => [k, { est: 0, real: 0 }])), add = (k, n, est) => { if (n) out[k][est ? 'est' : 'real'] += n; },
			flow = InvestGoods.FlowRows, since = flow[0]?.time ?? Infinity, start = (typeof Tracking !== 'undefined' && Tracking.Before?.own[0][0]) || (InvestGoods.Readings[0]?.time ?? since),
			ids = new Set(Object.values(InvestDepth.EraGoods()).flat()), bronze = new Set(InvestDepth.EraGoods().BronzeAge || []),
			trades = InvestGoods.Trades.filter(e => e.time >= start),
			value = (e, good) => (e.need?.good_id === good ? Number(e.need.value) || 0 : 0) - (e.offer?.good_id === good ? Number(e.offer.value) || 0 : 0),
			own = e => (ids.has(e.need?.good_id) ? Number(e.need.value) || 0 : 0) - (ids.has(e.offer?.good_id) ? Number(e.offer.value) || 0 : 0),
			net = (good, from, to) => trades.filter(e => e.time > from && e.time <= to).reduce((n, e) => n + value(e, good), 0);
		// bought on the market and offered again before a reading: trade, not a quest
		let bought = (good, from, to) => { let b = InvestGoods.Offers.bought[good], n = b && b.time > from && b.time <= to ? b.n : 0; add('trade', n, true); return n; };
		// before the recording
		for (let e of trades) if (e.time < since) add('trade', own(e), true);
		// start = stock before, trade = in the event log already: no bar of their own
		for (let r of InvestGoods.Ledger) if (r.time < since && ids.has(r.good) && (r.src === 'made' || r.src === 'use')) add(r.src === 'made' ? 'made' : 'research', r.change, true);
		// the first reading (end of the ledger), then the last reading of every day
		let points = [], readings = InvestGoods.Readings.filter(r => r.time < since);
		for (let [i, r] of readings.entries()) {
			let day = moment(r.time).format('YYYY-MM-DD'), point = { day: day, end: Math.min(r.time, since), stock: r.stock };
			if (i > 1 && points.at(-1).day === day) points[points.length - 1] = point;
			else points.push(point);
		}
		for (let i = 1; i < points.length; i++) for (let good of ids) {
			// goods in own offers are still there
			let have = p => (Number(p.stock[good]) || 0) + InvestGoods.Offers.at(good, p.end), other = have(points[i]) - have(points[i - 1]) - net(good, points[i - 1].end, points[i].end) - bought(good, points[i - 1].end, points[i].end);
			add(other < 0 ? 'research' : bronze.has(good) ? 'made' : 'quest', other, true);
		}
		// from the last reading to the first recorded stock (review 20.12.2026: else this hour was missing and Σ was off):
		// the stock before the first row of a good, a good without rows has not changed since then
		if (flow.length && points.length) {
			let lastPoint = points.at(-1), first = {};
			for (let r of flow) if (!(r.good in first)) first[r.good] = r.stock - r.change;
			for (let good of ids) {
				let other = (good in first ? first[good] : InvestGoods.Stock(good)) + (InvestGoods.Offers.start[good] || 0) - (Number(lastPoint.stock[good]) || 0) - InvestGoods.Offers.at(good, lastPoint.end) - net(good, lastPoint.end, since) - bought(good, lastPoint.end, since);
				add(other < 0 ? 'research' : bronze.has(good) ? 'made' : 'quest', other, true);
			}
		}
		// recorded
		let others = {}, booked = new Set(flow.filter(r => r.src === 'trade' && r.ref != null).map(r => String(r.ref)));
		for (let r of flow) {
			if (!ids.has(r.good)) continue;
			if (r.src === 'other' || !out[r.src]) others[r.good] = (others[r.good] || 0) + r.change;
			else add(r.src, r.change, false);
		}
		// trades of the log that the recording booked already (live push, ref = event id) count once. Received goods come out
		// of "other"; the given ones left when the offer was made (booked as trade), or were open at the start (below)
		for (let e of trades) {
			if (e.time < since || booked.has(String(e.eventid))) continue;
			let got = e.need?.good_id, n = Number(e.need?.value) || 0;
			if (ids.has(got) && n) { add('trade', n, false); others[got] = (others[got] || 0) - n; }
		}
		// making an offer is booked as given: what is still open or came back is no loss
		let now = Date.now();
		for (let good of Object.keys(InvestGoods.Offers.steps)) {
			if (!ids.has(good)) continue;
			let came = InvestGoods.Offers.back[good] || 0;
			others[good] = (others[good] || 0) - came;
			add('trade', InvestGoods.Offers.at(good, now) - (InvestGoods.Offers.start[good] || 0) + came, false);
		}
		for (let good of Object.keys(others)) add('other', others[good], false);
		return { kinds: out, since: since };
	},
	Kinds: ['trade', 'made', 'battle', 'quest', 'research', 'other'],
	KindColors: { trade: '#338ced', made: '#0aac23', battle: '#e24d8b', quest: '#d28e05', research: '#eb6263', other: '#9887ef' },


	/**
	 * The parts as six bars instead of Ø per day (wish of the user, 20.12.2026). A bar is a share (wish of the user,
	 * 21.12.2026): an inflow of all inflows, an outflow of all outflows, each side 100 %, the share next to the bar. Full colour: the
	 * reconstructed part is drawn like the recorded one (wish of the user, 21.12.2026, like the stats), the split is in the
	 * tooltip; below 0 with a minus. Name and value under the bar, the value green (red below 0), so it never runs into the bar; no sum below
	 * (wish of the user, 20.12.2026: Σ, goods > 0 and era away, the sum is in the tooltip of the head).
	 */
	OriginSum: () => {
		let o = InvestGoods.Origin(), n = InvestGoods.Kinds.reduce((sum, k) => sum + o.kinds[k].est + o.kinds[k].real, 0);
		return (n > 0 ? '+' : n < 0 ? '−' : '') + InvestDepth.Num(Math.abs(n));
	},
	OriginHtml: () => {
		let t = InvestDepth.t, o = InvestGoods.Origin(), total = k => o.kinds[k].est + o.kinds[k].real,
			sum = side => InvestGoods.Kinds.reduce((n, k) => n + Math.max(0, side * total(k)), 0),
			ins = sum(1), outs = sum(-1),
			share = k => total(k) > 0 ? total(k) / ins : total(k) < 0 ? -total(k) / outs : 0,
			since = o.since === Infinity ? '' : moment(o.since).format('DD.MM. HH:mm'),
			signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + InvestBP.Compact(Math.abs(n));
		// inflows first (with 0), a line, then the outflows (wish of the user, 21.12.2026)
		let row = k => {
			let v = o.kinds[k], color = InvestGoods.KindColors[k],
				pct = Math.round(share(k) * 100),
				tip = `${t('From_' + k)}: ${signed(total(k))}` + (total(k) ? ` (${t(total(k) > 0 ? 'OriginShareIn' : 'OriginShareOut', { n: pct })})` : '') + '\n' + (v.est ? `≈ ${signed(v.est)} ${t('OriginEst')}\n` : '') + (since ? `${signed(v.real)} ${t('OriginReal', { date: since })}` : t('OriginNone'));
			return `<div class="id-or" title="${FH.HTML.Tooltip(tip + '\n\n' + t('From_' + k + 'Desc'))}">`
				+ `<div class="id-orl"><div class="id-orb"><i style="width:${share(k) * 100}%;background:${color}"></i></div><em>${total(k) ? pct + ' %' : ''}</em></div>`
				+ `<div class="id-fig"><span>${t('From_' + k)}</span><b class="${total(k) < 0 ? 'id-neg' : 'id-pos'}">${v.est && !v.real ? '≈' : ''}${signed(total(k))}</b></div></div>`;
		}, inK = InvestGoods.Kinds.filter(k => total(k) >= 0), outK = InvestGoods.Kinds.filter(k => total(k) < 0);
		return inK.map(row).join('') + (outK.length ? `<div class="id-orsep"></div>` + outK.map(row).join('') : '');
	},


	/**
	 * Exchange of one GB (H4, 20.12.2026, checked in the backup of 19.12.2026: npcTradeIn gives 2 pieces and gets 1 chosen
	 * piece, the costs of getExchangeCosts on top, at most 5 a day). It makes no blueprints, it turns surplus pieces into
	 * missing ones. Needed per piece = sets up to the goal level of the BP tab (UnlockCosts, one of each piece per set).
	 * Per kind: missing M, surplus S, exchanges = min(M, floor(S / 2)), the rest only with new blueprints. Exact, no guess.
	 * @returns {{ level, trades, rest, kinds: { c, g }, cost, left, time } | { error }}
	 */
	Trade: (gb, level) => {
		if (!level) return { error: 'NoTarget' };
		let entity = typeof GBLevels !== 'undefined' ? GBLevels.Entity(gb) : null, state = entity ? GBLevels.State(entity) : { level: 0, max: null },
			goal = InvestBP.Goal(gb, state.level, state.max, level), now = InvestDepth.Snaps[gb]?.at(-1);
		if (!goal) return { error: 'NoTarget' };
		if (!now?.pc) return { error: 'NoPieces' };
		let kinds = {};
		for (let k of ['c', 'g']) {
			let sets = (k === 'c' ? goal.needC : goal.needG) / 9, pieces = now['p' + k] || Array(9).fill(0),
				missing = pieces.reduce((n, p) => n + Math.max(0, sets - p), 0), surplus = pieces.reduce((n, p) => n + Math.max(0, p - sets), 0),
				trades = Math.min(missing, Math.floor(surplus / 2));
			kinds[k] = { sets: sets, missing: missing, surplus: surplus, trades: trades, rest: missing - trades };
		}
		let cost = InvestDepth.Costs[gb];
		return {
			level: goal.to, kinds: kinds, trades: kinds.c.trades + kinds.g.trades, rest: kinds.c.rest + kinds.g.rest,
			cost: cost?.costs || null, left: cost?.left, time: cost?.time, seen: now.time
		};
	},


	/**
	 * Goal level of a GB for the exchange: its own (wish of the user, 20.12.2026: may differ from the BP tab), without one
	 * the goal of the BP tab.
	 */
	Level: (goal) => goal.target || InvestBP.Load().target[goal.gb] || 0,


	/**
	 * What a goal needs: { title, kind, rows: [{ era, cells }], extra, eta, covered, note, need }.
	 */
	Plan: (goal) => {
		let t = InvestDepth.t, eras = InvestDepth.EraGoods(), current = Technologies.Eras[FH.CurrentEra] || FH.CurrentEraID;
		if (goal.type === 'bp') {
			let gb = goal.gb, level = InvestGoods.Level(goal), x = InvestGoods.Trade(gb, level),
				title = InvestDepth.GbName(gb) + (level ? ' → ' + level : '');
			if (x.error) return { title: title, kind: t('GoalBP'), rows: [], extra: `<p class="id-note">${t(x.error)}</p>`, eta: '–', covered: null, note: '' };
			let goods = Object.entries(x.cost || {}).filter(([id]) => id !== 'money' && id !== 'supplies'),
				cells = goods.map(([id, n]) => InvestGoods.Cell(id, n * x.trades)),
				perDay = Math.max(1, x.left ?? 5),
				days = Math.max(x.trades ? Math.ceil(x.trades / 5) : 0, ...cells.map(c => c.days)),
				line = (label, value, cls = '') => `<div class="id-stage${cls}"><span>${label}</span><b>${value}</b></div>`,
				extra = line(t('TradesN'), x.trades ? InvestDepth.Num(x.trades) : '✓ ' + t('NoTradeNeeded'))
					+ (x.rest ? line(t('PiecesLeft'), InvestDepth.Num(x.rest), ' id-warn') : '')
					+ (x.trades && !x.cost ? `<p class="id-note">${t('NoCosts')}</p>` : '')
					+ (x.trades && x.cost?.money ? line(t('CoinsSupplies'), `${InvestDepth.Short(x.cost.money * x.trades)} / ${InvestDepth.Short((x.cost.supplies || 0) * x.trades)}`) : '');
			return {
				title: title, kind: t('GoalBP'), rows: cells.length && x.trades ? [{ era: '', cells: cells }] : [], extra: extra,
				covered: x.trades && x.cost ? InvestGoods.Covered(cells) : null,
				eta: !x.trades ? '✓' : days === Infinity ? `<span class="id-down">${t('Open')}</span>` : '≥ ' + t('Eta', { n: days }).replace('≈ ', ''),
				note: x.cost ? t('Seen', { date: moment(x.time).format('DD.MM. HH:mm') }) : '',
				tip: t('TradeDesc', { day: perDay }) + `\n${t('Bronze')}: ${x.kinds.c.missing} / ${x.kinds.c.surplus}` + (x.kinds.g.sets ? `\n${t('GoldLabel')}: ${x.kinds.g.missing} / ${x.kinds.g.surplus} (${t('GoldUntested')})` : '')
			};
		}
		// thin column (wish of the user, 21.12.2026): "this era" = the rest of the current era, when nothing is left by itself
		// the next one; "next era" = the rest of the current era and the next one together
		let next = goal.type === 'next', target = next ? current + (goal.span === 'next' ? 1 : 0) : Technologies.Eras[goal.era] || current + 2,
			need = InvestGoods.Research(target);
		if (next && target === current && need && !Object.values(need).some(n => n > 0)) need = InvestGoods.Research(++target);
		let kind = !next ? t('GoalEra') : target === current ? t('ThisEra') : t('NextEra'),
			title = next ? InvestDepth.EraShort(Technologies.EraNames[target]) : InvestDepth.EraLong(Technologies.EraNames[target]);
		if (!need) return { title: title, kind: kind, rows: [], extra: `<p class="id-note">${t('NoResearch')}</p>`, eta: '–', covered: null, note: '' };
		let rows = Object.entries(eras).map(([era, ids]) => ({ era: era, cells: ids.filter(id => need[id] > 0).map(id => InvestGoods.Cell(id, need[id])) }))
			.filter(r => r.cells.length).map(r => Object.assign(r, { cells: eras[r.era].map(id => need[id] > 0 ? r.cells.find(c => c.id === id) : null) }));
		return { title: title, kind: kind, rows: rows, need: need, covered: InvestGoods.Covered(rows.flatMap(r => r.cells.filter(Boolean))), eta: InvestGoods.Eta(rows.flatMap(r => r.cells.filter(Boolean))), note: t('ResearchNote'), extra: '' };
	},


	Cell: (id, need) => {
		let have = InvestGoods.Stock(id), miss = Math.max(0, need - have), flow = InvestGoods.Flow(id);
		return { id: id, need: need, have: have, miss: miss, days: miss ? (flow > 0 ? Math.ceil(miss / flow) : Infinity) : 0 };
	},


	Covered: (cells) => {
		let need = cells.reduce((n, c) => n + c.need, 0);
		return need ? cells.reduce((n, c) => n + Math.min(c.need, c.have), 0) / need : 1;
	},


	Eta: (cells) => {
		let days = Math.max(0, ...cells.map(c => c.days));
		return days === Infinity ? `<span class="id-down">${InvestDepth.t('Open')}</span>` : days ? InvestDepth.t('Eta', { n: days }) : '✓';
	},


	/**
	 * Symbol of a good like in the technologies box (goods sprite of upstream), small.
	 */
	Icon: (id) => FH.Goods.Data?.[id] ? `<span class="goods-sprite id-ic ${FH.Goods.Data[id].id}"></span>` : '',


	/**
	 * Order of the columns (H4, 20.12.2026): the era goal farthest away on the left, then the next eras, the exchanges
	 * (up to two GBs one above the other), the next era as a thin column on the right.
	 */
	Columns: (goals) => {
		let at = g => g.type === 'era' ? Technologies.Eras[g.era] || 0 : 0,
			list = goals.map((g, i) => ({ goal: g, i: i }));
		return [
			...list.filter(x => x.goal.type === 'era').sort((a, b) => at(b.goal) - at(a.goal)).map(x => [x]),
			list.filter(x => x.goal.type === 'bp').slice(0, 2),
			list.filter(x => x.goal.type === 'next').slice(0, 1)
		].filter(c => c.length);
	},
	Max: { era: 3, bp: 2, next: 1 },


	Html: () => {
		let s = Object.assign(InvestGoods.Load(), { days: 0 }), t = InvestDepth.t, eras = InvestDepth.EraGoods(),
			current = FH.CurrentEra && eras[FH.CurrentEra] ? FH.CurrentEra : Object.keys(eras).at(-1),
			pick = s.pick || 'era:' + current, ids = pick.startsWith('good:') ? [pick.slice(5)] : eras[pick.slice(4)] || [];
		let cols = InvestGoods.Columns(s.goals),
			width = col => col[0].goal.type === 'next' ? '74px' : col[0].goal.type === 'bp' ? 'minmax(0, 1fr)' : 'minmax(0, 1.35fr)',
			grid = `<div class="id-grid id-gw" style="grid-template-columns:${cols.map(width).join(' ') || '1fr'}">`
				+ cols.map(col => `<div class="id-stack">${col.map(x => InvestGoods.Card(x.goal, x.i, eras)).join('')}</div>`).join('')
				+ (cols.length ? '' : `<p class="id-empty">${t('Empty')}</p>`) + `</div>`;
		// net goods and the chosen curve back to 16.12. (ledger of the tracking module), ≈ before the first reading
		let nettoRows = InvestGoods.Netto.map(r => ({ time: r.time, v: r.goods })),
			netto = InvestDepth.Series(nettoRows, 0),
			picked = InvestDepth.Series(InvestGoods.Rows(ids), 0),
			real = InvestGoods.Readings[0]?.time,
			select = `<select class="id-pick" data-goods-pick="1">${Object.entries(eras).map(([era, list]) => `<optgroup label="${InvestDepth.esc(InvestDepth.EraLong(era))}">`
				+ `<option value="era:${era}"${pick === 'era:' + era ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.EraLong(era))} (${t('AllFive')})</option>`
				+ list.map(id => `<option value="good:${id}"${pick === 'good:' + id ? ' selected' : ''}>  ${InvestDepth.esc(InvestDepth.GoodName(id))}</option>`).join('') + `</optgroup>`).join('')}</select>`;
		// figures behind a wall like the BP tab
		let wall = `<div class="id-wall">`
			// head like the goal columns: small kind, title below (wish of the user, 21.12.2026)
			+ `<div class="id-wg id-orw" title="${FH.HTML.Tooltip(t('OriginDesc') + '\n\nΣ ' + InvestGoods.OriginSum() + '\n' + t('OriginSumDesc'))}"><div class="id-lab"><span class="id-nm">${t('OriginKind')}</span></div><div class="id-val id-title"><span class="id-tt">${t('Origin')}</span></div>`
			+ InvestGoods.OriginHtml() + `</div>`
			+ `</div>`;
		return `<div class="idw id-bpw id-goodsw">${grid}${wall}<div class="id-side">`
			+ InvestBP.Side(t('NetGoods'), netto, InvestDepth.Colors[5], t('NetGoodsDesc', { n: InvestDepth.Num(InvestGoods.InOffers()) }), real, `<span class="id-bigbtn" data-goods-big="1" title="${FH.HTML.Tooltip(t('BigDesc'))}">⤢</span>`, InvestGoods.Steps)
			+ InvestBP.Side(select, picked, InvestDepth.Colors[4], t('PickDesc'), real, '', InvestGoods.Steps)
			+ `</div></div>` + (InvestGoods.Detail !== null ? InvestGoods.DetailHtml(s.goals[InvestGoods.Detail]) : '')
			+ (InvestGoods.Big ? InvestGoods.BigHtml(s) : '');
	},


	/**
	 * Whole history of the goods, one line per era (sum of its five goods) in its own colour, over the whole tab (H6, wish
	 * of the user, 20.12.2026). Legend on top, a click on it hides an era (Chart.js). 7 T / 30 T / all.
	 */
	Big: false,
	BigChart: null,
	BigHtml: (s) => {
		let t = InvestDepth.t, days = s.bigDays ?? 0;
		return `<div class="id-big"><div class="id-mt"><span>${t('BigTitle')}</span><span class="id-bigbar">`
			+ InvestDepth.Periods().filter(v => v !== 1).map(v => `<button class="btn btn-slim${v === days ? ' btn-active' : ''}" data-goods-bigdays="${v}">${v ? FH.helper.str.Replacer(FH.t('Boxes.InvestStats.Days'), { n: v }) : FH.t('Boxes.InvestStats.All')}</button>`).join('')
			+ `<i data-goods-big-close="1">✕</i></span></div><div class="id-bigw"><div class="id-bigc"><canvas></canvas></div><div class="id-biglegend"></div></div></div>`;
	},
	DrawBig: () => {
		InvestGoods.BigChart?.destroy();
		InvestGoods.BigChart = null;
		let canvas = $('#invest-goods .id-big canvas')[0];
		if (!canvas || typeof Chart === 'undefined') return;
		let days = InvestGoods.Load().bigDays ?? 0, eras = Object.entries(InvestDepth.EraGoods()), n = eras.length,
			// every era, also the ones not reached yet: they lie at 0 (wish of the user, 20.12.2026)
			sets = eras.map(([era, ids], i) => ({ era: era, points: InvestDepth.Series(InvestGoods.Rows(ids), days), color: `hsl(${Math.round(i * 360 / n)}, 70%, 60%)` })),
			had = sets.filter(x => x.points.length);
		if (!had.length) return;
		let min = Math.min(...had.map(x => x.points[0].x)), max = Math.max(...had.map(x => x.points.at(-1).x)), ink = 'rgba(216,207,196,0.7)';
		for (let x of sets) {
			x.empty = !x.points.some(p => p.y > 0);
			if (!x.points.length) x.points = [{ x: min, y: 0 }, { x: max, y: 0 }];
		}
		InvestGoods.BigChart = new Chart(canvas, {
			type: 'line',
			data: { datasets: sets.map(x => ({ label: InvestDepth.EraShort(x.era) || x.era, data: InvestGoods.Thin(x.points), borderColor: x.color, backgroundColor: x.color, borderWidth: 1.8, pointRadius: 0, pointHitRadius: 4, cubicInterpolationMode: 'monotone' })) },
			options: {
				animation: false, maintainAspectRatio: false, parsing: false, normalized: true,
				interaction: { mode: 'nearest', intersect: false },
				plugins: {
					legend: { display: false },
					tooltip: { callbacks: { title: items => items.length ? moment(items[0].parsed.x).format('DD.MM. HH:mm') : '', label: item => `${item.dataset.label}: ${InvestDepth.Num(item.parsed.y)}` } }
				},
				scales: {
					x: { type: 'time', min: min, max: max, ticks: { color: ink, font: { size: 9 }, maxTicksLimit: 8, callback: v => moment(v).format(max - min > InvestStats.Day * 1.5 ? 'DD.MM.' : 'HH:mm') }, grid: { color: 'rgba(255,255,255,0.05)' } },
					y: { min: 0, ticks: { color: ink, font: { size: 9 }, callback: v => InvestDepth.Short(v) }, grid: { color: 'rgba(255,255,255,0.05)' } }
				}
			}
		});
		// legend of our own: three even columns beside the chart (wish of the user, 20.12.2026: cleaner, all eras), a click
		// hides an era; eras without goods paler
		let $legend = $('#invest-goods .id-biglegend').empty();
		sets.forEach((x, i) => $(`<span data-goods-era="${i}"${x.empty ? ' class="id-zero"' : ''}><i style="background:${x.color}"></i>${InvestDepth.esc(InvestDepth.EraShort(x.era) || x.era)}</span>`).appendTo($legend));
	},


	/**
	 * Smooth like the curves of the tab: the stock at up to 60 evenly spaced times (a monotone curve through them, first
	 * and last value exact), so the hourly jumps do not make a saw.
	 */
	Thin: (points) => {
		if (points.length < 3) return points;
		let x0 = points[0].x, x1 = points.at(-1).x, n = Math.min(60, points.length), at = v => (points.findLast(p => p.x <= v) || points[0]).y;
		return Array.from({ length: n }, (_, i) => { let x = x0 + (x1 - x0) * i / (n - 1); return { x: x, y: i === n - 1 ? points.at(-1).y : at(x) }; });
	},


	Card: (goal, i, eras) => {
		let t = InvestDepth.t, color = goal.type === 'bp' ? InvestDepth.Colors[4] : InvestDepth.Colors[2], thin = goal.type === 'next';
		if (InvestGoods.Editing === i) return InvestGoods.Editor(goal, i, eras);
		let p = InvestGoods.Plan(goal), num = InvestBP.Compact,
			cell = c => `<div class="id-gc${c.miss ? ' id-short' : ''}" title="${FH.HTML.Tooltip(`${InvestDepth.GoodName(c.id)}: ${InvestDepth.Num(c.have)} / ${InvestDepth.Num(c.need)}` + (c.miss ? '\n' + (c.days === Infinity ? t('NoFlow') : t('Eta', { n: c.days })) : ''))}">`
				+ `<i style="width:${Math.min(100, c.have / c.need * 100)}%"></i>${InvestGoods.Icon(c.id)}<b>${c.miss ? '−' + num(c.miss) : '✓'}</b></div>`,
			// thin column: only what is missing, one below the other
			grid = thin ? p.rows.flatMap(r => r.cells.filter(c => c && c.miss)).map(cell).join('') || (p.rows.length ? `<div class="id-gc">✓</div>` : '')
				: p.rows.map(r => `<div class="id-gg"><span>${r.era ? InvestDepth.EraShort(r.era) : ''}</span>${r.cells.map(c => c ? cell(c) : `<div class="id-gc id-none"></div>`).join('')}</div>`).join(''),
			open = p.need ? ` id-open" data-goods-detail="${i}" title="${FH.HTML.Tooltip(t('DetailDesc'))}` : '';
		return `<div class="id-cell${thin ? ' id-thin' : ''}"${p.tip ? ` title="${FH.HTML.Tooltip(p.tip)}"` : ''}>`
			+ `<div class="id-lab"><span class="id-nm">${p.kind}</span><span class="id-era"><span class="id-set" data-goods-edit="${i}">✎</span></span></div>`
			+ `<div class="id-val id-title"><span class="id-tt${open}">${InvestDepth.esc(p.title)}</span>${thin || p.covered === null ? '' : `<span class="id-dl id-pct" style="color:${color}">${Math.floor(p.covered * 100)} %</span>`}</div>`
			// fills like the bar of the BP tab, lying (wish of the user, 20.12.2026)
			+ `<div class="id-hbar"><i style="width:${(p.covered ?? 0) * 100}%;background:linear-gradient(90deg, ${color}33, ${color}bb);border-color:${color}"></i></div>`
			+ `<div class="id-gl">${thin ? `<span>${p.covered === null ? '' : Math.floor(p.covered * 100) + ' %'}</span><span>${p.eta}</span>` : `<span class="id-eta2">${p.eta}</span><span>${p.note}</span>`}</div>`
			+ `<div class="id-goods">${grid}${p.extra}</div></div>`;
	},


	/**
	 * Every good of an era goal as a table like the technologies box: symbol, good, need, stock, difference (H4, 20.12.2026).
	 * Scrolls when long (Future Era).
	 */
	Detail: null,
	DetailHtml: (goal) => {
		let t = InvestDepth.t, p = goal && InvestGoods.Plan(goal);
		if (!p?.need) return '';
		let rows = p.rows.flatMap(r => r.cells.filter(Boolean).map(c => ({ era: r.era, c: c })));
		return `<div class="id-detail"><div class="id-mt">${InvestDepth.esc(p.kind)}: ${InvestDepth.esc(p.title)}<i data-goods-detail-close="1">✕</i></div>`
			+ `<div class="id-dl2"><div class="id-drow id-mhead"><span></span><span>${t('ColGood')}</span><span>${t('ColNeed')}</span><span>${t('ColHave')}</span><span>${t('ColDiff')}</span></div>`
			+ (rows.length ? '' : `<p class="id-note">${t('DetailNone')}</p>`)
			+ rows.map(({ era, c }) => `<div class="id-drow"><span>${InvestGoods.Icon(c.id)}</span><span>${InvestDepth.esc(InvestDepth.GoodName(c.id))} <i>${InvestDepth.EraShort(era)}</i></span>`
				+ `<span>${InvestDepth.Num(c.need)}</span><span>${InvestDepth.Num(c.have)}</span><span class="${c.have >= c.need ? 'id-up' : 'id-down'}">${InvestDepth.Num(c.have - c.need)}</span></div>`).join('')
			+ `</div></div>`;
	},


	/**
	 * Inline editor of a goal: era or great building; the goal level of a GB is the one of the BP tab.
	 */
	Editor: (goal, i, eras) => {
		let t = InvestDepth.t, current = Technologies.Eras[FH.CurrentEra] || 0,
			later = Object.keys(eras).filter(e => Technologies.Eras[e] > current),
			own = typeof GBLevels !== 'undefined' ? GBLevels.Entities().map(e => e.cityentity_id) : [],
			gbs = [...new Set(Object.keys(InvestDepth.Snaps).concat(Object.keys(InvestDepth.Costs), own))];
		return `<div class="id-cell id-edit" data-goods-form="${i}" data-type="${goal.type}">`
			+ `<div class="id-lab"><span class="id-nm">${t('EditGoal')}</span></div>`
			+ (goal.type === 'era' ? `<label>${t('GoalEra')} <select name="era">${later.map(e => `<option value="${e}"${goal.era === e ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.EraLong(e))}</option>`).join('')}</select></label>` : '')
			+ (goal.type === 'bp' ? `<label>${t('GB')} <select name="gb">${gbs.map(gb => `<option value="${gb}"${goal.gb === gb ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.GbName(gb))}</option>`).join('')}</select></label>`
				+ `<label>${t('MenuGoal')} <input type="number" name="target" min="1" value="${goal.target || ''}" placeholder="${InvestBP.Load().target[goal.gb] || '–'}"></label><p class="id-note">${t('TargetShared')}</p>` : '')
			+ (goal.type === 'next' ? `<label class="id-col">${t('Span')} <select name="span">${['this', 'next'].map(v => `<option value="${v}"${(goal.span || 'this') === v ? ' selected' : ''}>${t(v === 'this' ? 'ThisEra' : 'NextEra')}</option>`).join('')}</select></label>` : '')
			+ `<div class="id-buttons"><button class="btn btn-slim" data-goods-save="${i}">✓</button><button class="btn btn-slim" data-goods-cancel="1">✕</button></div>`
			+ `</div>`;
	},


	Bind: ($tab) => {
		$tab.on('change', '[data-goods-pick]', function () { InvestGoods.Set({ pick: this.value }); })
			.on('click', '[data-goods-edit]', function () { InvestGoods.Editing = Number(this.dataset.goodsEdit); InvestDepth.Refresh(); })
			.on('click', '[data-goods-big]', (e) => { e.stopPropagation(); InvestGoods.Big = true; InvestDepth.Refresh(); })
			.on('click', '[data-goods-big-close]', (e) => { e.stopPropagation(); InvestGoods.Big = false; InvestGoods.BigChart?.destroy(); InvestGoods.BigChart = null; InvestDepth.Refresh(); })
			.on('click', '[data-goods-bigdays]', function (e) { e.stopPropagation(); InvestGoods.Set({ bigDays: Number(this.dataset.goodsBigdays) }); })
			.on('click', '[data-goods-era]', function (e) {
				e.stopPropagation();
				let chart = InvestGoods.BigChart, i = Number(this.dataset.goodsEra);
				if (!chart) return;
				chart.setDatasetVisibility(i, !chart.isDatasetVisible(i));
				chart.update();
				$(this).toggleClass('id-off', !chart.isDatasetVisible(i));
			})
			.on('click', '.id-big', (e) => e.stopPropagation())
			.on('click', '[data-goods-detail]', function (e) { e.stopPropagation(); InvestGoods.Detail = Number(this.dataset.goodsDetail); InvestDepth.Refresh(); })
			.on('click', '.id-detail', (e) => { if (!$(e.target).is('[data-goods-detail-close]')) e.stopPropagation(); })
			.on('click', () => { if (InvestGoods.Detail === null) return; InvestGoods.Detail = null; InvestDepth.Refresh(); })
			.on('click', '[data-goods-cancel]', () => { InvestGoods.Editing = null; InvestDepth.Refresh(); })
			.on('click', '[data-goods-save]', function () {
				let i = Number(this.dataset.goodsSave), $form = $tab.find(`[data-goods-form="${i}"]`), goals = InvestGoods.Load().goals,
					val = name => $form.find(`[name="${name}"]`).val(), type = $form.data('type');
				// own goal level of the exchange, empty = the one of the BP tab
				goals[i] = type === 'bp' ? { type: type, gb: val('gb'), target: parseInt(val('target'), 10) || 0 } : type === 'era' ? { type: type, era: val('era') } : { type: type, span: val('span') === 'next' ? 'next' : 'this' };
				InvestGoods.Editing = null;
				InvestGoods.Set({ goals: goals });
			})
			.on('keydown', 'input, select', (e) => e.stopPropagation());
	}
};

// like the tab "statistics": leaving the town hall or the tab sets the period back to all
{
	let leave = Investment.LeaveList;
	Investment.LeaveList = (...args) => {
		InvestDepth.Reset();
		return leave?.(...args);
	};
}

$(document).on('mousedown', '#InvestmentBody .investment-tabs > ul.horizontal > li:not(.active) > a', () => {
	let href = $('#InvestmentBody .investment-tabs > ul.horizontal > li.active > a').attr('href');
	if (href === '#invest-bp' || href === '#invest-goods') InvestDepth.Reset();
});
