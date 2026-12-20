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
				let next = { time: r.time, c: last.c, g: last.g };
				for (let p of [].concat(r.request?.[0] || [])) if (p?.building_id === d.building_id) next[tier(p)] -= Number(p.amount) || 0;
				next[tier(d)] += Number(d.amount) || 0;
				snaps[d.building_id].push({ time: r.time, c: Math.max(0, next.c), g: Math.max(0, next.g) });
				continue;
			}
			let list = Array.isArray(d?.blueprints) ? d.blueprints : d?.blueprints?.blueprints,
				gb = d?.cityentity_id || d?.blueprints?.buildingId;
			if (!gb || !Array.isArray(list)) continue;
			let c = 0, g = 0;
			for (let p of list) {
				if (p.building_id && p.building_id !== gb) continue;
				if (p.tier?.value === 'gold') g += Number(p.amount) || 0;
				else c += Number(p.amount) || 0;
			}
			(snaps[gb] ||= []).push({ time: r.time, c: c, g: g });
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
	 * Draws a curve into a .idp element after the layout, in real pixels: straight lines between the real values (a jump
	 * stays a jump), dots on few points, smallest and largest value, start and end of the time. data-goal: dashed line.
	 */
	Plot: (el) => {
		let points = JSON.parse(el.dataset.points || '[]'), color = el.dataset.color, goal = el.dataset.goal ? Number(el.dataset.goal) : null,
			mini = !!el.dataset.mini, smooth = !!el.dataset.smooth, axes = !!el.dataset.axes, w = el.clientWidth, h = el.clientHeight;
		if (w < 20 || h < 16 || !points.length) { el.innerHTML = ''; return; }
		let L = mini || (smooth && !axes) ? 2 : 26, B = mini ? 2 : 11, T = mini ? 3 : 5, R = mini ? 4 : 6,
			ys = points.map(p => p.y), min = Math.min(...ys), max = Math.max(...ys);
		if (goal !== null && goal <= max * 1.6) max = Math.max(max, goal);
		let room = ((max - min) || Math.max(1, max * 0.1)) * InvestChart.Room, x0 = points[0].x, x1 = points.at(-1).x || x0 + 1;
		min -= room; max += room;
		let x = v => L + (x1 > x0 ? (v - x0) / (x1 - x0) : 1) * (w - L - R), y = v => T + (h - T - B) * (1 - (v - min) / (max - min)),
			ink = 'rgba(216,207,196,0.6)', id = 'idp' + Math.random().toString(36).slice(2), svg = '',
			d = points.map((p, i) => (i ? 'L' : 'M') + x(p.x).toFixed(1) + ',' + y(p.y).toFixed(1)).join(' ');
		// smooth like the statistics (BP, 20.12.2026): the stock at evenly spaced times, a monotone curve through them, no
		// lines for the smallest and largest value; first and last value stay exact
		if (smooth && points.length > 1 && typeof GBLevels !== 'undefined') {
			let n = Math.min(16, Math.max(points.length, 3)), at = v => (points.findLast(p => p.x <= v) || points[0]).y;
			d = GBLevels.Path(Array.from({ length: n }, (_, i) => { let v = x0 + (x1 - x0) * i / (n - 1); return [x(v), y(i === n - 1 ? points.at(-1).y : at(v))]; })) || d;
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
			+ `<path d="${d} L${x(x1)},${h - B} L${L},${h - B} Z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${mini ? 1.5 : 2}" stroke-linejoin="round"/>`;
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
		if (goods) $('#invest-goods').html(html(InvestGoods.Html));
		InvestDepth.Fit();
	},


	/**
	 * Period back to all when the player leaves the town hall or the tab, like the tab "statistics".
	 */
	Reset: () => {
		InvestBP.Menu = null;
		for (let [key, defaults] of [[InvestBP.Key, InvestBP.Defaults], [InvestGoods.Key, InvestGoods.Defaults]])
			if (InvestDepth.Load(key, defaults).days) InvestDepth.Save(key, defaults, { days: 0 });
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
			if ($('#invest-bp:visible, #invest-goods:visible').filter(':hover').length || $('#InvestmentBody .id-edit').length || InvestBP.Menu !== null) return;
			InvestDepth.Refresh();
		}, 60000);
	}
};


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

		InvestBP.Pasts = Object.fromEntries(Object.keys(snaps).map(gb => [gb, InvestBP.Past(gb)]));
		let cells = shown.map((gb, i) => InvestBP.Cell(gb, i, s)).join(''),
			all = Object.values(snaps),
			gross = key => all.reduce((n, l) => n + InvestBP.Gross(l, key), 0),
			// every GB worked back to the start before its first stock seen (Past), the net curves are their sum
			lists = Object.keys(snaps).map(gb => InvestBP.Pasts[gb].concat(snaps[gb])),
			guessed = Math.max(0, ...Object.keys(snaps).filter(gb => InvestBP.Pasts[gb].length).map(gb => snaps[gb][0].time)),
			bronzeRows = InvestDepth.Total(lists, 'c'), goldAll = InvestDepth.Total(lists, 'g'),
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
	Side: (title, points, color, desc, real) => {
		let last = points.at(-1)?.y ?? 0;
		return `<div class="id-cell" title="${FH.HTML.Tooltip(desc)}"><div class="id-sh"><span>${title}</span><b style="color:${color}">${InvestDepth.Num(last)}</b></div>`
			+ `<div class="idp" data-smooth="1" data-axes="1"${real ? ` data-real="${real}"` : ''} data-points='${JSON.stringify(points)}' data-color="${color}"></div></div>`;
	},


	/**
	 * A GB worked back from its first stock seen to Start (wish of the user, 20.12.2026): the blueprints of the investments
	 * into this GB at their real time (gold for gold levels, g), the rest (quests, gifts, fights, use) evenly, at the rate
	 * seen since the first stock: received at least minus the investments, per day. Rows { time, c, g, est }; computed anew
	 * with every drawing, a real stock always wins. Bookings without a number count InvestChart.BpEach each.
	 */
	Start: new Date(2026, 11, 16).getTime(),
	Pasts: {},
	Past: (gb) => {
		let list = InvestDepth.Snaps[gb], first = list?.[0], day = InvestStats.Day;
		if (!first || first.time <= InvestBP.Start) return [];
		let t1 = first.time, mine = InvestDepth.Raw.filter(o => o.e === gb && o.date),
			bp = o => typeof o.bp === 'number' ? o.bp : (typeof InvestChart !== 'undefined' ? InvestChart.BpEach : 3) * (o.c || 1),
			booked = (k, from, to) => mine.filter(o => (o.g ? 'g' : 'c') === k && o.date > from && o.date <= to).reduce((n, o) => n + bp(o), 0),
			days = Math.max(1, (Date.now() - t1) / day),
			rest = { c: 0, g: 0 };
		for (let k of ['c', 'g']) rest[k] = Math.max(0, (InvestBP.Gross(list, k) - first[k] - booked(k, t1, Date.now())) / days);
		let times = new Set([InvestBP.Start, t1 - 1]);
		for (let t = InvestBP.Start + day; t < t1; t += day) times.add(t);
		for (let o of mine) if (o.date > InvestBP.Start && o.date < t1) times.add(o.date);
		return [...times].sort((a, b) => a - b).map(time => {
			let v = k => Math.max(0, Math.round(first[k] - booked(k, time, t1) - rest[k] * (t1 - time) / day));
			return { time: time, c: v('c'), g: v('g'), est: 1 };
		});
	},


	/**
	 * Way to the goal level of a GB from the table of upstream: FP of the levels (tooltip) and blueprints still to unlock up
	 * to the goal: UnlockCosts in sets of 9 like the part calculator, counted from the unlocked level. null without goal.
	 */
	GoldWeight: 3,
	// short from 1000 on, three digits (1,08K), so the small line never wraps (wish of the user, 20.12.2026)
	Compact: (n) => n < 1000 ? InvestDepth.Num(n) : new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 }).format(n / 1000) + 'K',
	Goal: (gb, level, unlocked, to) => {
		let data = GreatBuildings.Levels[gb], costs = data?.FPCosts;
		if (!costs || !to) return null;
		to = Math.min(to, costs.length);
		let from = Math.max(level, unlocked || 0),
			sum = (list, a, b) => (list || []).slice(a, b).reduce((n, c) => n + (c || 0), 0), fp = sum(costs, level, to),
			needC = 9 * sum(data.UnlockCosts?.CopperBlueprints, from, to), needG = 9 * sum(data.UnlockCosts?.GoldBlueprints, from, to),
			// spent on the levels unlocked already: unlocking moves 9 from the stock to here, the bar keeps its height
			spentC = 9 * sum(data.UnlockCosts?.CopperBlueprints, 0, from), spentG = 9 * sum(data.UnlockCosts?.GoldBlueprints, 0, from),
			own = typeof GBLevels !== 'undefined' ? GBLevels.Plan(gb, to).filter(p => p.level > level && p.level <= to).reduce((n, p) => n + p.own, 0) : null;
		return {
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
			need = { c: goal?.needC || 0, g: goal?.needG || 0 }, spent = { c: goal?.spentC || 0, g: goal?.spentG || 0 },
			past = InvestBP.Pasts[gb] || [],
			// what is missing, gold first; bronze when gold is full or not needed (wish of the user, 20.12.2026)
			key = need.g && (now.g < need.g || now.c >= need.c) ? 'g' : 'c', other = key === 'g' ? 'c' : 'g',
			points = list.length ? InvestDepth.Series(past.concat(list).map(r => ({ time: r.time, v: r[key] })), s.days) : [],
			rateOf = k => list.length ? InvestDepth.Rate(InvestDepth.Series(list.map(r => ({ time: r.time, v: r[k] })), s.days)) : null, fillOf = k => need[k] ? Math.min(1, (now[k] + spent[k]) / (need[k] + spent[k])) : 1;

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
			.concat(goal.levels && goal.own !== null ? [t('OwnPart') + ': ≈ ' + num(goal.own)] : []).join('\n');
		let gauge = `<div class="id-gauge${goal ? '' : ' id-off'}" title="${FH.HTML.Tooltip(tip)}">${fill}</div>`,
			level = !entity ? t('NotBuilt') : t('Level', { n: state.level }) + (goal ? ` / <b>${goal.to}</b>` : ''),
			// "94 / 2.000": the goal in blueprints stands out; ✓ once there are enough
			// goal already unlocked (no blueprints needed any more): ✓ too (bug, 20.12.2026)
			// stock never seen: "?" with what to do, never 0 (20.12.2026: Arctic Orangery looked "not found")
			value = !list.length ? `<span class="id-unknown" title="${FH.HTML.Tooltip(t('NoStockDesc'))}">?</span>` + (goal && !need.c && !need.g ? ' <span class="id-up">✓</span>' : '')
				: num(now[key]) + (goal && !need.c && !need.g ? ' <span class="id-up">✓</span>' : '') + (need[key] ? (now[key] >= need[key] ? ' <span class="id-up">✓</span>' : `<span class="id-target"> / ${need[key] >= 10000 ? InvestBP.Compact(need[key]) : num(need[key])}</span>`) : ''),
			short = InvestBP.Compact,
			small = !list.length ? t('NoStock') : now[other] || need[other] ? t(other === 'g' ? 'GoldN' : 'BronzeN', { n: short(now[other]) + (need[other] ? ' / ' + short(need[other]) : '') }) : '',
			// Ø per day of both kinds right above the line, bronze | gold (wish of the user, 20.12.2026)
			day = k => { let r = rateOf(k); return `<span class="${k === 'g' ? 'id-gold' : 'id-bronze'}">${r === null ? '–' : t('PerDay', { n: InvestDepth.Dec(r) })}</span>`; },
			rates = `<span class="id-rates">${day('c')}${list.some(r => r.g) || need.g ? '<i></i>' + day('g') : ''}</span>`;

		return `<div class="id-cell">`
			+ `<div class="id-lab"><span class="id-nm id-open" data-bp-menu="${i}" title="${FH.HTML.Tooltip(t('MenuDesc'))}">${InvestDepth.esc(InvestDepth.GbName(gb))} ▾</span></div>`
			+ `<div class="id-val" style="color:${key === 'g' ? InvestDepth.Gold : color}"${list.length ? ` title="${FH.HTML.Tooltip(t('Seen', { date: moment(now.time).format('DD.MM. HH:mm') }))}"` : ''}><span class="id-num">${value}</span>${rates}</div>`
			+ `<div class="id-ul"><i style="width:100%;background:${color}"></i></div>`
			+ `<div class="id-gl"><span class="id-lv">${level}</span><span class="${other === 'g' ? 'id-gold' : 'id-bronze'}">${small}</span></div>`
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
			+ order.map(id => {
				let l = InvestDepth.Snaps[id]?.at(-1), name = InvestDepth.GbName(id);
				return `<div class="id-mrow${id === gb ? ' id-on' : ''}" data-bp-pick="${id}"><span title="${InvestDepth.esc(name)}">${InvestDepth.esc(name)}</span>`
					+ `<span>${s.target[id] ? '→ ' + s.target[id] : ''}</span><span class="id-gold">${l?.g || ''}</span><span>${l ? l.c : '–'}</span></div>`;
			}).join('') + `</div></div>`;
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
		$tab.on('click', '[data-bp-days]', function () { InvestBP.Set({ days: Number(this.dataset.bpDays) }); })
			.on('click', '[data-bp-menu]', function (e) {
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

	Load: () => InvestDepth.Load(InvestGoods.Key, InvestGoods.Defaults),
	Set: (change) => { InvestDepth.Save(InvestGoods.Key, InvestGoods.Defaults, change); InvestDepth.Refresh(); },


	LoadData: async () => {
		let readings = [], ledger = [], netto = [];
		try {
			if (typeof IndexDB !== 'undefined') {
				await IndexDB.getDB();
				let db = IndexDB.db, hours = await db.statsTreasurePlayerH.orderBy('date').toArray(), first = hours[0] ? +hours[0].date : Infinity,
					end = r => +r.date + InvestStats.Day - 1,
					days = (await db.statsTreasurePlayerD.orderBy('date').toArray()).filter(r => end(r) < first);
				readings = days.map(r => ({ time: end(r), stock: r.resources || {} })).concat(hours.map(r => ({ time: +r.date, stock: r.resources || {} })));
			}
			if (typeof Tracking !== 'undefined' && Tracking.db) ledger = (await Tracking.db.goods.orderBy('time').toArray()).filter(r => !readings.length || r.time < readings[0].time);
			netto = await InvestChart.Goods();
		}
		catch (e) { console.warn('[InvestDepth]', e); }
		InvestGoods.Readings = readings;
		InvestGoods.Ledger = ledger;
		InvestGoods.Netto = netto;
	},


	Stock: (id) => Number(FH.RessourceStock?.[id] ?? InvestGoods.Readings.at(-1)?.stock?.[id]) || 0,


	/**
	 * Rows { time, v } of the sum of some goods: the ledger (reconstructed), then the readings, at last the stock now.
	 */
	Rows: (ids) => {
		let stock = {}, rows = [], sum = () => ids.reduce((n, id) => n + (stock[id] || 0), 0), set = new Set(ids);
		for (let r of InvestGoods.Ledger) {
			if (!set.has(r.good)) continue;
			stock[r.good] = r.stock;
			rows.push({ time: r.time, v: sum() });
		}
		for (let r of InvestGoods.Readings) {
			for (let id of ids) stock[id] = Number(r.stock[id]) || 0;
			rows.push({ time: r.time, v: sum() });
		}
		if (FH.RessourceStock) rows.push({ time: Date.now(), v: ids.reduce((n, id) => n + InvestGoods.Stock(id), 0) });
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
		return (InvestGoods.Stock(id) - start.v) / span;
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
	 * What a goal needs: { title, kind, rows: [{ era, cells: [{ id, need, have, miss }] }], extra, eta, covered, note }.
	 */
	Plan: (goal) => {
		let t = InvestDepth.t, eras = InvestDepth.EraGoods(), current = Technologies.Eras[FH.CurrentEra] || FH.CurrentEraID;
		if (goal.type === 'bp') {
			let gb = goal.gb, now = InvestDepth.Snaps[gb]?.at(-1)?.c || 0, missing = Math.max(0, (goal.target || 0) - now), cost = InvestDepth.Costs[gb],
				title = `${InvestDepth.GbName(gb)} ${goal.target} BP`;
			if (!cost) return { title: title, kind: t('GoalBP'), rows: [], extra: `<p class="id-note">${t('NoCosts')}</p>`, eta: '–', covered: null, note: t('HaveBP', { n: now }) };
			let goods = Object.entries(cost.costs).filter(([id]) => id !== 'money' && id !== 'supplies'),
				cells = goods.map(([id, n]) => InvestGoods.Cell(id, n * missing)),
				perDay = Math.max(5, cost.left || 0);
			return {
				title: title, kind: t('GoalBP'), rows: [{ era: '', cells: cells }], covered: InvestGoods.Covered(cells),
				eta: missing ? '≥ ' + t('Eta', { n: Math.ceil(missing / perDay) }).replace('≈ ', '') : '✓',
				note: t('Seen', { date: moment(cost.time).format('DD.MM. HH:mm') }),
				extra: `<div class="id-stage"><span>${t('Missing')}</span><b>${t('Trades', { n: missing })}</b></div>`
					+ (cost.costs.money ? `<div class="id-stage"><span>${t('CoinsSupplies')}</span><b>${InvestDepth.Short((cost.costs.money || 0) * missing)} / ${InvestDepth.Short((cost.costs.supplies || 0) * missing)}</b></div>` : '')
					+ `<div class="id-stage"><span>${t('PerDayMax', { n: perDay })}</span><b>${t('LeftToday', { n: cost.left ?? '–' })}</b></div>`
			};
		}
		let target = goal.type === 'next' ? current : Technologies.Eras[goal.era] || current + 2,
			need = InvestGoods.Research(target),
			kind = goal.type === 'next' ? t('NextEra') : t('GoalEra'),
			title = goal.type === 'next' ? t('Reach', { era: InvestDepth.EraLong(Technologies.EraNames[current + 1]) }) : InvestDepth.EraLong(Technologies.EraNames[target]);
		if (!need) return { title: title, kind: kind, rows: [], extra: `<p class="id-note">${t('NoResearch')}</p>`, eta: '–', covered: null, note: '' };
		let rows = Object.entries(eras).map(([era, ids]) => ({ era: era, cells: ids.filter(id => need[id] > 0).map(id => InvestGoods.Cell(id, need[id])) }))
			.filter(r => r.cells.length).map(r => Object.assign(r, { cells: eras[r.era].map(id => need[id] > 0 ? r.cells.find(c => c.id === id) : null) }));
		return { title: title, kind: kind, rows: rows, covered: InvestGoods.Covered(rows.flatMap(r => r.cells.filter(Boolean))), eta: InvestGoods.Eta(rows.flatMap(r => r.cells.filter(Boolean))), note: t('ResearchNote'), extra: '' };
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


	Html: () => {
		let s = InvestGoods.Load(), t = InvestDepth.t, eras = InvestDepth.EraGoods(),
			current = FH.CurrentEra && eras[FH.CurrentEra] ? FH.CurrentEra : Object.keys(eras).at(-1),
			pick = s.pick || 'era:' + current, ids = pick.startsWith('good:') ? [pick.slice(5)] : eras[pick.slice(4)] || [];
		let bar = InvestDepth.Bar(s.days, 'data-goods-days',
			`<span class="id-hint">${t('GoodsHint')}</span>`
			+ (s.goals.length < 3 ? `<span class="btn-group id-right"><button class="btn btn-slim" data-goods-add="1">${t('AddGoal')}</button></span>` : ''));
		let cards = s.goals.map((goal, i) => InvestGoods.Card(goal, i, eras)).join('');
		let netto = InvestDepth.Series(InvestGoods.Netto.map(r => ({ time: r.time, v: r.goods })), s.days),
			picked = InvestDepth.Series(InvestGoods.Rows(ids), s.days),
			all = Object.values(eras).flat(), perDay = InvestDepth.Rate(InvestDepth.Series(InvestGoods.Netto.map(r => ({ time: r.time, v: r.goods })), 7)),
			select = `<select class="id-pick" data-goods-pick="1">${Object.entries(eras).map(([era, list]) => `<optgroup label="${InvestDepth.esc(InvestDepth.EraLong(era))}">`
				+ `<option value="era:${era}"${pick === 'era:' + era ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.EraLong(era))} (${t('AllFive')})</option>`
				+ list.map(id => `<option value="good:${id}"${pick === 'good:' + id ? ' selected' : ''}>  ${InvestDepth.esc(InvestDepth.GoodName(id))}</option>`).join('') + `</optgroup>`).join('')}</select>`;
		return bar + `<div class="idw"><div class="id-grid id-n3">${cards}</div><div class="id-side">`
			+ InvestBP.Side(t('NetGoods'), netto, InvestDepth.Colors[5], t('NetGoodsDesc'))
			+ `<div class="id-mid">`
			+ `<span>${t('PerDayShort')}<b>${perDay === null ? '–' : InvestDepth.Short(perDay)}</b></span>`
			+ `<span>${t('Kinds')}<b>${all.filter(id => InvestGoods.Stock(id) > 0).length}</b></span>`
			+ `<span>${t('Era')}<b>${InvestDepth.EraShort(FH.CurrentEra) || '–'}</b></span>`
			+ `</div>`
			+ InvestBP.Side(select, picked, InvestDepth.Colors[4], t('PickDesc'))
			+ `</div></div>`;
	},


	Card: (goal, i, eras) => {
		let t = InvestDepth.t, color = InvestDepth.Colors[(i + 1) % InvestDepth.Colors.length];
		if (InvestGoods.Editing === i) return InvestGoods.Editor(goal, i, eras);
		let p = InvestGoods.Plan(goal),
			grid = p.rows.map(r => `<div class="id-gg"><span>${r.era ? InvestDepth.EraShort(r.era) : ''}</span>${r.cells.map(c => c
				? `<div class="id-gc${c.miss ? ' id-short' : ''}" title="${FH.HTML.Tooltip(`${InvestDepth.GoodName(c.id)}: ${InvestDepth.Num(c.have)} / ${InvestDepth.Num(c.need)}` + (c.miss ? '\n' + (c.days === Infinity ? t('NoFlow') : t('Eta', { n: c.days })) : ''))}"><i style="width:${Math.min(100, c.have / c.need * 100)}%"></i><b>${c.miss ? '−' + InvestDepth.Short(c.miss) : '✓'}</b></div>`
				: `<div class="id-gc id-none"></div>`).join('')}</div>`).join('');
		return `<div class="id-cell">`
			+ `<div class="id-lab"><span class="id-nm">${p.kind}</span><span class="id-era"><span class="id-set" data-goods-edit="${i}">✎</span></span></div>`
			+ `<div class="id-val id-title"><span class="id-tt">${InvestDepth.esc(p.title)}</span><span class="id-dl id-eta">${p.eta}</span></div>`
			+ `<div class="id-ul"><i style="width:${(p.covered ?? 0) * 100}%;background:${color}"></i></div>`
			+ `<div class="id-gl"><span>${p.covered === null ? '' : t('Covered', { n: Math.floor(p.covered * 100) })}</span><span>${p.note}</span></div>`
			+ `<div class="id-goods">${grid}${p.extra}</div></div>`;
	},


	/**
	 * Inline editor of a goal: kind, then era or great building and number of blueprints.
	 */
	Editor: (goal, i, eras) => {
		let t = InvestDepth.t, current = Technologies.Eras[FH.CurrentEra] || 0,
			later = Object.keys(eras).filter(e => Technologies.Eras[e] > current),
			gbs = [...new Set(Object.keys(InvestDepth.Snaps).concat(Object.keys(InvestDepth.Costs)))];
		return `<div class="id-cell id-edit" data-goods-form="${i}">`
			+ `<div class="id-lab"><span class="id-nm">${t('EditGoal')}</span></div>`
			+ `<label>${t('Kind')} <select name="type">${['next', 'era', 'bp'].map(k => `<option value="${k}"${goal.type === k ? ' selected' : ''}>${t({ next: 'NextEra', era: 'GoalEra', bp: 'GoalBP' }[k])}</option>`).join('')}</select></label>`
			+ `<label>${t('GoalEra')} <select name="era">${later.map(e => `<option value="${e}"${goal.era === e ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.EraLong(e))}</option>`).join('')}</select></label>`
			+ `<label>${t('GB')} <select name="gb">${gbs.map(gb => `<option value="${gb}"${goal.gb === gb ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.GbName(gb))}</option>`).join('')}</select></label>`
			+ `<label>BP <input type="number" name="target" min="1" value="${goal.target || ''}"></label>`
			+ `<div class="id-buttons"><button class="btn btn-slim" data-goods-save="${i}">✓</button><button class="btn btn-slim" data-goods-cancel="1">✕</button><button class="btn btn-slim" data-goods-remove="${i}">${t('Remove')}</button></div>`
			+ `</div>`;
	},


	Bind: ($tab) => {
		$tab.on('click', '[data-goods-days]', function () { InvestGoods.Set({ days: Number(this.dataset.goodsDays) }); })
			.on('change', '[data-goods-pick]', function () { InvestGoods.Set({ pick: this.value }); })
			.on('click', '[data-goods-edit]', function () { InvestGoods.Editing = Number(this.dataset.goodsEdit); InvestDepth.Refresh(); })
			.on('click', '[data-goods-add]', () => {
				let goals = InvestGoods.Load().goals.concat([{ type: 'era' }]);
				InvestGoods.Editing = goals.length - 1;
				InvestGoods.Set({ goals: goals });
			})
			.on('click', '[data-goods-cancel]', () => { InvestGoods.Editing = null; InvestDepth.Refresh(); })
			.on('click', '[data-goods-remove]', function () {
				let goals = InvestGoods.Load().goals;
				goals.splice(Number(this.dataset.goodsRemove), 1);
				InvestGoods.Editing = null;
				InvestGoods.Set({ goals: goals });
			})
			.on('click', '[data-goods-save]', function () {
				let i = Number(this.dataset.goodsSave), $form = $tab.find(`[data-goods-form="${i}"]`), goals = InvestGoods.Load().goals,
					val = name => $form.find(`[name="${name}"]`).val();
				goals[i] = { type: val('type'), era: val('era'), gb: val('gb'), target: Math.max(1, Number(val('target')) || 1) };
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
