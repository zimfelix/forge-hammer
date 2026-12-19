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
			if (r.method !== 'newReward' && r.method !== 'getGreatBuildingInventoryForGreatBuilding') continue;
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
	 * Sum of several rows of values over time (every one counts with its last value, from when it was first seen).
	 */
	Total: (lists, key) => {
		let times = [...new Set(lists.flatMap(l => l.map(r => r.time)))].sort((a, b) => a - b);
		return times.map(time => ({ time: time, v: lists.reduce((n, l) => n + (l.findLast(r => r.time <= time)?.[key] || 0), 0) }));
	},


	/**
	 * Draws a curve into a .idp element after the layout, in real pixels: straight lines between the real values (a jump
	 * stays a jump), dots on few points, smallest and largest value, start and end of the time. data-goal: dashed line.
	 */
	Plot: (el) => {
		let points = JSON.parse(el.dataset.points || '[]'), color = el.dataset.color, goal = el.dataset.goal ? Number(el.dataset.goal) : null,
			mini = !!el.dataset.mini, w = el.clientWidth, h = el.clientHeight;
		if (w < 20 || h < 16 || !points.length) { el.innerHTML = ''; return; }
		let L = mini ? 2 : 26, B = mini ? 2 : 11, T = mini ? 3 : 5, R = mini ? 4 : 6,
			ys = points.map(p => p.y), min = Math.min(...ys), max = Math.max(...ys);
		if (goal !== null && goal <= max * 1.6) max = Math.max(max, goal);
		let room = ((max - min) || Math.max(1, max * 0.1)) * InvestChart.Room, x0 = points[0].x, x1 = points.at(-1).x || x0 + 1;
		min -= room; max += room;
		let x = v => L + (x1 > x0 ? (v - x0) / (x1 - x0) : 1) * (w - L - R), y = v => T + (h - T - B) * (1 - (v - min) / (max - min)),
			ink = 'rgba(216,207,196,0.6)', id = 'idp' + Math.random().toString(36).slice(2), svg = '',
			d = points.map((p, i) => (i ? 'L' : 'M') + x(p.x).toFixed(1) + ',' + y(p.y).toFixed(1)).join(' ');
		if (!mini) {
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
		if (points.length <= 14) svg += points.slice(1, -1).map(p => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="2" fill="${color}"/>`).join('');
		svg += `<circle cx="${x(x1)}" cy="${y(points.at(-1).y)}" r="3.5" fill="${color}" stroke="#2a2522"/>`;
		el.innerHTML = `<svg width="${w}" height="${h}" fill="${ink}">${svg}</svg>`;
		el.title = points.length > 1 ? `${moment(x0).format('DD.MM. HH:mm')}: ${InvestDepth.Num(points[0].y)} → ${moment(x1).format('DD.MM. HH:mm')}: ${InvestDepth.Num(points.at(-1).y)}` : '';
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
			if ($('#invest-bp:visible, #invest-goods:visible').filter(':hover').length || $('#InvestmentBody .id-edit').length) return;
			InvestDepth.Refresh();
		}, 60000);
	}
};


let InvestBP = {

	Key: 'InvestBP',
	// layout 3 = three tall columns, 6 = 3 x 2; slots = chosen great buildings; goals = { gb: [steps] }
	Defaults: { days: 0, layout: 3, slots: [], goals: {} },
	Editing: null,

	Load: () => InvestDepth.Load(InvestBP.Key, InvestBP.Defaults),
	Set: (change) => { InvestDepth.Save(InvestBP.Key, InvestBP.Defaults, change); InvestDepth.Refresh(); },


	/**
	 * Great buildings in the order of the columns: the chosen ones, then the special ones (blue in the investments), then by
	 * stock.
	 */
	Order: (s) => {
		let snaps = InvestDepth.Snaps, special = Investment.GetSpecial(),
			known = Object.keys(snaps).sort((a, b) => (special.includes(b) - special.includes(a)) || (snaps[b].at(-1).c - snaps[a].at(-1).c)),
			slots = s.slots.filter(gb => snaps[gb]);
		return slots.concat(known.filter(gb => !slots.includes(gb)));
	},


	Html: () => {
		let s = InvestBP.Load(), t = InvestDepth.t, snaps = InvestDepth.Snaps, order = InvestBP.Order(s),
			count = s.layout === 6 ? 6 : 3, shown = order.slice(0, count);
		let bar = InvestDepth.Bar(s.days, 'data-bp-days',
			`<span class="id-hint">${t('PickHint')}</span>`
			+ `<span class="btn-group id-right">${[3, 6].map(n => `<button class="btn btn-slim${n === count ? ' btn-active' : ''}" data-bp-layout="${n}">${t('Layout' + n)}</button>`).join('')}</span>`);
		if (!shown.length) return bar + `<div class="idw"><p class="id-empty">${t('NoBlueprints')}</p></div>`;

		let cells = shown.map((gb, i) => InvestBP.Cell(gb, i, s, order)).join(''),
			all = Object.values(snaps),
			bronze = InvestDepth.Series(InvestDepth.Total(all, 'c').map(r => ({ time: r.time, v: r.v })), s.days),
			gold = InvestDepth.Series(InvestDepth.Total(all, 'g').map(r => ({ time: r.time, v: r.v })), s.days),
			gross = key => all.reduce((n, l) => n + InvestBP.Gross(l, key), 0),
			real = InvestDepth.Bookings.filter(o => typeof o.bp === 'number' && !o.est),
			each = real.length ? real.reduce((n, o) => n + o.bp, 0) / real.length : null;

		return bar + `<div class="idw"><div class="id-grid id-n${count}">${cells}</div><div class="id-side">`
			+ InvestBP.Side(t('NetBronze'), bronze, InvestDepth.Bronze, t('NetDesc'))
			+ `<div class="id-mid">`
			+ `<span title="${FH.HTML.Tooltip(t('GrossDesc'))}">${t('GrossBronze')}<b>≥ ${InvestDepth.Num(gross('c'))}</b></span>`
			+ `<span title="${FH.HTML.Tooltip(t('GrossDesc'))}">${t('GrossGold')}<b>≥ ${InvestDepth.Num(gross('g'))}</b></span>`
			+ `<span title="${FH.HTML.Tooltip(t('PerInvestDesc', { n: real.length }))}">${t('PerInvest')}<b>${each === null ? '–' : InvestDepth.Dec(each)}</b></span>`
			+ `</div>`
			+ InvestBP.Side(t('NetGold'), gold, InvestDepth.Gold, t('NetDesc'))
			+ `</div></div>`;
	},


	/**
	 * Blueprints received at least: the first stock seen and every rise after it.
	 */
	Gross: (list, key) => list.reduce((n, r, i) => n + (i ? Math.max(0, r[key] - list[i - 1][key]) : r[key]), 0),


	Side: (title, points, color, desc) => {
		let last = points.at(-1)?.y ?? 0, d = points.length ? last - points[0].y : 0;
		return `<div class="id-cell" title="${FH.HTML.Tooltip(desc)}"><div class="id-lab"><span class="id-nm">${title}</span></div>`
			+ `<div class="id-val" style="color:${color}">${InvestDepth.Num(last)}${InvestBP.Delta(d)}</div>`
			+ `<div class="id-ul"><i style="width:100%;background:${color}"></i></div>`
			+ `<div class="idp" data-points='${JSON.stringify(points)}' data-color="${color}"></div></div>`;
	},


	Delta: (d) => `<span class="id-dl ${d > 0 ? 'id-up' : d < 0 ? 'id-down' : 'id-muted'}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${InvestDepth.Num(Math.abs(d))}</span>`,


	/**
	 * One column: picker, stock, steps of the goal with the bar, level and blueprints received, then the same lower part
	 * with or without a goal (gauge or empty gauge, steps or "+ goal", line, growth and its curve).
	 */
	Cell: (gb, i, s, order) => {
		let t = InvestDepth.t, list = InvestDepth.Snaps[gb], now = list.at(-1), color = InvestDepth.Colors[i % InvestDepth.Colors.length],
			points = InvestDepth.Series(list.map(r => ({ time: r.time, v: r.c })), s.days),
			d = points.length ? now.c - points[0].y : 0, rate = InvestDepth.Rate(points),
			steps = (s.goals[gb] || []).filter(v => v > 0).sort((a, b) => a - b), top = steps.at(-1), next = steps.find(v => v > now.c),
			pct = v => top ? Math.min(100, Math.max(0, v / top * 100)) : 0, was = now.c - Math.max(0, d),
			entity = typeof GBLevels !== 'undefined' ? GBLevels.Entity(gb) : null, special = Investment.GetSpecial().includes(gb),
			edit = InvestBP.Editing === gb;

		let picker = `<select class="id-pick" data-bp-slot="${i}" title="${FH.HTML.Tooltip(t('PickHint'))}">${order.map(id =>
			`<option value="${id}"${id === gb ? ' selected' : ''}>${InvestDepth.esc(InvestDepth.GbName(id))}</option>`).join('')}</select>`;
		let ul = `<div class="id-ul"><i style="width:${top ? pct(now.c) : 100}%;background:${color}"></i>${steps.slice(0, -1).map(v => `<b style="left:${pct(v)}%"></b>`).join('')}</div>`;
		let meta = `<div class="id-gl"><span>${entity ? t('Level', { n: entity.level }) : t('NotBuilt')}${now.g ? ` · <span class="id-gold">${t('GoldN', { n: now.g })}</span>` : ''}</span>`
			+ `<span title="${FH.HTML.Tooltip(t('GrossDesc') + '\n' + t('Seen', { date: moment(now.time).format('DD.MM. HH:mm') }))}">${t('Gross', { n: InvestBP.Gross(list, 'c') })}</span></div>`;

		let gauge = `<div class="id-gauge${top ? '' : ' id-off'}" style="color:${color}">`
			+ (top ? `<div class="id-f" style="height:${pct(was)}%;background:${color}"></div><div class="id-g" style="bottom:${pct(was)}%;height:${pct(now.c) - pct(was)}%;background:${color}"></div>`
				+ `<div class="id-now" style="bottom:${pct(now.c)}%"></div>`
				+ steps.map(v => `<div class="id-tk${v <= now.c ? ' id-done' : ''}" style="bottom:${pct(v)}%"><span>${v}</span></div>`).join('') : '')
			+ `</div>`;
		let stages = edit
			? `<div class="id-edit"><input type="text" value="${steps.join(', ')}" placeholder="${t('GoalPlaceholder')}" data-bp-goal-input="${gb}"><button class="btn btn-slim" data-bp-goal-save="${gb}">✓</button></div>`
			: steps.length
				? steps.map(v => {
					if (v <= now.c) return `<div class="id-stage id-done"><span>${v}</span><b>✓</b></div>`;
					let days = rate > 0 ? Math.ceil((v - now.c) / rate) : null;
					return `<div class="id-stage${v === next ? ' id-next' : ''}"><span>${v} · ${t('Left', { n: v - now.c })}</span><b>${days === null ? t('NoFlow') : t('Eta', { n: days })}</b></div>`;
				}).join('')
				: `<div class="id-stage id-nogoal"><span>${t('NoGoal')}</span></div>`;

		return `<div class="id-cell">`
			+ `<div class="id-lab"><span class="id-st${special ? ' id-on' : ''}" title="${FH.HTML.Tooltip(t('SpecialDesc'))}">★</span><span class="id-nm">${picker}</span><span class="id-era">${InvestDepth.EraShort(InvestDepth.EraOf(gb))}</span></div>`
			+ `<div class="id-val">${now.c}${top ? `<small>/ ${next || top}</small>` : ''}${InvestBP.Delta(d)}</div>`
			+ ul + meta
			+ `<div class="id-body">${gauge}<div class="id-info">${stages}`
			+ `<div class="id-grow"><span>${t('Growth')}</span><span>${rate === null ? '–' : t('PerDay', { n: InvestDepth.Dec(rate) })} <span class="id-set" data-bp-goal="${gb}" title="${FH.HTML.Tooltip(t('GoalDesc'))}">${steps.length ? '✎' : t('AddGoal')}</span></span></div>`
			+ `<div class="idp" data-mini="1" data-points='${JSON.stringify(points)}' data-color="${color}"></div>`
			+ `</div></div></div>`;
	},


	Bind: ($tab) => {
		$tab.on('click', '[data-bp-days]', function () { InvestBP.Set({ days: Number(this.dataset.bpDays) }); })
			.on('click', '[data-bp-layout]', function () { InvestBP.Set({ layout: Number(this.dataset.bpLayout) }); })
			.on('change', '[data-bp-slot]', function () {
				// the chosen one swaps places with the column it was in
				let s = InvestBP.Load(), order = InvestBP.Order(s), i = Number(this.dataset.bpSlot), j = order.indexOf(this.value);
				[order[i], order[j]] = [order[j], order[i]];
				InvestBP.Set({ slots: order.slice(0, Math.max(i, j) + 1) });
			})
			.on('click', '[data-bp-goal]', function () {
				InvestBP.Editing = this.dataset.bpGoal;
				InvestDepth.Refresh().then(() => $tab.find('[data-bp-goal-input]').trigger('focus'));
			})
			.on('click', '[data-bp-goal-save]', () => InvestBP.SaveGoal($tab))
			.on('keydown', '[data-bp-goal-input]', (e) => {
				if (e.key === 'Enter') InvestBP.SaveGoal($tab);
				if (e.key === 'Escape') { InvestBP.Editing = null; InvestDepth.Refresh(); }
				e.stopPropagation();
			});
	},


	SaveGoal: ($tab) => {
		let $input = $tab.find('[data-bp-goal-input]'), gb = $input.data('bpGoalInput'), goals = InvestBP.Load().goals,
			steps = [...new Set(String($input.val()).split(/[^0-9]+/).map(Number).filter(n => n > 0))].sort((a, b) => a - b);
		if (steps.length) goals[gb] = steps;
		else delete goals[gb];
		InvestBP.Editing = null;
		InvestBP.Set({ goals: goals });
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
