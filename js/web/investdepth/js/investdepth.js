/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: tab "Depth" of the investments box (19.12.2026, wish of the user): every blueprint and every good over
 * time, the deep statistics next to the overview of the tab "statistics" (investstats). First version: one main category
 * at a time as a big curve, the data come from the investchart module (InvestChart.Own). Nothing is requested.
 */

let InvestDepth = {

	Key: 'InvestDepth',
	// main categories, keys of InvestChart.OwnViews
	Views: ['bp', 'goods'],
	RenderId: 0,
	Chart: null,
	Points: [],
	Active: null,
	Timer: null,
	Observer: null,


	/**
	 * { days, view }
	 */
	Load: () => {
		let s = JSON.parse(FH.Storage.getItem(InvestDepth.Key) || '{}') || {};
		return { days: s.days ?? 0, view: InvestDepth.Views.includes(s.view) ? s.view : InvestDepth.Views[0] };
	},


	Set: (change) => {
		FH.Storage.setItem(InvestDepth.Key, JSON.stringify(Object.assign(InvestDepth.Load(), change)));
		InvestDepth.Refresh();
	},


	/**
	 * Period back to all, when the player leaves the town hall or the tab, like the tab "statistics". The category stays.
	 */
	Reset: () => {
		let s = InvestDepth.Load();
		if (!s.days) return;
		FH.Storage.setItem(InvestDepth.Key, JSON.stringify(Object.assign(s, { days: 0 })));
		InvestDepth.Refresh();
	},


	Refresh: async () => {
		if (!$('#invest-depth').length) return;
		let id = ++InvestDepth.RenderId,
			d = ProfitTracker.Load() || ProfitTracker.Empty(),
			all = await InvestStats.Bookings(d);
		await InvestChart.LoadOwn(all);
		// a newer call has started meanwhile
		if (id !== InvestDepth.RenderId) return;

		// right after the start the database is not open yet
		if (typeof Tracking !== 'undefined' && !Tracking.db) setTimeout(InvestDepth.Refresh, 3000);

		let s = InvestDepth.Load();
		InvestDepth.Destroy();
		$('#invest-depth').html(InvestDepth.Html(s, d));
		InvestDepth.Draw(s);
	},


	Html: (s, d) => {
		let t = key => FH.t('Boxes.InvestChart.' + key),
			period = (key, values) => FH.helper.str.Replacer(FH.t('Boxes.InvestStats.' + key), values || {}),
			views = InvestDepth.Views.map(key => {
				let last = InvestChart.Own.findLast(r => typeof r[key] === 'number');
				return `<button class="btn btn-slim id-view${key === s.view ? ' btn-active' : ''}" data-depth-view="${key}" title="${FH.HTML.Tooltip(t('Desc.' + key))}" style="--line:${InvestChart.OwnColor(key)}">${t('Metric.' + key)} <b>${last ? InvestChart.OwnText(last[key]) : '–'}</b></button>`;
			}).join('');

		// the same row as in the tab "statistics": period, then the main categories
		return `<div class="is-bar dark-bg">`
			+ `<span class="btn-group" title="${FH.HTML.Tooltip(period('Since', { date: moment(d.since).format('DD.MM.YYYY') }))}">${InvestStats.Periods.map(v =>
				`<button class="btn btn-slim${v === s.days ? ' btn-active' : ''}" data-depth-days="${v}">${v ? period('Days', { n: v }) : period('All')}</button>`).join('')}</span>`
			+ `<span class="id-views">${views}</span>`
			+ `</div><div class="id-main"><span class="id-head"></span><div class="id-chart"><canvas></canvas></div></div>`;
	},


	Destroy: () => {
		InvestDepth.Chart?.destroy();
		InvestDepth.Chart = null;
		InvestDepth.Active = null;
	},


	Draw: async (s) => {
		try { await FH.helper.loadChartJS(); }
		catch (e) { console.warn('[InvestDepth]', e); return; }
		InvestDepth.Points = InvestChart.OwnPoints(s.view, s.days);
		if (!InvestDepth.Points.length) {
			$('#invest-depth .id-chart').html(`<p class="id-empty">${FH.t('Boxes.InvestDepth.Empty')}</p>`);
			return;
		}
		InvestDepth.Fit();
		let canvas = $('#invest-depth .id-chart canvas')[0];
		if (!canvas) return;
		InvestDepth.Chart = new Chart(canvas, InvestChart.OwnConfig(InvestDepth.Points, s.view, () => InvestDepth.Active));
		InvestDepth.Head();
	},


	/**
	 * The curve takes the height that is left in the box, so nothing has to be scrolled.
	 */
	Fit: () => {
		let body = $('#InvestmentBody')[0], $chart = $('#invest-depth .id-chart');
		if (!body || !$chart.is(':visible')) return;
		$chart.css('height', Math.max(120, body.getBoundingClientRect().bottom - $chart[0].getBoundingClientRect().top - 6));
	},


	/**
	 * Name, value and change in the period, with the mouse over the curve the value and time of that point.
	 */
	Head: () => {
		let points = InvestDepth.Points, view = InvestDepth.Load().view, active = InvestDepth.Active,
			p = points[active ?? points.length - 1], growth = p.y - points[0].y, t = key => FH.t('Boxes.InvestChart.' + key);
		$('#invest-depth .id-head').attr('title', t('Desc.' + view))
			.html(`<i style="background:${InvestChart.OwnColor(view)}"></i>${FH.HTML.escapeHtml(t('Metric.' + view))} <b>${InvestStats.Num(p.y)}</b>`
				+ (active === null ? ` (${growth >= 0 ? '+' : ''}${InvestChart.OwnText(growth)})` : ` · ${moment(p.x).format('DD.MM. HH:mm')}`));
	},


	/**
	 * Called once when the investments box is built.
	 */
	Init: () => {
		FH.HTML.AddCssFile('investdepth');
		$('#invest-depth')
			.on('click', '[data-depth-days]', function () { InvestDepth.Set({ days: Number(this.dataset.depthDays) }); })
			.on('click', '[data-depth-view]', function () { InvestDepth.Set({ view: this.dataset.depthView }); })
			.on('mousemove', '.id-chart', (e) => {
				let chart = InvestDepth.Chart;
				if (!chart) return;
				let x = chart.scales.x.getValueForPixel(e.clientX - chart.canvas.getBoundingClientRect().left);
				InvestDepth.Active = InvestDepth.Points.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(InvestDepth.Points[best].x - x) ? i : best, 0);
				chart.update('none');
				InvestDepth.Head();
			})
			.on('mouseleave', '.id-chart', () => {
				if (!InvestDepth.Chart) return;
				InvestDepth.Active = null;
				InvestDepth.Chart.update('none');
				InvestDepth.Head();
			});

		// drawn when the tab is shown: hidden it has no size
		$('#InvestmentBody').on('click', '.investment-tabs > ul.horizontal > li.tab-depth > a', () => setTimeout(InvestDepth.Refresh, 0));
		InvestDepth.Observer?.disconnect();
		InvestDepth.Observer = new ResizeObserver(() => {
			InvestDepth.Fit();
			InvestDepth.Chart?.resize();
		});
		InvestDepth.Observer.observe($('#InvestmentBody')[0]);
		// new rows while the tab is open
		clearInterval(InvestDepth.Timer);
		InvestDepth.Timer = setInterval(() => {
			if ($('#invest-depth').is(':visible') && !$('#invest-depth:hover').length) InvestDepth.Refresh();
		}, 60000);
		InvestDepth.Refresh();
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
	if ($('#InvestmentBody .investment-tabs > ul.horizontal > li.active > a').attr('href') === '#invest-depth') InvestDepth.Reset();
});
