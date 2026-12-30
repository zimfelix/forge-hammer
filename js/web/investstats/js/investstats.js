/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: tab "statistics" of the investments box: period and the data behind the charts (investchart
 * module). Source are the bookings of the profit tracker (latest ones) and of the tracking database (all of them).
 * Nothing is requested.
 */

let InvestStats = {

	Key: 'InvestStats',
	Day: 86400000,
	Periods: [1, 7, 30, 0], // days, 0 = everything; 1 = last 24 h in hour steps (wish of the user, 19.12.2026)
	// the recorded states are split at the same limit (Tracking.SyncWealth), so it must not change.
	// The filter by stake size is gone since 19.12.2026 (wish of the user): size is always -1 = all
	Sizes: [{ max: 10, name: '1–10' }, { max: Infinity, name: '> 10' }],
	RenderId: 0,


	/**
	 * { days, size, chart }: size = index in Sizes, -1 = all
	 */
	Load: () => {
		let s = JSON.parse(FH.Storage.getItem(InvestStats.Key) || '{}');
		// choice of an older design: start once with the new overview
		// the own choice of the net bank (gear) stays (21.12.2026: the new design had put it back to 100 %)
		// (design 11: back to FP once, design 10 had set 100 % without asking)
		if (s.chart?.design !== InvestChart.Defaults.design) s = { days: s.days, chart: { ...(s.chart?.arcOn !== undefined ? { arcOn: s.chart.arcOn, arc: s.chart.arcOn } : {}), ...(s.chart?.design >= 11 && s.chart?.net ? { net: s.chart.net } : {}), ...(s.chart?.design >= 11 && s.chart?.netDays !== undefined ? { netDays: s.chart.netDays } : {}) } };
		// saved before the gear had the standard of the Arc lines: they start switched off (wish of the user, 30.12.2026)
		if (s.chart && s.chart.arcOn === undefined) delete s.chart.arc;
		// Day / Week are gone since 20.12.2026 (wish of the user): always the total
		return { days: s.days ?? 0, size: -1, chart: Object.assign({}, InvestChart.Defaults, s.chart, { mode: 'sum' }) };
	},


	/**
	 * Back to the standard (period all, Arc lines as chosen in the gear) when the player leaves the town hall or the tab, or the box is opened
	 * again (wish of the user, 20.12.2026). The chosen metrics stay.
	 */
	Reset: (draw = true) => {
		InvestChart.CloseRatio();
		// My GBs starts with the buildings, like the stats with their standard (wish of the user, 21.12.2026)
		if (typeof GBLevels !== 'undefined') GBLevels.ResetView();
		let s = InvestStats.Load(), moved = InvestChart.FlowView !== 'now';
		// the outcome starts with the bands of now
		InvestChart.FlowView = 'now';
		if (!moved && !s.days && s.chart.arc === s.chart.arcOn) return;
		s.days = 0;
		s.chart.arc = s.chart.arcOn;
		FH.Storage.setItem(InvestStats.Key, JSON.stringify(s));
		if (draw) InvestStats.Refresh();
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
		// a safe one is booked when the list without it arrives, its event has the time it was really finished
		let event = o => o.n && ProfitTracker.EventKey ? d.places?.[ProfitTracker.EventKey(o.p, o.n, o.l + 1)]?.t : null;
		return Object.values(all).map(o => ({
			fp: o.fp, rw: o.rw, bp: o.bp,
			// reward without the boost and the boost it was booked with (InvestChart.ThenData)
			b: o.b ?? null, a: o.a ?? null,
			// gold blueprints (bp counts them then)
			g: !!o.g,
			// without the day of the level-up: last time it was seen running
			date: event(o) || o.d || o.t || o.date || null,
			// the date is the one of its event (InvestChart.Rebuild)
			event: !!event(o),
			// last time it was in a list of the game (InvestChart.Rebuild)
			seen: o.t || null,
			// reconstructed from before the tracker; c = several investments in one booking
			est: !!o.est, c: o.c || 1,
			// safe place when last seen running
			safe: !!o.safe
		}));
	},


	Sum: (list) => {
		// plus / minus: profit and loss of the single ones, together the profit
		let s = { n: 0, fp: 0, rw: 0, plus: 0, minus: 0 };
		for (let o of list) {
			s.n += o.c || 1;
			s.fp += o.fp;
			s.rw += o.rw;
			s[o.rw >= o.fp ? 'plus' : 'minus'] += o.rw - o.fp;
		}
		s.profit = s.rw - s.fp;
		s.percent = s.fp ? s.profit / s.fp * 100 : 0;
		return s;
	},


	/**
	 * Investments of one stake size (index in Sizes, -1 = all). Several in one booking: their average counts.
	 */
	OfSize: (list, size) => size < 0 ? list : list.filter(o => InvestStats.Sizes.findIndex(x => o.fp / (o.c || 1) <= x.max) === size),


	Num: (n) => n === 0 ? '0' : FH.HTML.Format(Math.round(n)),
	Signed: (n) => (Math.round(n) > 0 ? '+' : '') + InvestStats.Num(Math.round(n)),


	Refresh: async () => {
		if (!$('#invest-stats').length) return;
		// only drawn when seen (rule "collect always, show only what is seen", 20.12.2026: it was drawn with every list of a
		// player): a folded box or another tab only remembers it, opening the tab or unfolding draws it once
		let $box = $('#Investment');
		if ($box.hasClass('closed') || !$box.find('.investment-tabs > ul.horizontal > li.tab-stats').hasClass('active')) {
			InvestStats.Dirty = true;
			return;
		}
		InvestStats.Dirty = false;
		let id = ++InvestStats.RenderId, d, all;
		// a failed load must not leave the tab empty for good (21.12.2026: "Stats sometimes does not open"): draw again next time
		try {
			d = ProfitTracker.Load() || ProfitTracker.Empty();
			all = await InvestStats.Bookings(d);
			if (typeof FPSpent !== 'undefined') await FPSpent.Update(d, all);
			await InvestChart.Load(d, all);
		}
		catch (e) {
			console.warn('[InvestStats]', e);
			InvestStats.Dirty = true;
			setTimeout(InvestStats.Refresh, 3000);
			return;
		}
		// a newer call has started meanwhile
		if (id !== InvestStats.RenderId) return;

		// right after the start the database is not open yet
		if (typeof Tracking !== 'undefined' && !Tracking.db) setTimeout(InvestStats.Refresh, 3000);

		// an error while drawing left the tab empty until the next click (21.12.2026, "Stats empty at the first look"): try again
		try {
			let s = InvestStats.Load();
			InvestChart.Destroy();
			$('#invest-stats').html(InvestStats.Html(d, all, s));
			InvestChart.Draw(all, d, s, id);
		}
		catch (e) {
			console.warn('[InvestStats]', e);
			InvestStats.Dirty = true;
			setTimeout(InvestStats.Refresh, 3000);
		}
	},


	Html: (d, all, s) => {
		let t = (key, values) => FH.helper.str.Replacer(FH.t('Boxes.InvestStats.' + key), values || {}),
			buttons = (attr, values, active, label, title) => `<span class="btn-group" title="${FH.HTML.Tooltip(title)}">${values.map(v =>
				`<button class="btn btn-slim${v === active ? ' btn-active' : ''}" data-${attr}="${v}">${label(v)}</button>`).join('')}</span>`;

		// everything in one row: the box is often only 800 x 280
		return `<div class="is-bar dark-bg">`
			+ buttons('days', InvestStats.Periods, s.days, v => v ? t('Days', { n: v }) : t('All'), t('Since', { date: moment(d.since).format('DD.MM.YYYY') }))
			+ InvestChart.Controls(all, d, s)
			+ `</div>` + InvestChart.Html(all, d, s);
	},


	/**
	 * Called once when the investments box is built.
	 */
	Dirty: false,
	// draws what was left out while it was not seen (Refresh), the now point included
	WatchShow: () => {
		let box = document.getElementById('Investment');
		if (!box) return;
		let check = () => { if (InvestStats.Dirty || !$('#invest-stats').children().length) InvestStats.Refresh(); };
		// the tab can also become active without a click (the remembered tab when the box is built, 21.12.2026); the tabs
		// are built again with the body, so every new one is watched
		let tab = box.querySelector('.investment-tabs > ul.horizontal > li.tab-stats');
		if (tab && !tab.dataset.statsLazy) {
			tab.dataset.statsLazy = '1';
			new MutationObserver(() => tab.classList.contains('active') && setTimeout(check, 0)).observe(tab, { attributes: true, attributeFilter: ['class'] });
		}
		if (box.dataset.statsLazy) return;
		box.dataset.statsLazy = '1';
		new MutationObserver(check).observe(box, { attributes: true, attributeFilter: ['class'] });
		$(box).on('click.statslazy', '.investment-tabs > ul.horizontal > li.tab-stats', () => setTimeout(check, 0));
	},


	Init: () => {
		FH.HTML.AddCssFile('investstats');
		InvestStats.WatchShow();
		$('#invest-stats')
			.on('click', '[data-days]', function () { InvestStats.Set({ days: Number(this.dataset.days) }); })
			// "spent": bars per part on hover (fpspent)
			.on('mouseenter', '[data-chart-metric="spent"]', function () {
				if (typeof FPSpent === 'undefined') return;
				let $stats = $('#invest-stats'), at = this.getBoundingClientRect(), box = $stats[0].getBoundingClientRect(),
					$tip = $(FPSpent.TipHtml()).appendTo($stats);
				$tip.css({ top: at.bottom - box.top + 4, left: Math.max(4, Math.min(at.left - box.left, box.width - $tip.outerWidth() - 4)) });
			})
			.on('mouseleave', '[data-chart-metric="spent"]', () => $('#invest-stats .is-spent-tip').remove());
		InvestChart.Bind($('#invest-stats'));
		// the box was closed: start with the standard
		InvestStats.Reset(false);
		InvestStats.Refresh();
	}
};


{
	let leave = Investment.LeaveList;
	Investment.LeaveList = (...args) => {
		InvestStats.Reset();
		return leave?.(...args);
	};
}

// switching to another window closes the views of the buttons (Points, Battles …)
window.addEventListener('blur', () => InvestChart.CloseRatio());
