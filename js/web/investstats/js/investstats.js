/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: tab "statistics" of the investments box, answers which stakes pay off. Source are the bookings of the
 * profit tracker (latest ones) and of the tracking database (all of them). Only finished investments count,
 * running ones are shown in a line of their own. Nothing is requested. The charts are in the investchart module.
 */

let InvestStats = {

	Key: 'InvestStats',
	Day: 86400000,
	Periods: [7, 30, 0], // days, 0 = everything
	Groups: ['size', 'gb', 'player'],
	// stakes of 1 FP pay off in a completely different way, so they must not be mixed with the others
	Sizes: [{ max: 1, name: '1 FP' }, { max: 20, name: '2–20 FP' }, { max: Infinity, name: '> 20 FP' }],
	RenderId: 0,


	/**
	 * { days, size, view, group, sort, dir, chart }: size = index in Sizes, -1 = all; dir 1 = ascending, -1 = descending
	 */
	Load: () => {
		let s = Object.assign({ days: 0, size: 2, view: 'table', group: 'size', sort: 'profit', dir: -1 }, JSON.parse(FH.Storage.getItem(InvestStats.Key) || '{}'));
		// choice of the old chart design: start once with the new overview
		if (s.chart?.design !== InvestChart.Defaults.design) s.chart = { arc: s.chart?.arc ?? true };
		s.chart = Object.assign({}, InvestChart.Defaults, s.chart);
		return s;
	},


	Set: (change) => {
		FH.Storage.setItem(InvestStats.Key, JSON.stringify(Object.assign(InvestStats.Load(), change)));
		InvestStats.Refresh();
	},


	/**
	 * All bookings, newest state first: the tracker knows the latest ones, the database also the older ones.
	 * Bookings that were taken back are running or waiting again.
	 */
	Bookings: async (d) => {
		let all = {};
		if (typeof Tracking !== 'undefined' && Tracking.db) {
			try { for (let o of await Tracking.db.bookings.toArray()) all[o.key] = o; }
			catch (e) { console.warn('[InvestStats]', e); }
		}
		for (let o of d.done) if (o.k) all[o.k] = o;
		for (let k of Object.keys(d.open).concat((d.wait || []).map(o => o.k))) delete all[k];
		// without the day of the level-up: last time it was seen running
		return Object.values(all).map(o => ({
			p: o.p, e: o.e, n: o.n, l: o.l, fp: o.fp, rw: o.rw,
			date: o.d || o.t || o.date || null,
			exact: !!o.d
		}));
	},


	Sum: (list) => {
		let s = { n: list.length, fp: 0, rw: 0, loss: 0 };
		for (let o of list) {
			s.fp += o.fp;
			s.rw += o.rw;
			if (o.rw < o.fp) s.loss++;
		}
		s.profit = s.rw - s.fp;
		s.percent = s.fp ? s.profit / s.fp * 100 : 0;
		return s;
	},


	PlayerName: (id) => FH.Players.Dict?.[id]?.PlayerName || (typeof FriendsCompass !== 'undefined' && FriendsCompass.Load().players[id]?.name) || '#' + id,
	GBName: (o) => FH.Main.CityEntities?.[o.e]?.name || o.n || o.e,


	SizeOf: (fp) => InvestStats.Sizes.findIndex(s => fp <= s.max),


	/**
	 * Bookings of the chosen period and, unless allSizes, of the chosen stake size.
	 */
	Filter: (list, s, allSizes) => {
		let from = s.days ? Date.now() - s.days * InvestStats.Day : 0;
		return list.filter(o => (o.date || 0) >= from && (allSizes || s.size < 0 || InvestStats.SizeOf(o.fp) === s.size));
	},


	GroupOf: (o, group) => {
		let size = InvestStats.SizeOf(o.fp);
		if (group === 'size') return { key: size, name: InvestStats.Sizes[size].name, size: size };
		return group === 'gb' ? { key: o.e, name: InvestStats.GBName(o) } : { key: o.p, name: InvestStats.PlayerName(o.p) };
	},


	/**
	 * Rows of the table. order = natural order for the sizes, name otherwise.
	 */
	Rows: (list, group) => {
		let groups = {};
		for (let o of list) {
			let g = InvestStats.GroupOf(o, group);
			groups[g.key] = groups[g.key] || Object.assign(g, { list: [] });
			groups[g.key].list.push(o);
		}
		return Object.values(groups).map(g => Object.assign({ name: g.name, size: g.size, order: group === 'size' ? g.size : g.name }, InvestStats.Sum(g.list)));
	},


	Sort: (rows, key, dir) => rows.sort((a, b) => dir * (typeof a[key] === 'string' ? a[key].localeCompare(b[key]) : a[key] - b[key]) || b.profit - a.profit),


	Num: (n) => n === 0 ? '0' : FH.HTML.Format(Math.round(n)),
	Signed: (n) => (Math.round(n) > 0 ? '+' : '') + InvestStats.Num(Math.round(n)),
	Color: (n) => n < 0 ? 'error' : n > 0 ? 'success' : '',


	Refresh: async () => {
		if (!$('#invest-stats').length) return;
		let id = ++InvestStats.RenderId,
			d = ProfitTracker.Load() || ProfitTracker.Empty(),
			all = await InvestStats.Bookings(d);
		// a newer call has started meanwhile
		if (id !== InvestStats.RenderId) return;

		// right after the start the database is not open yet
		if (typeof Tracking !== 'undefined' && !Tracking.db) setTimeout(InvestStats.Refresh, 3000);

		let s = InvestStats.Load();
		InvestChart.Destroy();
		$('#invest-stats').html(InvestStats.Html(d, all, s));
		if (s.view === 'chart') InvestChart.Draw(all, d, s, id);
	},


	Html: (d, all, s) => {
		let list = InvestStats.Filter(all, s),
			t = key => FH.t('Boxes.InvestStats.' + key),
			tip = key => FH.HTML.Tooltip(t(key)),
			esc = FH.HTML.escapeHtml,
			num = InvestStats.Num, signed = InvestStats.Signed, color = InvestStats.Color,
			fill = (key, values) => FH.helper.str.Replacer(t(key), values),
			sum = InvestStats.Sum(list),
			open = Object.values(d.open),
			sure = InvestStats.Sum(open.filter(o => o.sure)),
			wait = d.wait || [],
			h = [];

		let buttons = (attr, values, active, label, title) => `<span class="btn-group"${title ? ` title="${FH.HTML.Tooltip(title)}"` : ''}>${values.map(v =>
			`<button class="btn btn-slim${v === active ? ' btn-active' : ''}" data-${attr}="${v}">${label(v)}</button>`).join('')}</span>`;

		// everything in one row: the box is often only 800 x 280
		h.push(`<div class="is-bar dark-bg">`);
		h.push(buttons('days', InvestStats.Periods, s.days, v => v ? fill('Days', { n: v }) : t('All'), fill('Since', { date: moment(d.since).format('DD.MM.YYYY') })));
		h.push(buttons('size', [-1].concat(InvestStats.Sizes.map((x, i) => i)), s.size, v => v < 0 ? t('AllSizes') : InvestStats.Sizes[v].name.replace(' FP', ''), t('SizeDesc')));
		h.push(buttons('view', ['table', 'chart'], s.view, v => t('View.' + v)));
		h.push(s.view === 'chart' ? InvestChart.Controls(s.chart) : buttons('group', InvestStats.Groups, s.group, v => t('Group.' + v)));
		h.push(`</div>`);

		if (s.view === 'chart') {
			h.push(InvestChart.Html(s.chart, sum, open));
			return h.join('');
		}

		let openTitle = fill('Open', { n: num(open.length), fp: num(InvestStats.Sum(open).fp), sureN: num(sure.n), sureFp: num(sure.fp), profit: signed(sure.profit) })
			+ (wait.length ? ' · ' + fill('Wait', { n: num(wait.length), fp: num(InvestStats.Sum(wait).fp) }) : '') + '. ' + t('OpenDesc');
		h.push(`<div class="is-head">
			<span>${t('Stake')} <strong>${num(sum.fp)}</strong></span>
			<span title="${tip('RewardDesc')}">${t('Reward')} <strong>${num(sum.rw)}</strong></span>
			<span>${t('Profit')} <strong class="${color(sum.profit)}">${signed(sum.profit)}</strong></span>
			<span title="${tip('ReturnDesc')}">${t('Return')} <strong class="${color(sum.profit)}">${sum.fp ? signed(sum.percent) + '%' : '–'}</strong></span>
			<span class="is-open" title="${FH.HTML.Tooltip(openTitle)}">${t('Running')} <strong>${num(InvestStats.Sum(open).fp)}</strong> ⧗ <strong>${signed(sure.profit)}</strong></span>
		</div>`);

		// the table by size compares all sizes, the chosen one is marked
		let rows = InvestStats.Rows(s.group === 'size' ? InvestStats.Filter(all, s, true) : list, s.group);
		if (!rows.length) {
			h.push(`<p class="text-center">${t('Empty')}</p>`);
			return h.join('');
		}

		let cols = [['order', t('Group.' + s.group)], ['n', t('Count')], ['fp', t('Stake')], ['rw', t('Reward')], ['profit', t('Profit')], ['percent', t('Return')], ['loss', t('Losses')]];
		h.push(`<table class="foe-table slim is-table"><thead><tr>`);
		for (let [key, label] of cols) {
			h.push(`<th class="clickable${key === 'order' ? '' : ' text-right'}" data-sort="${key}">${label}${s.sort === key ? (s.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`);
		}
		h.push(`</tr></thead><tbody>`);
		for (let r of InvestStats.Sort(rows, s.sort, s.dir)) {
			h.push(`<tr${s.group === 'size' && r.size === s.size ? ' class="mark-row"' : ''}><td>${esc(r.name)}</td>
				<td class="text-right">${num(r.n)}</td>
				<td class="text-right">${num(r.fp)}</td>
				<td class="text-right">${num(r.rw)}</td>
				<td class="text-right"><b class="${color(r.profit)}">${signed(r.profit)}</b></td>
				<td class="text-right">${signed(r.percent)}%</td>
				<td class="text-right">${r.loss || ''}</td></tr>`);
		}
		h.push(`</tbody></table>`);

		let losses = list.filter(o => o.rw < o.fp).sort((a, b) => (a.rw - a.fp) - (b.rw - b.fp));
		h.push(`<div class="is-title">${t('Losses')}: ${losses.length} <strong class="error">${losses.length ? signed(InvestStats.Sum(losses).profit) : ''}</strong></div>`);
		if (losses.length) {
			h.push(`<table class="foe-table slim is-table"><thead><tr><th>${t('Date')}</th><th>${t('Group.player')}</th><th>${t('Group.gb')}</th>
				<th class="text-right">${t('Stake')}</th><th class="text-right">${t('Reward')}</th><th class="text-right">${t('Loss')}</th></tr></thead><tbody>`);
			for (let o of losses) {
				h.push(`<tr><td${o.exact ? '' : ` title="${tip('DateDesc')}"`}>${o.date ? (o.exact ? '' : '≈ ') + moment(o.date).format('DD.MM.YY') : '–'}</td>
					<td>${esc(InvestStats.PlayerName(o.p))}</td>
					<td>${esc(InvestStats.GBName(o))} <small>${o.l} → ${o.l + 1}</small></td>
					<td class="text-right">${num(o.fp)}</td>
					<td class="text-right">${num(o.rw)}</td>
					<td class="text-right"><b class="error">${signed(o.rw - o.fp)}</b></td></tr>`);
			}
			h.push(`</tbody></table>`);
		}
		return h.join('');
	},


	/**
	 * Called once when the investments box is built.
	 */
	Init: () => {
		FH.HTML.AddCssFile('investstats');
		$('#invest-stats')
			.on('click', '[data-days]', function () { InvestStats.Set({ days: Number(this.dataset.days) }); })
			.on('click', '[data-size]', function () { InvestStats.Set({ size: Number(this.dataset.size) }); })
			.on('click', '[data-view]', function () { InvestStats.Set({ view: this.dataset.view }); })
			.on('click', '[data-group]', function () { InvestStats.Set({ group: this.dataset.group }); })
			.on('click', '[data-sort]', function () {
				let key = this.dataset.sort, s = InvestStats.Load();
				InvestStats.Set({ sort: key, dir: s.sort === key ? -s.dir : key === 'order' ? 1 : -1 });
			});
		InvestChart.Bind($('#invest-stats'));
		InvestStats.Refresh();
	}
};
