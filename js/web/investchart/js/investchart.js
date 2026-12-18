/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: charts of the statistics tab (investstats). Two sources:
 *  - bookings: finished investments with their time, so the curves are exact from the first day on
 *  - daily:    one state per day (tied up FP, stock, expected profit), drawn dashed
 * Values of different units never share an axis: they get a panel of their own, or everything is shown in percent
 * of its own highest value ("relative").
 */

let InvestChart = {

	// fixed colour per value, order checked for colour blindness on the dark box
	Colors: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
	Rest: '#8f8a85',
	Metrics: {
		profit: { unit: 'fp' },
		fp: { unit: 'fp' },
		rw: { unit: 'fp' },
		openFp: { unit: 'fp', daily: true },
		stock: { unit: 'fp', daily: true, field: 'fp' },
		percent: { unit: 'pct' },
		openSafeProfit: { unit: 'fp', daily: true },
		n: { unit: 'n' }
	},
	Units: ['fp', 'pct', 'n'],
	Modes: ['sum', 'day', 'week'],
	Splits: ['none', 'size', 'gb', 'player'],
	Top: 5,

	Charts: [],
	// colour slot per group, so a group keeps its colour when others come and go
	Slots: {},
	Hidden: new Set(),
	Observer: null,


	Defaults: { metrics: ['profit', 'fp'], mode: 'sum', split: 'none', splitMetric: 'profit', relative: false, arc: true },


	Color: (metric) => InvestChart.Colors[Object.keys(InvestChart.Metrics).indexOf(metric)],
	Label: (metric) => FH.t('Boxes.InvestChart.Metric.' + metric),
	Text: (value, unit) => value === null ? '–' : unit === 'n' ? InvestStats.Num(value) : InvestStats.Signed(value).replace(unit === 'fp' ? /^\+/ : /^$/, '') + (unit === 'pct' ? '%' : ' FP'),


	/**
	 * Groups of the split: the biggest ones by absolute value, everything else together.
	 */
	Groups: (list, split, metric) => {
		let groups = {};
		for (let o of list) {
			let g = InvestStats.GroupOf(o, split);
			(groups[g.key] = groups[g.key] || { key: split + '|' + g.key, name: g.name, size: g.size, list: [] }).list.push(o);
		}
		let all = Object.values(groups);
		if (split === 'size') return all.sort((a, b) => a.size - b.size).map(g => Object.assign(g, { color: InvestChart.Colors[g.size] }));

		all.sort((a, b) => Math.abs(InvestStats.Sum(b.list)[metric]) - Math.abs(InvestStats.Sum(a.list)[metric]));
		let top = all.slice(0, InvestChart.Top), rest = all.slice(InvestChart.Top), used = new Set();
		for (let g of top) {
			let slot = InvestChart.Slots[g.key];
			if (slot === undefined || used.has(slot)) delete InvestChart.Slots[g.key];
			else used.add(slot);
		}
		for (let g of top) {
			if (InvestChart.Slots[g.key] === undefined) {
				let slot = 0;
				while (used.has(slot)) slot++;
				used.add(slot);
				InvestChart.Slots[g.key] = slot;
			}
			g.color = InvestChart.Colors[InvestChart.Slots[g.key]];
		}
		if (rest.length) top.push({ key: split + '|rest', name: FH.t('Boxes.InvestChart.Rest') + ' (' + rest.length + ')', color: InvestChart.Rest, list: rest.flatMap(g => g.list) });
		return top;
	},


	/**
	 * Start of the bucket a time belongs to.
	 */
	Bucket: (time, mode) => +moment(time).startOf(mode === 'week' ? 'isoWeek' : 'day'),


	/**
	 * Points in time of the chart: every event (running total) or every day / week without a gap.
	 */
	Axis: (list, daily, start, mode) => {
		let now = Date.now();
		if (mode === 'sum') return [...new Set([start, ...list.map(o => o.date), ...daily.map(r => r.time), now])].filter(x => x >= start && x <= now).sort((a, b) => a - b);
		let xs = [];
		for (let m = moment(InvestChart.Bucket(start, mode)); +m <= now; m.add(1, mode)) xs.push(+m);
		return xs;
	},


	/**
	 * Values of one booking metric on the axis.
	 */
	BookingValues: (list, metric, xs, mode) => {
		let value = s => metric === 'profit' ? s.rw - s.fp : metric === 'percent' ? (s.fp ? (s.rw - s.fp) / s.fp * 100 : null) : s[metric],
			add = (s, o) => { s.n++; s.fp += o.fp; s.rw += o.rw; },
			empty = () => ({ n: 0, fp: 0, rw: 0 });
		if (mode !== 'sum') {
			let sums = {};
			for (let o of list) add(sums[InvestChart.Bucket(o.date, mode)] ||= empty(), o);
			return xs.map(x => value(sums[x] || empty()));
		}
		let sorted = list.slice().sort((a, b) => a.date - b.date), s = empty(), i = 0;
		return xs.map(x => {
			while (i < sorted.length && sorted[i].date <= x) add(s, sorted[i++]);
			return value(s);
		});
	},


	/**
	 * State per day: the last known value stays until the next one, days that were never recorded stay empty in the bars.
	 */
	DailyValues: (daily, field, xs, mode) => {
		if (mode !== 'sum') {
			let last = {};
			for (let r of daily) if (typeof r[field] === 'number') last[InvestChart.Bucket(r.time, mode)] = r[field];
			return xs.map(x => last[x] ?? null);
		}
		return xs.map(x => daily.filter(r => r.time <= x && typeof r[field] === 'number').pop()?.[field] ?? null);
	},


	Series: (all, daily, d, s, c) => {
		let split = c.split !== 'none',
			// a split by size compares the sizes, so the size filter must not apply
			list = InvestStats.Filter(all, s, split && c.split === 'size').filter(o => o.date),
			from = s.days ? Date.now() - s.days * InvestStats.Day : 0,
			start = Math.max(from, list.reduce((t, o) => Math.min(t, o.date), d.since || Date.now()));
		// states from before the period are not part of it
		daily = daily.filter(r => r.time >= start).sort((a, b) => a.time - b.time);
		let metrics = split ? [c.splitMetric] : c.metrics,
			xs = InvestChart.Axis(list, metrics.some(m => InvestChart.Metrics[m].daily) ? daily : [], start, c.mode),
			series;
		if (split) {
			series = InvestChart.Groups(list, c.split, c.splitMetric).map(g => ({
				key: g.key, name: g.name, color: g.color, unit: InvestChart.Metrics[c.splitMetric].unit,
				total: InvestStats.Sum(g.list)[c.splitMetric], values: InvestChart.BookingValues(g.list, c.splitMetric, xs, c.mode)
			}));
		}
		else {
			series = metrics.map(m => {
				let def = InvestChart.Metrics[m];
				return {
					key: m, name: InvestChart.Label(m), color: InvestChart.Color(m), unit: def.unit, daily: !!def.daily,
					values: def.daily ? InvestChart.DailyValues(daily, def.field || m, xs, c.mode) : InvestChart.BookingValues(list, m, xs, c.mode)
				};
			});
		}
		return { xs: xs, series: series, empty: !list.length && !series.some(x => x.daily && x.values.some(v => v !== null)) };
	},


	/**
	 * Buttons of the chart, they continue the row with the filters.
	 */
	Controls: (c) => {
		let t = key => FH.t('Boxes.InvestChart.' + key),
			group = (attr, values, active, label, title) => `<span class="btn-group"${title ? ` title="${FH.HTML.Tooltip(title)}"` : ''}>${values.map(v => `<button class="btn btn-slim${v === active ? ' btn-active' : ''}" data-chart-${attr}="${v}">${label(v)}</button>`).join('')}</span>`,
			toggle = (attr, key) => `<button class="btn btn-slim${c[attr] ? ' btn-active' : ''}" data-chart-toggle="${attr}" title="${FH.HTML.Tooltip(t(key + 'Desc'))}">${t(key)}</button>`;
		return group('mode', InvestChart.Modes, c.mode, v => t('Mode.' + v))
			+ group('split', InvestChart.Splits, c.split, v => v === 'none' ? '–' : t('Split.' + v), t('SplitDesc'))
			+ `<span>${toggle('relative', 'Relative')}${toggle('arc', 'Arc')}</span>`;
	},


	/**
	 * Chips of the values: legend, switch and current total in one.
	 */
	Html: (c, sum, open) => {
		let split = c.split !== 'none',
			stock = typeof StrategyPoints !== 'undefined' ? Number(StrategyPoints.AvailableFP) : NaN,
			now = Object.assign({}, sum, {
				openFp: InvestStats.Sum(open).fp,
				openSafeProfit: InvestStats.Sum(open.filter(o => o.safe)).profit,
				stock: isFinite(stock) ? stock : null
			}),
			text = m => now[m] === null ? '' : InvestChart.Metrics[m].unit === 'pct' ? InvestStats.Signed(now[m]) + '%' : /profit/i.test(m) ? InvestStats.Signed(now[m]) : InvestStats.Num(now[m]),
			chips = Object.keys(InvestChart.Metrics).filter(m => !split || !InvestChart.Metrics[m].daily).map(m => {
				let on = split ? c.splitMetric === m : c.metrics.includes(m),
					daily = InvestChart.Metrics[m].daily;
				return `<span class="is-chip clickable${on ? ' on' : ''}" data-chart-metric="${m}"${daily ? ` title="${FH.HTML.Tooltip(FH.t('Boxes.InvestChart.DailyDesc'))}"` : ''}>${split ? '' : `<i class="${daily ? 'dashed' : ''}" style="color:${InvestChart.Color(m)}"></i>`}${InvestChart.Label(m)}${split ? '' : ` <b>${text(m)}</b>`}</span>`;
			}).join('');
		return `<div class="is-chips">${chips}</div>
			${split ? '<div class="is-chips" id="invest-chart-legend"></div>' : ''}
			<div id="invest-chart"></div>`;
	},


	/**
	 * The chart takes the height that is left in the box, so nothing has to be scrolled; below the minimum the box scrolls.
	 */
	Fit: () => {
		let body = $('#InvestmentBody')[0], box = $('#invest-chart')[0], $panels = $('#invest-chart .is-panel > div');
		if (!body || !box?.offsetWidth || !$panels.length) return;
		let top = box.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop,
			// the lowest panel also holds the times
			axis = $panels.length > 1 ? 20 : 0,
			free = Math.floor(body.clientHeight - top - 4) - axis,
			parts = $panels.length + ($panels.length > 1 ? 1 : 0);
		$panels.each((i, el) => {
			let big = i === 0 && $panels.length > 1 ? 2 : 1;
			el.style.height = Math.max(i ? 45 : 85, Math.floor(free * big / parts)) + (i === $panels.length - 1 ? axis : 0) + 'px';
		});
	},


	PanelHtml: (unit) => `<div class="is-panel"><span>${FH.t('Boxes.InvestChart.Unit.' + unit)}</span><div><canvas></canvas></div></div>`,


	Destroy: () => {
		for (let chart of InvestChart.Charts) chart.destroy();
		InvestChart.Charts = [];
	},


	/**
	 * @param id render id of the tab, a newer rendering cancels this one
	 */
	Draw: async (all, d, s, id) => {
		let c = s.chart, daily = [];
		try {
			await FH.helper.loadChartJS();
			if (typeof Tracking !== 'undefined' && Tracking.db) daily = await Tracking.db.daily.toArray();
		}
		catch (e) { console.warn('[InvestChart]', e); }
		let $box = $('#invest-chart');
		if (id !== InvestStats.RenderId || !$box.length || typeof Chart === 'undefined') return;

		let data = InvestChart.Series(all, daily, d, s, c);
		if (data.empty) {
			$box.html(`<p class="text-center">${FH.t('Boxes.InvestStats.Empty')}</p>`);
			return;
		}

		if (c.split !== 'none') {
			$('#invest-chart-legend').html(data.series.map(x => `<span class="is-chip clickable${InvestChart.Hidden.has(x.key) ? '' : ' on'}" data-chart-line="${FH.HTML.escapeHtml(x.key)}"><i style="color:${x.color}"></i><span title="${FH.HTML.escapeHtml(x.name)}">${FH.HTML.escapeHtml(x.name)}</span> <b>${InvestChart.Text(x.total, x.unit).replace(' FP', '')}</b></span>`).join(''));
			data.series = data.series.filter(x => !InvestChart.Hidden.has(x.key));
		}

		let units = c.relative ? ['rel'] : InvestChart.Units.filter(u => data.series.some(x => x.unit === u));
		for (let unit of units) $box.append(InvestChart.PanelHtml(unit));
		InvestChart.Fit();
		units.forEach((unit, i) => {
			let canvas = $box.find('canvas')[i];
			InvestChart.Charts.push(new Chart(canvas, InvestChart.Config(data.xs, data.series.filter(x => unit === 'rel' || x.unit === unit), unit, c, d.boosts || [], i === 0, i === units.length - 1)));
		});
	},


	// first = with the labels of the Arc marks, last = with the times
	Config: (xs, series, unit, c, boosts, first, last) => {
		let sum = c.mode === 'sum',
			ink = '#d8cfc4', grid = 'rgba(255,255,255,0.08)',
			labels = xs.map(x => moment(x).format('DD.MM.')),
			datasets = series.map(x => {
				let max = unit === 'rel' ? Math.max(...x.values.map(v => Math.abs(v || 0))) || 1 : 100,
					values = x.values.map(v => v === null ? null : unit === 'rel' ? v / max * 100 : v),
					line = sum || x.daily;
				return {
					type: line ? 'line' : 'bar',
					label: x.name,
					data: sum ? xs.map((t, i) => ({ x: t, y: values[i] })) : values,
					raw: x.values, unit: x.unit,
					borderColor: x.color, backgroundColor: line ? x.color + '1f' : x.color,
					borderWidth: line ? 2 : 0, borderDash: x.daily ? [5, 4] : [],
					stepped: sum, fill: sum && series.length === 1 ? 'origin' : false,
					pointRadius: line && (!sum || (x.daily && xs.length < 3)) ? 4 : 0, pointHoverRadius: 5, pointBackgroundColor: x.color,
					borderRadius: 4, maxBarThickness: 28, spanGaps: true, order: line ? 0 : 1
				};
			});
		return {
			data: sum ? { datasets: datasets } : { labels: labels, datasets: datasets },
			options: {
				animation: false, responsive: true, maintainAspectRatio: false,
				layout: { padding: { top: first ? 14 : 6, right: 18 } },
				interaction: { mode: 'index', intersect: false },
				plugins: {
					legend: { display: false },
					tooltip: {
						callbacks: {
							title: items => items.length ? moment(xs[items[0].dataIndex]).format(sum ? 'DD.MM.YYYY HH:mm' : c.mode === 'week' ? '[≥] DD.MM.YYYY' : 'DD.MM.YYYY') : '',
							label: item => ` ${item.dataset.label}: ${InvestChart.Text(item.dataset.raw[item.dataIndex], item.dataset.unit)}`
						}
					}
				},
				scales: {
					x: sum ? {
						type: 'time', min: xs[0], max: xs[xs.length - 1],
						time: { displayFormats: { second: 'HH:mm', minute: 'HH:mm', hour: 'HH:mm', day: 'DD.MM.', week: 'DD.MM.', month: 'MM.YY', quarter: 'MM.YY' } },
						ticks: { display: last, color: ink, maxRotation: 0, autoSkipPadding: 16 }, grid: { display: false }
					} : { ticks: { display: last, color: ink, maxRotation: 0, autoSkipPadding: 12 }, grid: { display: false } },
					y: {
						// same width in every panel, so the times are below each other
						afterFit: axis => { axis.width = 58; },
						beginAtZero: true, ticks: { color: ink, maxTicksLimit: 6, autoSkipPadding: 6, precision: unit === 'n' ? 0 : undefined, callback: v => v.toLocaleString(FH.t('Local')) + (unit === 'pct' || unit === 'rel' ? '%' : '') },
						grid: { color: ctx => ctx.tick.value === 0 ? 'rgba(255,255,255,0.35)' : grid }, border: { display: false }
					}
				}
			},
			plugins: [InvestChart.Crosshair].concat(c.arc ? [InvestChart.ArcMarks(xs, boosts, c.mode, first)] : [])
		};
	},


	Crosshair: {
		id: 'investCrosshair',
		beforeDatasetsDraw: (chart) => {
			let point = chart.tooltip?.getActiveElements()[0]?.element;
			if (!point) return;
			InvestChart.VLine(chart, point.x, 'rgba(255,255,255,0.3)', []);
		}
	},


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
				x: mode === 'sum' ? (b.t >= xs[0] ? chart.scales.x.getPixelForValue(b.t) : NaN) : chart.scales.x.getPixelForValue(xs.indexOf(InvestChart.Bucket(b.t, mode)))
			})).filter(m => m.x >= chart.chartArea.left && m.x <= chart.chartArea.right);
			marks.forEach((m, i) => {
				InvestChart.VLine(chart, m.x, 'rgba(255,181,57,0.55)', [3, 3]);
				if (!labels || marks[i + 1] && marks[i + 1].x - m.x < 70) return;
				let ctx = chart.ctx;
				ctx.save();
				ctx.fillStyle = '#ffb539';
				ctx.font = '11px sans-serif';
				ctx.textAlign = m.x > chart.chartArea.right - 60 ? 'right' : 'left';
				// the unit of the panel sits at the left end
				ctx.fillText(m.text, Math.max(m.x, chart.chartArea.left + 30), chart.chartArea.top - 4);
				ctx.restore();
			});
		}
	}),


	Set: (change) => InvestStats.Set({ chart: Object.assign(InvestStats.Load().chart, change) }),


	Bind: ($box) => {
		InvestChart.Observer?.disconnect();
		InvestChart.Observer = new ResizeObserver(() => InvestChart.Fit());
		InvestChart.Observer.observe($('#InvestmentBody')[0]);
		InvestChart.Observer.observe($box[0]);
		$box.on('click', '[data-chart-mode]', function () { InvestChart.Set({ mode: this.dataset.chartMode }); })
			.on('click', '[data-chart-split]', function () {
				InvestChart.Hidden.clear();
				InvestChart.Set({ split: this.dataset.chartSplit });
			})
			.on('click', '[data-chart-toggle]', function () {
				let key = this.dataset.chartToggle;
				InvestChart.Set({ [key]: !InvestStats.Load().chart[key] });
			})
			.on('click', '[data-chart-metric]', function () {
				let m = this.dataset.chartMetric, c = InvestStats.Load().chart;
				if (c.split !== 'none') return InvestChart.Set({ splitMetric: m });
				let metrics = c.metrics.includes(m) ? c.metrics.filter(x => x !== m) : c.metrics.concat(m);
				// at least one value stays
				if (metrics.length) InvestChart.Set({ metrics: Object.keys(InvestChart.Metrics).filter(x => metrics.includes(x)) });
			})
			.on('click', '[data-chart-line]', function () {
				let key = this.dataset.chartLine;
				if (!InvestChart.Hidden.delete(key)) InvestChart.Hidden.add(key);
				InvestStats.Refresh();
			});
	}
};
