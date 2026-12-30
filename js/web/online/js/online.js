/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: time the game is open (wish of the user, 30.12.2026), third panel of the tab "Stats" as tiles like the
 * contributions of GitHub. Time counts while the game is open in a tab, also in the background and without input, as long as
 * the computer is awake and not locked. Closed lid, sleep and the short wake-ups of a sleeping Mac do not count, a second
 * tab does not count twice. Only listens, sends nothing to the game.
 * Stored per hour in the tracking database (table online): { slot, ms, est, rough }, ms = measured, est = reconstructed
 * from the time before (Tracking online-before.json, only for the user of this fork), rough = only estimated.
 */

let OnlineTime = {

	Hour: 3600000,
	// one tick a minute: a tab in the background does not get more
	Every: 60000,
	// a longer pause between two ticks: sleep or a stopped tab
	MaxTick: 180000,
	// the clock of the page stands still during sleep: so much behind the real one = slept
	MaxDrift: 5000,
	// seconds, input this recent means the computer is used
	Recent: 45,

	ViewKey: 'OnlineView',
	Views: ['day', 'week', 'month'],
	// from hours per day on: levels 1 (anything) to 4, for a week and a month times their days
	Levels: [3, 6, 9],
	Days: { day: 1, week: 7, month: 30 },

	// real time and clock of the page at the last tick
	LastTick: 0,
	LastClock: 0,
	// only one tab counts, the next one takes over when it closes
	Owner: false,
	// false after sleep or lock until somebody uses the computer again
	Awake: true,
	WokeAt: 0,
	// open time that is not confirmed yet, slot -> ms
	Maybe: {},
	// measured and not stored yet, slot -> ms
	Pending: {},
	// everything that is known, slot -> { ms, est, rough }, null until it is loaded
	Rows: null,
	// slot -> its day, moment is too slow to ask for every hour of a year each minute
	DayOf: {},
	// shown year of the months, null = the current one
	Year: null,


	Init: () => {
		for (let name of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) window.addEventListener(name, OnlineTime.Input, { capture: true, passive: true });
		document.addEventListener('visibilitychange', OnlineTime.Refresh);
		window.addEventListener('pagehide', () => { OnlineTime.Tick(); OnlineTime.Confirm(null); });
		// held until the tab closes
		if (navigator.locks) navigator.locks.request('OnlineTime', () => { OnlineTime.Start(); return new Promise(() => {}); });
		else OnlineTime.Start();
	},


	Start: () => {
		OnlineTime.Owner = true;
		OnlineTime.LastTick = Date.now();
		OnlineTime.LastClock = performance.now();
		setInterval(async () => { OnlineTime.Tick(); OnlineTime.Confirm(await OnlineTime.Ask()); }, OnlineTime.Every);
	},


	// input in the game itself: somebody is there
	Input: () => { OnlineTime.Awake = true; },


	/**
	 * Adds the time since the last tick to Maybe. After sleep nothing is added and what was open is dropped.
	 */
	Tick: () => {
		if (!OnlineTime.Owner) return;
		let now = Date.now(), clock = performance.now(), from = OnlineTime.LastTick, gap = now - from, drift = gap - (clock - OnlineTime.LastClock);
		OnlineTime.LastTick = now;
		OnlineTime.LastClock = clock;
		if (gap > OnlineTime.MaxTick || Math.abs(drift) > OnlineTime.MaxDrift) return OnlineTime.Away();
		while (from < now) {
			let slot = Math.floor(from / OnlineTime.Hour) * OnlineTime.Hour, end = Math.min(now, slot + OnlineTime.Hour);
			OnlineTime.Maybe[slot] = (OnlineTime.Maybe[slot] || 0) + end - from;
			from = end;
		}
	},


	Away: () => {
		OnlineTime.Maybe = {};
		OnlineTime.Awake = false;
		OnlineTime.WokeAt = Date.now();
	},


	/**
	 * State of the computer from the extension: 'active', 'idle', 'locked', null = no answer (e.g. extension just reloaded).
	 */
	Ask: () => new Promise(resolve => {
		setTimeout(() => resolve(null), 5000);
		try {
			let port = chrome.runtime.connect(FH.BaseData.extID, { name: 'fork-idle:' + OnlineTime.Recent });
			port.onMessage.addListener(m => resolve(m?.state ?? null));
			port.onDisconnect.addListener(() => { void chrome.runtime.lastError; resolve(null); });
		}
		catch (e) { resolve(null); }
	}),


	/**
	 * Locked: the open time is dropped. After sleep it waits for input that is surely newer than the wake-up, so the moments
	 * a closed Mac wakes up by itself never count; the time since a real wake-up then counts from its start.
	 */
	Confirm: (state) => {
		if (!OnlineTime.Owner) return;
		if (state === 'locked') return OnlineTime.Away();
		if (state === 'active' && Date.now() - OnlineTime.WokeAt > OnlineTime.Recent * 1000) OnlineTime.Awake = true;
		if (!OnlineTime.Awake) return;
		for (let [slot, ms] of Object.entries(OnlineTime.Maybe)) OnlineTime.Pending[slot] = (OnlineTime.Pending[slot] || 0) + ms;
		OnlineTime.Maybe = {};
		return OnlineTime.Store();
	},


	/**
	 * Adds what was measured to the rows of the database, so nothing stored by another tab is lost. Without the database it waits.
	 */
	Store: async () => {
		let db = typeof Tracking !== 'undefined' ? Tracking.db : null, add = OnlineTime.Pending;
		if (!db || !OnlineTime.Rows || !Object.keys(add).length) return;
		OnlineTime.Pending = {};
		try {
			await db.transaction('rw', db.online, async () => {
				for (let [slot, ms] of Object.entries(add)) {
					let row = await db.online.get(Number(slot)) || { slot: Number(slot), ms: 0 };
					row.ms = (row.ms || 0) + ms;
					await db.online.put(row);
					OnlineTime.Rows[slot] = row;
				}
			});
		}
		catch (e) {
			// not stored: counts again with the next try
			for (let [slot, ms] of Object.entries(add)) OnlineTime.Pending[slot] = (OnlineTime.Pending[slot] || 0) + ms;
			return console.warn('[OnlineTime]', e);
		}
		OnlineTime.Refresh();
	},


	/**
	 * Called by the tracking module as soon as its database is there. before = [[slot, ms, rough]], the reconstructed time:
	 * written again when it differs, so a corrected reconstruction replaces the old one. Measured time is never touched.
	 */
	Load: async (before) => {
		let db = Tracking.db;
		try {
			await db.transaction('rw', db.online, async () => {
				for (let [slot, ms, rough] of before || []) {
					let row = await db.online.get(slot) || { slot: slot, ms: 0 };
					if (row.est === ms && !!row.rough === !!rough) continue;
					await db.online.put(Object.assign(row, { est: ms, rough: rough ? 1 : 0 }));
				}
			});
			OnlineTime.Rows = Object.fromEntries((await db.online.toArray()).map(r => [r.slot, r]));
		}
		catch (e) { return console.warn('[OnlineTime]', e); }
		OnlineTime.Refresh();
	},


	/**
	 * Hours per day: { days: { 'YYYY-MM-DD': { h, rough } }, first, today, sum, avg }. From the first day on a day without
	 * a row is 0. The average only counts days with play (wish of the user, 30.12.2026) and leaves out today (still running)
	 * unless there is nothing else.
	 */
	Data: () => {
		let days = {}, today = moment().format('YYYY-MM-DD');
		for (let r of Object.values(OnlineTime.Rows || {})) {
			let key = OnlineTime.DayOf[r.slot] ||= moment(r.slot).format('YYYY-MM-DD'), day = days[key] ||= { h: 0, rough: false };
			day.h += ((r.ms || 0) + (r.est || 0)) / OnlineTime.Hour;
			if (r.rough) day.rough = true;
		}
		let first = Object.keys(days).sort()[0] || today, data = { days: days, first: first, today: today };
		data.sum = Object.values(days).reduce((n, d) => n + d.h, 0);
		data.avg = OnlineTime.Span(data, moment(first), moment(today)).avg;
		return data;
	},


	/**
	 * Days from a to b (moments, both included): { sum, avg, rough, known }, known = false without any recorded day.
	 */
	Span: (data, a, b) => {
		let sum = 0, n = 0, rough = false, now = 0, known = false, day = a.clone().startOf('day');
		if (day.isBefore(data.first)) day = moment(data.first);
		for (; !day.isAfter(b, 'day') && !day.isAfter(data.today, 'day'); day.add(1, 'day')) {
			let key = day.format('YYYY-MM-DD'), d = data.days[key], h = d?.h || 0;
			known = true;
			if (d?.rough) rough = true;
			if (key === data.today) now = h;
			else {
				sum += h;
				if (h * 60 >= 1) n++;
			}
		}
		return { sum: sum + now, avg: n ? sum / n : now, rough: rough, known: known };
	},


	/**
	 * When it was played: hours per hour of the day since a moment, 24 cells { clock, h, from, to }.
	 */
	Hours: (data, from) => {
		let start = moment.max(from, moment(data.first)), sums = Array(24).fill(0);
		for (let r of Object.values(OnlineTime.Rows || {})) if (r.slot >= +start) sums[new Date(r.slot).getHours()] += ((r.ms || 0) + (r.est || 0)) / OnlineTime.Hour;
		return sums.map((h, i) => ({ clock: i, h: h, from: start, to: moment(data.today) }));
	},


	View: () => {
		let view = FH.Storage.getItem(OnlineTime.ViewKey);
		return OnlineTime.Views.includes(view) ? view : 'day';
	},


	// 0 = nothing, 1-4 the more hours in the day, week or month
	Level: (h, view) => !h || h * 60 < 1 ? 0 : 1 + OnlineTime.Levels.filter(x => h >= x * OnlineTime.Days[view]).length,
	Num: (h) => h.toLocaleString(FH.t('Local'), { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
	T: (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.InvestChart.Online.' + key), o),


	/**
	 * Tiles of a view: { cols, rows, cells: [{ h, avg, name, from, to, now, rough }], ... }, h = sum, undefined without data,
	 * cell = null for days to come. fit = how many weeks of days / tiles beside each other there is room for.
	 * Days: heads = name of the month above the week with its 1st.
	 */
	Tiles: (data, view, fit) => {
		let today = moment(data.today), cell = (a, b, name) => {
			let s = OnlineTime.Span(data, a, b);
			return { h: s.known ? s.sum : undefined, avg: s.avg, rough: s.rough, now: !today.isBefore(a, 'day') && !today.isAfter(b, 'day'), name: name, from: a, to: b };
		};
		if (view === 'day') {
			let monday = today.clone().startOf('isoWeek').subtract(fit - 1, 'week'), cells = [], heads = [];
			for (let c = 0; c < fit; c++) {
				let sunday = monday.clone().add(c, 'week').add(6, 'day');
				heads.push(sunday.date() <= 7 && !sunday.clone().startOf('month').isAfter(today) ? sunday.format('MMM').replace('.', '') : '');
			}
			for (let r = 0; r < 7; r++) for (let c = 0; c < fit; c++) {
				let day = monday.clone().add(c, 'week').add(r, 'day');
				cells.push(day.isAfter(today) ? null : cell(day, day));
			}
			return { cells: cells, heads: heads, from: monday };
		}
		if (view === 'week') {
			let monday = today.clone().startOf('isoWeek');
			return { cells: Array.from({ length: fit * 3 }, (_, i) => {
				let a = monday.clone().subtract(fit * 3 - 1 - i, 'week');
				return cell(a, a.clone().add(6, 'day'), OnlineTime.T('Week') + a.isoWeek());
			}) };
		}
		let year = OnlineTime.Year ?? today.year();
		return { cells: Array.from({ length: 12 }, (_, i) => {
			let a = moment([year, i, 1]);
			return cell(a, a.clone().endOf('month'), a.format('MMM').replace('.', ''));
		}) };
	},


	// figure above the panel: all hours, smaller the average per day played
	Figure: (classes) => {
		let data = OnlineTime.Data();
		return `<span class="is-figure is-online-fig${classes}" style="--line:${InvestChart.Color('online')}" title="${FH.HTML.escapeHtml(OnlineTime.T('FigureDesc', { date: moment(data.first).format('DD.MM.YYYY') }))}">`
			+ `<small>${OnlineTime.T('Figure')}</small><b>${InvestChart.FigShort(data.sum < 10 ? data.sum : Math.round(data.sum)).replace('+', '')}h<em> / ${OnlineTime.Num(data.avg)}h/${OnlineTime.T('PerDay')}</em></b></span>`;
	},


	/**
	 * Head (views, scale or year) and tiles, no numbers in them (wish of the user, 30.12.2026), they are in the tooltip. Days
	 * like GitHub in one band, below it a flat strip with the hours of the day. Only written when it changed.
	 */
	Draw: (panel) => {
		let box = $(panel).children('div')[0], w = box?.clientWidth, h = box?.clientHeight;
		if (!w || !h) return;
		let t = OnlineTime.T, view = OnlineTime.View(), data = OnlineTime.Data(), near = InvestChart.Charts[0], esc = FH.HTML.escapeHtml,
			top = near?.chartArea?.top ?? 15, room = w - 8, high = h - 2 - top,
			// a square with its gap: a quarter of a year (13 weeks) side by side, at most the size of GitHub (10 + 3 px)
			size = Math.max(6, Math.min(13, Math.floor(Math.min(room / 13, (high - 44) / 7) * 2) / 2)), cols = Math.max(4, Math.floor(room / size)),
			fit = view === 'day' ? cols : Math.max(4, Math.min(view === 'month' ? 6 : 12, Math.floor((room + 2) / 34))),
			tiles = OnlineTime.Tiles(data, view, fit),
			one = (c, i) => !c ? '<i></i>' : `<i class="is-tile is-l${OnlineTime.Level(c.h, view)}${c.now && c.name ? ' is-now' : ''}${!c.h || c.h * 60 < 1 ? ' is-none' : ''}" data-tile="${i}">${c.name ? `<small>${esc(c.name)}</small>` : ''}</i>`,
			// a month without room for its name before the next one or the end of the band stays without
			month = (name, c, all) => name && c * size + 18 <= cols * size && !all.slice(c + 1, c + Math.ceil(18 / size)).some(Boolean) ? `<em style="left:${c * size}px">${esc(name)}</em>` : '',
			hours = view === 'day' ? OnlineTime.Hours(data, tiles.from) : [], most = Math.max(...hours.map(c => c.h), 0.001),
			// 12 px above the tiles for the months, 10 px below the strip for the clock
			left = 4 + (room - cols * size) / 2, under = top + 12 + 7 * size + 10, flat = Math.max(10, Math.min(22, h - 12 - under)),
			html = view === 'day' ? `<div class="is-months" style="left:${left}px;top:${top}px;width:${cols * size}px">${tiles.heads.map(month).join('')}</div>`
				+ `<div class="is-tiles is-by-day" style="--gap:${size * 3 / 26}px;left:${left}px;top:${top + 12}px;grid-template:repeat(7,${size}px)/repeat(${cols},${size}px)">${tiles.cells.map(one).join('')}</div>`
				+ `<div class="is-tiles is-by-hour" style="left:${left}px;top:${under}px;width:${cols * size}px;height:${flat}px">${hours.map((c, i) => `<i style="--v:${c.h * 60 < 1 ? 0 : Math.max(8, c.h / most * 100).toFixed(0)}%" data-tile="${tiles.cells.length + i}"></i>`).join('')}</div>`
				+ `<div class="is-months" style="left:${left}px;top:${under + flat + 1}px;width:${cols * size}px">${[0, 6, 12, 18].map(x => `<em style="left:${x / 24 * 100}%">${x}</em>`).join('')}<em style="right:0">24</em></div>`
				: `<div class="is-tiles is-by-${view}" style="left:4px;top:${top.toFixed(1)}px;width:${room}px;height:${(high - 2).toFixed(1)}px;grid-template:repeat(${Math.ceil(tiles.cells.length / fit)},minmax(0,1fr))/repeat(${fit},minmax(0,1fr))">${tiles.cells.map(one).join('')}</div>`,
			thisYear = moment(data.today).year(), firstYear = moment(data.first).year(),
			head = `<span class="is-views">${OnlineTime.Views.map(v => `<u class="is-pick${v === view ? ' on' : ''}" data-online-view="${v}">${t('View.' + v)}</u>`).join('')}</span>`
				+ (view === 'month' && firstYear < thisYear ? `<u class="is-pick on" data-online-year title="${esc(t('YearDesc'))}">${OnlineTime.Year ?? thisYear}</u>`
					: `<span class="is-scale" title="${esc(t('Scale.' + view, Object.fromEntries(OnlineTime.Levels.map((x, i) => ['abc'[i], x * OnlineTime.Days[view]]))))}">${[0, 1, 2, 3, 4].map(i => `<i class="is-l${i}"></i>`).join('')}</span>`);
		panel.onlineTiles = tiles.cells.concat(hours);
		if (panel.onlineHtml === head + html) return;
		panel.onlineHtml = head + html;
		$(panel).children('span').html(head);
		box.innerHTML = html;
	},


	Hover: (panel, target) => {
		InvestChart.Hover(null);
		let index = $(target).closest('[data-tile]')[0]?.dataset.tile, c = panel.onlineTiles?.[index], $tip = $('#invest-chart .is-tip').toggle(!!c), t = OnlineTime.T;
		if (!c) return;
		let single = !c.name, days = c.from.format('DD.MM.') + '–' + c.to.format('DD.MM.YYYY'), about = c.rough ? '≈ ' : '';
		$tip.html((c.clock !== undefined ? [`<strong>${c.clock}:00–${c.clock + 1}:00</strong>`, `Σ <b>${OnlineTime.Num(c.h)} h</b>`, `<small>${t('Clock')} · ${days}</small>`]
			: [`<strong>${single ? c.from.format('dd DD.MM.YYYY') : FH.HTML.escapeHtml(c.name) + ' · ' + days}</strong>`,
				c.h === undefined ? t('NoData') : single ? `${about}<b>${OnlineTime.Num(c.h)} h</b>` : `Σ ${about}<b>${OnlineTime.Num(c.h)} h</b><br><small>Ø ${OnlineTime.Num(c.avg)} h / ${t('PerDay')} · ${t(c.now ? 'WithoutToday' : 'Played')}</small>`,
				c.rough ? `<small>${t('Rough')}</small>` : '', c.now && single ? `<small>${t('Running')}</small>` : '']).filter(Boolean).join('<br>'));
		let tile = $(target).closest('[data-tile]')[0].getBoundingClientRect();
		InvestChart.PlaceTip($tip, panel, tile.left + tile.width / 2 - panel.getBoundingClientRect().left);
	},


	/**
	 * New time: figure and panel, only with the tab open and unfolded (rule of the project: draw only what is visible).
	 */
	Refresh: () => {
		if (document.visibilityState !== 'visible') return;
		if (!$('#InvestmentBody .investment-tabs > ul.horizontal > li.tab-stats.active').length) return;
		let panel = $('#invest-chart .is-online')[0], $figure = $('#invest-stats .is-online-fig');
		if (!panel?.offsetParent) return;
		OnlineTime.Draw(panel);
		let html = OnlineTime.Figure($figure.hasClass('on') ? ' on' : '');
		if ($figure.length && $figure[0].onlineHtml !== html) $figure.replaceWith($(html).prop('onlineHtml', html));
	},


	Pick: (view) => {
		FH.Storage.setItem(OnlineTime.ViewKey, view);
		OnlineTime.Year = null;
		$('#invest-chart .is-tip').hide();
		OnlineTime.Refresh();
	},


	// the year before, after the first one the current one again
	NextYear: () => {
		let data = OnlineTime.Data(), now = moment(data.today).year(), year = (OnlineTime.Year ?? now) - 1;
		OnlineTime.Year = year < moment(data.first).year() ? null : year;
		OnlineTime.Refresh();
	}
};

OnlineTime.Init();
