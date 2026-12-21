/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: all FP ever spent, rewards are not deducted. Shown in the statistics tab (investchart). Four parts that
 * never overlap:
 *  - out:      GBs of other players = bookings + waiting + running of the profit tracker, and before = what was finished
 *              before the tracker started: reconstructed bookings (est) and where the recorded running FP went down
 *  - own:      own FP in all recorded levels of the own GBs (gblevels)
 *  - research: cost of all unlocked technologies and the FP in the running ones. The game sends them when the research
 *              tree is opened, the sum is remembered
 *  - other:    everything else (e.g. trade fees), counted from the moment this module runs: the FP bar went down with
 *              the answer to a request that has nothing to do with GBs or research
 * What nobody has recorded is missing, so the sum is a minimum. Nothing is requested.
 */

// which requests the answer belongs to, only valid while its handlers are running
FH.proxy.addRawHandler((xhr, requestData) => {
	FPSpent.Request = null;
	if (!requestData.url?.includes('game/json?h=')) return;
	try {
		FPSpent.Request = JSON.parse(new TextDecoder().decode(requestData.postData)).map(r => r.requestClass + '.' + r.requestMethod);
	}
	catch (e) { return; } // compressed or not from the game
	Promise.resolve().then(() => FPSpent.Request = null);
});

FH.proxy.addCustomHandler('ResourcesUpdated', () => FPSpent.SeeBar());

// FP paid into a GB (own or of others): the tracker and the own levels take it over a moment later, then the figure is
// drawn again, not only at the next list of the town hall (wish of the user, 20.12.2026)
FH.proxy.addHandler('GreatBuildingsService', 'contributeForgePoints', () => {
	clearTimeout(FPSpent.Redraw);
	FPSpent.Redraw = setTimeout(() => typeof InvestStats !== 'undefined' && InvestStats.Refresh(), 1500);
});

// after the technologies module has taken over the answer
FH.proxy.addMetaHandler('research', () => setTimeout(() => FPSpent.SeeResearch(), 0));
for (let method of ['getProgress', 'spendForgePoints', 'payTechnology']) {
	FH.proxy.addHandler('ResearchService', method, () => setTimeout(() => FPSpent.SeeResearch(), 0));
}

let FPSpent = {

	Key: 'FPSpent',
	// requests that spend FP counted by another part
	Known: /^(GreatBuildingsService|ResearchService)\./,
	Request: null,
	Bar: null,
	// latest result of Update
	Now: null,
	Redraw: null,


	/**
	 * { since, research, researchTime, techs, unpriced, other, by }: techs = unlocked technologies, unpriced = those without a
	 * known cost, by = other FP per request
	 */
	Load: () => Object.assign({ since: Date.now(), research: null, other: 0, by: {} }, JSON.parse(FH.Storage.getItem(FPSpent.Key) || '{}')),


	Save: (change) => {
		FH.Storage.setItem(FPSpent.Key, JSON.stringify(Object.assign(FPSpent.Load(), change)));
		if (typeof InvestStats !== 'undefined') InvestStats.Refresh();
	},


	SeeBar: () => {
		let stock = FH.RessourceStock;
		// no FP at all: the entry may be missing
		if (stock?.strategy_points === undefined && stock?.money === undefined) return;
		let bar = Number(stock.strategy_points) || 0, spent = FPSpent.Bar === null ? 0 : FPSpent.Bar - bar;
		FPSpent.Bar = bar;
		if (spent <= 0 || !FPSpent.Request?.length || FPSpent.Request.some(r => FPSpent.Known.test(r))) return;
		let s = FPSpent.Load(), key = [...new Set(FPSpent.Request)].join(' ');
		s.by[key] = (s.by[key] || 0) + spent;
		FPSpent.Save({ since: s.since, other: s.other + spent, by: s.by });
	},


	TechCost: (tech) => Number(Object.assign({}, tech.researchCost?.resources || tech.cost?.resources, tech.requirements?.resources).strategy_points) || 0,


	SeeResearch: () => {
		let all = Technologies.AllTechnologies, progress = Technologies.UnlockedTechnologies;
		if (!all || !progress) return;
		let techs = {},
			add = list => {
				for (let t of list || []) {
					if (t.id) techs[t.id] = t;
					for (let b of t.branches || []) add(b.nodes);
				}
			},
			id = x => typeof x === 'object' && x ? x.tech_id ?? x.id : x;
		add(Object.values(all));
		let done = new Set([...(progress.unlockedTechnologies || []), ...(progress.unlockedNodes || [])].map(id).filter(x => techs[x])),
			sum = 0, unpriced = 0;
		for (let x of done) {
			let cost = FPSpent.TechCost(techs[x]);
			sum += cost;
			if (!cost) unpriced++;
		}
		// a payment only changes currentSP, the paid costs stay as they were when the tree was opened
		for (let p of Object.values(progress.inProgressTechnologies || {})) {
			if (!done.has(p.tech_id)) sum += Math.max(Number(p.researchCostPaid?.strategy_points) || 0, Number(p.currentSP) || 0);
		}
		// nothing found: more likely another format than no research at all
		if (!sum) return console.warn('[FPSpent] no research costs found');
		FPSpent.Save({ research: sum, researchTime: Date.now(), techs: done.size, unpriced: unpriced });
	},


	/**
	 * Own FP in the levels of the own GBs, null before they are loaded. time = only what was paid until then: levels nobody
	 * saw running have no time and always count.
	 */
	Own: (time = Infinity) => {
		let now = time === Infinity;
		// not loaded yet (a minute after the start): the last known total, else the figure jumped by all own FP (20.12.2026)
		if (typeof GBLevels === 'undefined' || !GBLevels.Timer) return now ? FPSpent.Load().own ?? null : null;
		let own = Object.values(GBLevels.Rows).reduce((sum, r) => sum + (r.done && r.ran && r.time > time ? 0 : r.own), 0);
		// stored without Save: that would draw again
		if (now && own !== FPSpent.Load().own) FH.Storage.setItem(FPSpent.Key, JSON.stringify(Object.assign(FPSpent.Load(), { own: own })));
		return own;
	},


	/**
	 * Start of the tracker, also if it had to start again.
	 */
	Start: (d, bookings) => bookings.reduce((t, o) => o.est ? t : Math.min(t, o.date || t), d.since || Date.now()),


	// FP of everything finished until then
	Booked: (bookings, time) => bookings.reduce((n, o) => n + (o.date <= time ? o.fp : 0), 0),


	/**
	 * FP in GBs that were finished before the tracker started: without paying back, running FP only get less when a
	 * building is finished. Only what no booking explains. rows = recorded states, oldest first.
	 */
	Before: (rows, start, bookings) => {
		let lost = 0, last = 0;
		for (let r of rows) {
			if (r.time >= start) break;
			let paid = r.openFp + FPSpent.Booked(bookings, r.time);
			lost += Math.max(last - paid, 0);
			last = paid;
		}
		return lost;
	},


	/**
	 * Current parts, also kept in Now: { out, before, own, research, other, since, total }
	 */
	Update: async (d, bookings) => {
		let start = FPSpent.Start(d, bookings), rows = [];
		try { rows = await Tracking.db.wealth.where('slot').below(start).sortBy('time'); }
		catch (e) { } // database not open yet
		let s = FPSpent.Load(), sum = list => list.reduce((n, o) => n + (o.fp || 0), 0),
			before = FPSpent.Before(rows, start, bookings),
			now = {
				before: before + sum(bookings.filter(o => o.est)),
				out: sum(bookings) + sum(d.wait || []) + sum(Object.values(d.open)) + before,
				own: FPSpent.Own(), research: s.research, other: s.other, since: s.since
			};
		now.total = now.out + (now.own || 0) + (now.research || 0) + now.other;
		return FPSpent.Now = now;
	},


	/**
	 * Parts for the row of a half hour, unknown ones are left out, also what was finished before the tracker (see Fill).
	 */
	Row: async (d) => {
		let now = await FPSpent.Update(d, await InvestStats.Bookings(d)), row = { spOut: now.out - now.before, spOther: now.other };
		if (now.own !== null) row.spOwn = now.own;
		if (now.research !== null) row.spResearch = now.research;
		return row;
	},


	/**
	 * Adds spent to the recorded states (oldest first). Rows from before this module: derived from the running FP and the
	 * bookings. Research without a value gets the first known one, else the line would jump when the tree is opened.
	 */
	Fill: (rows, d, bookings) => {
		let start = FPSpent.Start(d, bookings), est = bookings.filter(o => o.est), real = bookings.filter(o => !o.est),
			lost = FPSpent.Before(rows, start, bookings), research = FPSpent.Now?.research || 0, next = FPSpent.Now?.total ?? Infinity;
		for (let i = rows.length - 1; i >= 0; i--) {
			let r = rows[i];
			research = r.spResearch ?? research;
			let out = (r.spOut ?? r.openFp + FPSpent.Booked(real, r.time)) + FPSpent.Booked(est, r.time)
				+ (r.time < start ? FPSpent.Before(rows.slice(0, i + 1), start, bookings) : lost);
			// the total never gets less: a list that was not up to date must not stand above later values
			next = r.spent = Math.min(out + (r.spOwn ?? (FPSpent.Own(r.time) || 0)) + research + (r.spOther || 0), next);
		}
		return rows;
	},


	/**
	 * Hover view of the figure (wish of the user, 20.12.2026): one bar per part instead of lines of text. Bars side by side
	 * of the same scale, the value beside them; what is not complete is said below.
	 */
	TipHtml: () => {
		let now = FPSpent.Now, t = (key, values) => FH.helper.str.Replacer(FH.t('Boxes.FPSpent.' + key), values || {}), num = InvestStats.Num,
			esc = FH.HTML.escapeHtml, bars = typeof InvestChart !== 'undefined' ? InvestChart.Bars(InvestChart.Data?.axis) : null;
		if (!now) return `<div class="is-spent-tip">${esc(t('Desc'))}</div>`;
		let parts = [['Out', now.out, '#338ced'], ['Own', now.own, '#0aac23'], ['Research', now.research, '#9887ef'], ['Other', now.other, '#d28e05']],
			max = Math.max(1, ...parts.map(p => p[1] || 0)),
			notes = [now.before ? t('Out') + ' ' + t('Before', { fp: num(now.before) }) : '', now.research === null ? t('Research') + ': ' + t('ResearchMissing') : '',
				t('Other') + ' ' + t('Since', { date: moment(now.since).format('DD.MM.YYYY') }),
				bars ? t('Bars', bars) + (bars.next ? ' ' + t('BarsNext', bars) : '') : ''].filter(Boolean);
		return `<div class="is-spent-tip"><div class="is-spent-head">${esc(t('Desc'))}: <b>≥ ${num(now.total)}</b></div>`
			+ parts.map(([key, value, color]) => `<div class="is-spent-row"><span class="is-spent-name">${esc(t(key))}</span>`
				+ `<span class="is-spent-bar"><i style="width:${((value || 0) / max * 100).toFixed(1)}%;background:${color}"></i></span>`
				+ `<b>${value === null ? '–' : num(value)}</b></div>`).join('')
			+ `<div class="is-spent-notes">${notes.map(esc).join('<br>')}</div></div>`;
	},


	/**
	 * Explanation of the figure with its parts.
	 */
	Title: () => {
		let now = FPSpent.Now, t = (key, values) => FH.helper.str.Replacer(FH.t('Boxes.FPSpent.' + key), values || {}), num = InvestStats.Num,
			line = (key, value) => t(key) + ': ' + (value === null ? '–' : num(value) + ' FP');
		if (!now) return t('Desc');
		return [
			t('Desc'), '',
			line('Out', now.out) + (now.before ? ' ' + t('Before', { fp: num(now.before) }) : ''),
			line('Own', now.own),
			now.research === null ? t('Research') + ': ' + t('ResearchMissing') : line('Research', now.research),
			line('Other', now.other) + ' ' + t('Since', { date: moment(now.since).format('DD.MM.YYYY') })
		].join('\n');
	}
};
