/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: charts of the statistics tab (investstats). Two sources:
 *  - bookings: finished investments with their time, so the curves are exact from the first day on
 *  - daily:    one state per day (tied up FP, stock, expected profit), the last point is the current state
 * The curves are meant to show the development, not every booking: the recorded time is divided into a limited number of
 * steps that grow with it (hours, days, weeks, months). Every point is a real value, only the line between is rounded.
 * Values of different kinds never share an axis (totals that only grow would flatten the stock): every kind gets a panel
 * of its own, side by side, or everything is shown in percent of its own highest value ("relative").
 */

let InvestChart = {

	// fixed colour per value, order checked for colour blindness on the dark box
	Colors: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
	Rest: '#8f8a85',
	// the order of the figures above the chart, color = fixed place in Colors
	Metrics: {
		fp: { unit: 'fp', kind: 'flow', color: 1 },
		profit: { unit: 'fp', kind: 'flow', color: 0 },
		percent: { unit: 'pct', kind: 'pct', color: 5 },
		stock: { unit: 'fp', kind: 'state', color: 4, daily: true, field: 'fp' },
		rw: { unit: 'fp', kind: 'flow', color: 2 },
		openFp: { unit: 'fp', kind: 'state', color: 3, daily: true },
		openSafeProfit: { unit: 'fp', kind: 'state', color: 6, daily: true },
		n: { unit: 'n', kind: 'n', color: 7 }
	},
	// steps of the running total: the first one that needs no more than MaxSteps points
	Steps: [[1, 'hour'], [2, 'hour'], [4, 'hour'], [8, 'hour'], [1, 'day'], [2, 'day'], [4, 'day'], [1, 'week'], [2, 'week'], [1, 'month'], [2, 'month'], [3, 'month']],
	MaxSteps: 30,
	// the curves per day / week are an average over this many of them
	Average: { day: 7, week: 4 },
	Kinds: ['flow', 'pct', 'state', 'n'],
	Modes: ['sum', 'day', 'week'],
	Splits: ['none', 'size', 'gb', 'player'],
	Top: 5,

	Charts: [],
	// colour slot per group, so a group keeps its colour when others come and go
	Slots: {},
	Hidden: new Set(),
	Observer: null,


	Defaults: { metrics: ['fp', 'profit', 'percent', 'stock'], mode: 'sum', split: 'none', splitMetric: 'profit', relative: false, arc: true, design: 2 },


	Color: (metric) => InvestChart.Colors[InvestChart.Metrics[metric].color],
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
	 * Points in time of the chart. Running total: ends of the steps and now; otherwise every day / week without a gap.
	 */
	Axis: (start, mode) => {
		let now = Date.now(), xs = [];
		if (mode !== 'sum') {
			for (let m = moment(InvestChart.Bucket(start, mode)); +m <= now; m.add(1, mode)) xs.push(+m);
			return { xs: xs, days: true };
		}
		let length = ([n, unit]) => +moment.duration(n, unit),
			step = InvestChart.Steps.find(x => (now - start) / length(x) <= InvestChart.MaxSteps) || InvestChart.Steps.at(-1),
			m = moment(start).startOf(step[1] === 'week' ? 'isoWeek' : step[1]);
		xs.push(start);
		while (+m.add(step[0], step[1]) < now) xs.push(+m);
		// a tiny last step would look like a kink
		if (xs.length > 2 && now - xs.at(-1) < length(step) * 0.3) xs.pop();
		xs.push(now);
		return { xs: xs, days: step[1] !== 'hour' };
	},


	Value: (s, metric, days = 1) => metric === 'percent' ? (s.fp ? (s.rw - s.fp) / s.fp * 100 : null) : (metric === 'profit' ? s.rw - s.fp : s[metric]) / days,


	/**
	 * Values of one booking metric on the axis: { values, exact }. The curve per day / week is the average of the last ones
	 * (return: profit by stake of all of them), exact = the value of the day / week itself.
	 */
	BookingValues: (list, metric, xs, mode) => {
		let add = (s, o) => { s.n += o.n ?? 1; s.fp += o.fp; s.rw += o.rw; return s; },
			empty = () => ({ n: 0, fp: 0, rw: 0 }),
			one = o => ({ n: 1, fp: o.fp, rw: o.rw });
		if (mode !== 'sum') {
			let sums = {};
			for (let o of list) add(sums[InvestChart.Bucket(o.date, mode)] ||= empty(), one(o));
			let exact = xs.map(x => InvestChart.Value(sums[x] || empty(), metric));
			return { exact: exact, values: xs.map((x, i) => {
				let last = xs.slice(Math.max(0, i - InvestChart.Average[mode] + 1), i + 1);
				return InvestChart.Value(last.reduce((s, y) => sums[y] ? add(s, sums[y]) : s, empty()), metric, last.length);
			}) };
		}
		let sorted = list.slice().sort((a, b) => a.date - b.date), s = empty(), i = 0;
		return { values: xs.map(x => {
			while (i < sorted.length && sorted[i].date <= x) add(s, one(sorted[i++]));
			return InvestChart.Value(s, metric);
		}) };
	},


	/**
	 * State per day: a point only where one was recorded, the line connects them. known = last state for the tooltip.
	 */
	DailyValues: (daily, field, xs, mode, current) => {
		let rows = daily.filter(r => typeof r[field] === 'number').map(r => ({ time: r.time, value: r[field] }));
		if (typeof current === 'number') rows.push({ time: Date.now(), value: current });
		let last = null, known = [],
			values = xs.map((x, i) => {
				let from = mode === 'sum' ? (i ? xs[i - 1] : -Infinity) : x - 1,
					to = mode === 'sum' ? (i === xs.length - 1 ? Infinity : x) : (xs[i + 1] ?? Infinity) - 1,
					hit = rows.filter(r => r.time > from && r.time <= to).pop();
				if (hit) last = hit.value;
				known.push(last);
				return hit ? hit.value : null;
			});
		return { values: values, known: known };
	},


	/**
	 * States of this moment, for the figures and the last point of the curves.
	 */
	Current: (open) => {
		let stock = typeof StrategyPoints !== 'undefined' ? Number(StrategyPoints.AvailableFP) : NaN;
		return {
			openFp: InvestStats.Sum(open).fp,
			openSafeProfit: InvestStats.Sum(open.filter(o => o.safe)).profit,
			stock: isFinite(stock) ? stock : null
		};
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
			{ xs, days } = InvestChart.Axis(start, c.mode),
			current = InvestChart.Current(Object.values(d.open)),
			series;
		if (split) {
			series = InvestChart.Groups(list, c.split, c.splitMetric).map(g => ({
				key: g.key, name: g.name, color: g.color, unit: InvestChart.Metrics[c.splitMetric].unit, kind: InvestChart.Metrics[c.splitMetric].kind,
				total: InvestStats.Sum(g.list)[c.splitMetric], ...InvestChart.BookingValues(g.list, c.splitMetric, xs, c.mode)
			}));
		}
		else {
			series = metrics.map(m => {
				let def = InvestChart.Metrics[m];
				return {
					key: m, name: InvestChart.Label(m), color: InvestChart.Color(m), unit: def.unit, kind: def.kind, daily: !!def.daily,
					...(def.daily ? InvestChart.DailyValues(daily, def.field || m, xs, c.mode, current[m]) : InvestChart.BookingValues(list, m, xs, c.mode))
				};
			});
		}
		return { xs: xs, days: days, series: series, empty: !list.length && !series.some(x => x.daily && x.values.some(v => v !== null)) };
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
	 * Figures above the chart: total, legend and switch in one. Comparing: choice of the value, the legend is below.
	 */
	Html: (c, sum, open) => {
		let split = c.split !== 'none',
			now = Object.assign({}, sum, InvestChart.Current(open)),
			text = m => now[m] === null ? '–' : InvestChart.Metrics[m].unit === 'pct' ? InvestStats.Signed(now[m]) + '%' : /profit/i.test(m) ? InvestStats.Signed(now[m]) : InvestStats.Num(now[m]),
			figures = Object.keys(InvestChart.Metrics).filter(m => !split || !InvestChart.Metrics[m].daily).map(m => {
				let on = split ? c.splitMetric === m : c.metrics.includes(m);
				return `<span class="is-figure clickable${on ? ' on' : ''}" data-chart-metric="${m}" style="--line:${split ? 'var(--text-highlight)' : InvestChart.Color(m)}"${InvestChart.Metrics[m].daily ? ` title="${FH.HTML.Tooltip(FH.t('Boxes.InvestChart.DailyDesc'))}"` : ''}><small>${InvestChart.Label(m)}</small><b>${text(m)}</b></span>`;
			}).join('');
		return `<div class="is-figures">${figures}</div>
			${split ? '<div class="is-legend" id="invest-chart-legend"></div>' : ''}
			<div id="invest-chart"></div>`;
	},


	/**
	 * The panels side by side take the height that is left in the box, so nothing has to be scrolled; below the minimum the
	 * box scrolls. In a narrow box they are below each other.
	 */
	Fit: () => {
		let body = $('#InvestmentBody')[0], box = $('#invest-chart')[0], $panels = $('#invest-chart .is-panel > div');
		if (!body || !box?.offsetWidth || !$panels.length) return;
		let row = box.offsetWidth >= 600;
		box.style.gridTemplateColumns = row && $panels.length > 1 ? `minmax(0, ${$panels.length > 2 ? 1.6 : 1.3}fr) repeat(${$panels.length - 1}, minmax(0, 1fr))` : 'minmax(0, 1fr)';
		let free = Math.floor(body.clientHeight - (box.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop) - 4);
		$panels.css('height', Math.max(105, row ? free : Math.floor(free / $panels.length)) + 'px');
	},


	// names only with several panels, a single one is explained by the figures above
	PanelHtml: (series, named) => `<div class="is-panel">${named ? `<span>${series.map(x => `<i style="background:${x.color}"></i>${FH.HTML.escapeHtml(x.name)}`).join(' ')}</span>` : ''}<div><canvas></canvas></div></div>`,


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
			$('#invest-chart-legend').html(data.series.map(x => `<span class="is-line clickable${InvestChart.Hidden.has(x.key) ? '' : ' on'}" data-chart-line="${FH.HTML.escapeHtml(x.key)}"><i style="background:${x.color}"></i><span title="${FH.HTML.escapeHtml(x.name)}">${FH.HTML.escapeHtml(x.name)}</span> <b>${InvestChart.Text(x.total, x.unit).replace(' FP', '')}</b></span>`).join(''));
			data.series = data.series.filter(x => !InvestChart.Hidden.has(x.key));
		}

		let panels = c.relative ? [data.series] : InvestChart.Kinds.map(k => data.series.filter(x => x.kind === k)).filter(p => p.length);
		for (let p of panels) $box.append(InvestChart.PanelHtml(p, panels.length > 1));
		InvestChart.Fit();
		panels.forEach((p, i) => {
			InvestChart.Charts.push(new Chart($box.find('canvas')[i], InvestChart.Config(data, p, c.relative ? 'rel' : p[0].unit, c, d.boosts || [], i === 0, panels.length > 1)));
		});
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
	 * Three or four round values including 0, the curve uses the whole height (the built-in ones waste up to half of it).
	 */
	ValueTicks: (axis, whole) => {
		let raw = (axis.max - axis.min) / 3.5,
			power = 10 ** Math.floor(Math.log10(raw)),
			step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => n >= raw) || raw;
		if (whole) step = Math.max(1, Math.round(step));
		axis.ticks = [];
		for (let i = Math.ceil(axis.min / step); i * step <= axis.max; i++) axis.ticks.push({ value: +(i * step).toPrecision(12) });
	},


	/**
	 * Evenly spaced times, as many as fit.
	 */
	TimeTicks: (axis) => {
		let span = axis.max - axis.min,
			unit = span > 3 * InvestStats.Day ? 'day' : 'hour',
			n = Math.max(2, Math.floor(axis.width / 80)),
			times = Array.from({ length: n }, (x, i) => +moment(axis.min + span * (i + 0.5) / n).startOf(unit));
		axis.ticks = [...new Set(times)].filter(x => x >= axis.min).map(x => ({ value: x }));
	},


	Short: (v) => Math.abs(v) >= 1000 ? (v / 1000).toLocaleString(FH.t('Local'), { maximumFractionDigits: 1 }) + 'k' : v.toLocaleString(FH.t('Local')),


	// first = with the labels of the Arc marks, named = the names of the values stand above the plot
	Config: ({ xs, days }, series, unit, c, boosts, first, named) => {
		let sum = c.mode === 'sum',
			ink = 'rgba(216,207,196,0.75)',
			point = values => xs.map((x, i) => ({ x: x, y: values[i] })),
			datasets = series.map(x => {
				let max = unit === 'rel' ? Math.max(...x.values.map(v => Math.abs(v || 0))) || 1 : 100,
					scale = v => v === null || unit !== 'rel' ? v : v / max * 100,
					few = x.values.filter(v => v !== null).length < 3;
				return {
					type: 'line', label: x.name, series: x, data: point(x.values.map(scale)),
					borderColor: x.color, borderWidth: 2, borderCapStyle: 'round', borderJoinStyle: 'round',
					// monotone: rounded, but never above or below the real values
					cubicInterpolationMode: 'monotone', spanGaps: true,
					backgroundColor: InvestChart.Fill(x.color, series.length > 1 ? '38' : '66'), fill: series.length <= 3 ? 'origin' : false,
					// only the current end is marked
					pointRadius: ctx => few && ctx.raw?.y !== null || ctx.dataIndex === xs.length - 1 ? 3.5 : 0,
					pointHoverRadius: 4.5, pointHitRadius: 0, pointBackgroundColor: x.color, pointBorderColor: '#2a2522', pointBorderWidth: 1.5, clip: 8
				};
			});
		// the days themselves, pale behind the average; only for a single value, else it gets restless
		if (series.length === 1 && series[0].exact && xs.length <= 120 && unit !== 'rel') {
			datasets.push({ type: 'bar', label: '', bars: true, data: point(series[0].exact), backgroundColor: series[0].color + '40', borderRadius: 3, maxBarThickness: 14, order: 1 });
		}
		return {
			data: { datasets: datasets },
			options: {
				animation: false, responsive: true, maintainAspectRatio: false,
				layout: { padding: { top: 15, right: 10 } },
				interaction: { mode: 'index', intersect: false },
				plugins: {
					legend: { display: false },
					tooltip: {
						filter: item => !item.dataset.bars && (item.raw.y !== null || item.dataset.series.known?.[item.dataIndex] != null),
						backgroundColor: 'rgba(20,16,14,0.94)', borderColor: 'rgba(255,255,255,0.15)', borderWidth: 1, padding: 8, cornerRadius: 6,
						usePointStyle: true, boxWidth: 7, boxHeight: 7, boxPadding: 4,
						callbacks: {
							// the points are the ends of the steps: midnight belongs to the day before
							title: items => !items.length ? '' : sum
								? moment(xs[items[0].dataIndex] - (days && items[0].dataIndex ? 1 : 0)).format(days ? 'DD.MM.YYYY' : 'DD.MM.YYYY HH:mm')
								: moment(xs[items[0].dataIndex]).format(c.mode === 'week' ? '[≥] DD.MM.YYYY' : 'DD.MM.YYYY'),
							labelColor: item => ({ borderColor: item.dataset.borderColor, backgroundColor: item.dataset.borderColor }),
							labelPointStyle: () => ({ pointStyle: 'circle', rotation: 0 }),
							label: item => {
								let x = item.dataset.series, i = item.dataIndex, text = v => InvestChart.Text(v, x.unit);
								if (!x.exact) return `${x.name}: ${text(x.values[i] ?? x.known?.[i] ?? null)}`;
								return `${x.name}: ${text(x.exact[i])} (ø ${FH.helper.str.Replacer(FH.t('Boxes.InvestStats.Days'), { n: InvestChart.Average[c.mode] * (c.mode === 'week' ? 7 : 1) })}: ${text(x.values[i])})`;
							}
						}
					}
				},
				scales: {
					x: {
						type: 'time', min: xs[0], max: xs[xs.length - 1], offset: !sum,
						afterBuildTicks: InvestChart.TimeTicks,
						ticks: { color: ink, font: { size: 11 }, maxRotation: 0, autoSkip: false, callback: v => moment(v).format(xs.at(-1) - xs[0] > 300 * InvestStats.Day ? 'MM.YY' : xs.at(-1) - xs[0] > 3 * InvestStats.Day ? 'DD.MM.' : 'HH:mm') },
						grid: { display: false }, border: { display: false }
					},
					y: {
						afterDataLimits: axis => {
							let room = (axis.max - axis.min) * 0.06;
							axis.max += room;
							if (axis.min < 0) axis.min -= room;
						},
						afterBuildTicks: axis => InvestChart.ValueTicks(axis, unit === 'n'),
						beginAtZero: true, bounds: 'data', border: { display: false },
						ticks: { color: ink, font: { size: 11 }, autoSkip: false, callback: v => InvestChart.Short(v) + (unit === 'pct' || unit === 'rel' ? '%' : '') },
						grid: { drawTicks: false, color: ctx => ctx.tick.value === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.055)' }
					}
				}
			},
			plugins: [InvestChart.Crosshair].concat(c.arc ? [InvestChart.ArcMarks(xs, boosts, c.mode, first, named)] : [])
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
	ArcMarks: (xs, boosts, mode, labels, named) => ({
		id: 'investArc',
		afterDatasetsDraw: (chart) => {
			let marks = boosts.slice(1).filter((b, i) => b.c !== boosts[i].c).map(b => ({
				text: FH.t('Boxes.InvestChart.Arc') + ' ' + b.c + '%',
				x: b.t >= xs[0] ? chart.scales.x.getPixelForValue(mode === 'sum' ? b.t : InvestChart.Bucket(b.t, mode)) : NaN
			})).filter(m => m.x >= chart.chartArea.left && m.x <= chart.chartArea.right);
			marks.forEach((m, i) => {
				InvestChart.VLine(chart, m.x, 'rgba(255,181,57,0.35)', [2, 4]);
				if (!labels || marks[i + 1] && marks[i + 1].x - m.x < 70) return;
				let ctx = chart.ctx;
				ctx.save();
				ctx.fillStyle = '#ffb539';
				ctx.font = '10px sans-serif';
				ctx.textAlign = m.x > chart.chartArea.right - 60 ? 'right' : 'left';
				// the names of the values sit at the left end
				ctx.fillText(m.text, Math.max(m.x, named ? chart.canvas.parentNode.previousElementSibling.offsetWidth + 14 : 0), chart.chartArea.top - 4);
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
