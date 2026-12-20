/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: in the GB calculator, below "Remaining FPs to level", where the own finished investments at this player
 * (all of their GBs) ended: places 1-7, how often safe / unsafe at the last look, and the net of each. Only bookings of the
 * profit tracker (tracking DB + the latest ones), nothing new is recorded or requested. A final place is never guessed:
 * unknown ones count under "?". Not for upstream (helps sniping).
 */

FH.HTML.AddCssFile('gbhistory');

let GBHistory = {

	// player id => { sig, html }
	Cache: {},


	/**
	 * Final place of a booking, 0 = unknown. Since 20.12.2026 stored when booked (rf); older ones: the event of the
	 * level-up, a sure place, a reconstructed one (exact from the event list) or the reward that belongs to one place.
	 */
	Place: (o, d) => {
		if (o.rf) return o.rf;
		let event = d?.places?.[ProfitTracker.EventKey(o.p, o.n, (o.l || 0) + 1)], r = event?.r || (typeof event === 'number' ? event : 0);
		if (r) return r;
		if ((o.sure || o.est) && o.r) return o.r;
		if (o.b > 0 && GreatBuildings.Levels?.[o.e]?.FPCosts?.[o.l]) {
			let rewards = GreatBuildings.GetLevelRewards(o.e, o.l) || [];
			if (rewards.indexOf(o.b) >= 0 && rewards.indexOf(o.b) === rewards.lastIndexOf(o.b)) return rewards.indexOf(o.b) + 1;
		}
		return 0;
	},


	Load: async (playerId) => {
		let d = ProfitTracker.Peek() || { done: [] }, rows = {};
		if (typeof Tracking !== 'undefined' && Tracking.db) {
			for (let o of await Tracking.db.bookings.where('player').equals(playerId).toArray()) rows[o.key || o.k] = o;
		}
		// the latest ones may not be in the database yet
		for (let o of d.done) if (o.p === playerId) rows[o.k] = o;
		return { list: Object.values(rows), d: d };
	},


	/**
	 * How an investment ended: safe (safe at the last look), held (unsafe, final place not worse than the last seen one),
	 * passed (unsafe, overtaken but still a reward), out (no reward), unknown (no last place or no safe flag, e.g.
	 * reconstructed ones and those before 19.12.2026). { kind, place, last }
	 */
	Outcome: (o, d) => {
		let place = GBHistory.Place(o, d), last = o.r || 0, kind = 'unknown';
		if (o.safe === true) kind = 'safe';
		else if (o.safe === false) {
			if (!(o.rw > 0)) kind = 'out';
			else if (place && last) kind = place <= last ? 'held' : 'passed';
		}
		return { kind, place, last };
	},


	Sum: (list, d) => {
		let s = { n: list.length, net: 0, safe: { n: 0, net: 0 }, unsafe: { n: 0, net: 0, held: 0, passed: 0, out: 0, unknown: 0 } };
		for (let o of list) {
			let value = (o.rw || 0) - (o.fp || 0), k = GBHistory.Outcome(o, d).kind;
			s.net += value;
			if (k === 'safe') { s.safe.n++; s.safe.net += value; }
			else if (o.safe === false) { s.unsafe.n++; s.unsafe.net += value; s.unsafe[k]++; }
		}
		return s;
	},


	// three lines: safe (green), unsafe with how they ended (yellow), net (blue) (wish of the user, 20.12.2026)
	Html: (s, name) => {
		let t = key => FH.t('Boxes.GBHistory.' + key), esc = FH.HTML.escapeHtml,
			signed0 = n => !Math.round(n) ? '0' : (Math.round(n) > 0 ? '+' : '') + FH.HTML.Format(Math.round(n)),
			u = s.unsafe,
			part = (key, n) => n ? `<span title="${esc(t(key + 'Desc'))}">${t(key)} ${n}</span>` : '';
		return `<div class="gbh">
			<div class="gbh-title">${FH.helper.str.Replacer(t('Title'), { name: esc(name || ''), n: s.n })}</div>
			<div class="gbh-line gbh-safe" title="${esc(t('SafeDesc'))}"><span>${t('Safe')} ${s.safe.n}×</span><b>${signed0(s.safe.net)}</b></div>
			<div class="gbh-line gbh-unsafe" title="${esc(t('UnsafeDesc'))}"><span>${t('Unsafe')} ${u.n}×${u.n ? ':' : ''} ${[part('Held', u.held), part('Passed', u.passed), part('Out', u.out), part('Unknown', u.unknown)].filter(Boolean).join(' · ')}</span><b>${signed0(u.net)}</b></div>
			<div class="gbh-line gbh-net" title="${esc(t('NetAll'))}"><span>${t('Net')} · Σ ${s.n}</span><b>${signed0(s.net)}</b></div>
		</div>`;
	},


	/**
	 * After every drawing of the calculator: from the cache at once, otherwise when the bookings are read.
	 */
	// the three lines in the calculator are off for now (wish of the user, 20.12.2026: "can go for now"), the log 📜 stays
	Lines: false,
	Show: () => {
		if (!GBHistory.Lines) return;
		let gb = FH.Main.CurrentGB, playerId = gb?.Entity?.player_id;
		if (!gb || gb.isPreviousLevel || !playerId || playerId === FH.Player.ID || typeof ProfitTracker === 'undefined') return;
		let d = ProfitTracker.Peek(), sig = (d?.done?.length || 0) + '|' + (d?.done?.at(-1)?.k || ''),
			name = FH.Players.Dict[playerId]?.PlayerName || Calculator.PlayerName,
			put = html => {
				if (FH.Main.CurrentGB?.Entity?.player_id !== playerId) return;
				let $line = $('#OwnPartBoxBody #up-to-level-up').closest('div');
				$('#OwnPartBoxBody .gbh').remove();
				if ($line.length) $line.after(html);
			},
			cached = GBHistory.Cache[playerId];
		if (cached && cached.sig === sig) return put(cached.html);
		GBHistory.Load(playerId).then(({ list, d }) => {
			if (!list.length) return;
			let html = GBHistory.Html(GBHistory.Sum(list, d), name);
			GBHistory.Cache[playerId] = { sig, html };
			put(html);
		}).catch(e => console.warn('[GBHistory]', e));
	}
};


{
	// ShowBody draws the whole body (also on a new bonus or settings), Show only calls it
	let show = Calculator.ShowBody;
	Calculator.ShowBody = (...args) => {
		let res = show(...args);
		try { GBHistory.Show(); } catch (e) { console.warn('[GBHistory]', e); }
		return res;
	};
}


/**
 * Button 📜 in the investments box: log of the GBs finished in the last LogDays (booked and still waiting for the final
 * place), newest first, like the log of the friends compass. Waiting ones ("?") need the event list of the town hall
 * once; they are booked by themselves then (wish of the user, 20.12.2026).
 */
Object.assign(GBHistory, {

	LogDays: 3,

	ToggleLog: (on = !Investment.LogView) => {
		Investment.LogView = on;
		GBHistory.RenderLog();
	},


	/**
	 * Red number on 📜: finished GBs of the log still waiting for their final place ("?"), the event list of the town
	 * hall has to be opened for them (wish of the user, 20.12.2026). Nothing waiting: no number.
	 */
	Badge: () => {
		let $btn = $('#invest-log-toggle');
		if (!$btn.length) return;
		let from = Date.now() - GBHistory.LogDays * 864e5,
			n = (ProfitTracker.Peek()?.wait || []).filter(o => (o.t || 0) > from).length;
		$btn.find('.gbh-badge').remove();
		if (n) $btn.append(`<span class="gbh-badge" title="${FH.HTML.escapeHtml(FH.helper.str.Replacer(FH.t('Boxes.GBHistory.Log.Waiting'), { n: n }))}">${n}</span>`);
	},


	LogRows: async () => {
		let d = ProfitTracker.Peek() || { done: [], wait: [] }, from = Date.now() - GBHistory.LogDays * 864e5, rows = {};
		if (typeof Tracking !== 'undefined' && Tracking.db) {
			for (let o of await Tracking.db.bookings.where('date').above(from).toArray()) rows[o.key || o.k] = o;
		}
		for (let o of d.done) if ((o.d || 0) > from) rows[o.k] = o;
		let wait = (d.wait || []).filter(o => (o.t || 0) > from).map(o => Object.assign({ wait: true }, o));
		return { d, list: Object.values(rows).concat(wait).sort((a, b) => (b.d || b.t || 0) - (a.d || a.t || 0)) };
	},


	RenderLog: () => {
		let $body = $('#InvestmentBody');
		if (!$body.length) return;
		$('#invest-log-toggle').toggleClass('btn-active', !!Investment.LogView);
		$body.toggleClass('log-view', !!Investment.LogView);
		if (!Investment.LogView) return;
		GBHistory.LogRows().then(({ d, list }) => {
			if (!Investment.LogView) return;
			if (!$('#invest-log').length) $('#history-wrapper').after('<div id="invest-log"></div>');
			$('#invest-log').html(GBHistory.LogHtml(list, d));
		}).catch(e => console.warn('[GBHistory]', e));
	},


	LogHtml: (list, d) => {
		let t = (key, vars) => vars ? FH.helper.str.Replacer(FH.t('Boxes.GBHistory.Log.' + key), vars) : FH.t('Boxes.GBHistory.Log.' + key),
			esc = FH.HTML.escapeHtml, num = n => FH.HTML.Format(n || 0),
			waiting = list.filter(o => o.wait).length,
			icon = { safe: '🛡', held: '✅', passed: '⚠', out: '❌', unknown: '' },
			head = `<div class="gbh-log-head"><span>${t('Head', { n: list.length, days: GBHistory.LogDays })}</span>${waiting
				? `<span class="gbh-log-wait">${t('Waiting', { n: waiting })}</span>` : `<span class="gbh-log-ok">✓ ${t('AllBooked')}</span>`}</div>`;
		if (!list.length) return head;
		let rows = list.map(o => {
			let name = FH.Players.Dict?.[o.p]?.PlayerName || o.p,
				out = o.wait ? null : GBHistory.Outcome(o, d),
				profit = (o.rw || 0) - (o.fp || 0),
				place = o.wait ? `${o.r || '?'} → <b>?</b>` : `${out.last && out.last !== out.place ? out.last + ' → ' : ''}${out.place || '?'}`,
				state = o.wait ? `<span title="${esc(t('WaitDesc'))}">?</span>` : `<span title="${esc(FH.t('Boxes.GBHistory.' + ({ safe: 'Safe', held: 'HeldDesc', passed: 'PassedDesc', out: 'OutDesc', unknown: 'UnknownDesc' })[out.kind]))}">${icon[out.kind] || (o.safe === false ? '⧗' : '')}</span>`;
			return `<tr class="${o.wait ? 'gbh-log-waiting' : 'gbh-log-' + out.kind}">
				<td>${moment(o.d || o.t).format('DD.MM. HH:mm')}</td>
				<td class="gbh-log-name">${esc(String(name))}</td>
				<td class="gbh-log-gb" title="${esc(o.n || '')}">${esc(o.n || '')} <small>(${(o.l || 0)}→${(o.l || 0) + 1})</small></td>
				<td class="is-number">${num(o.fp)}</td>
				<td class="text-center">${place}</td>
				<td class="text-center">${state}</td>
				<td class="is-number">${o.wait ? '?' : num(o.rw)}</td>
				<td class="is-number ${o.wait ? '' : profit < 0 ? 'error' : 'success'}">${o.wait ? '' : (profit > 0 ? '+' : '') + num(profit)}</td>
				<td class="is-number">${o.bp !== undefined ? num(o.bp) : '–'}</td>
			</tr>`;
		}).join('');
		return head + `<table class="foe-table slim gbh-log-table"><thead><tr>
			<th>${t('Time')}</th><th>${t('Player')}</th><th>${t('GB')}</th><th class="is-number">${t('Inv')}</th>
			<th class="text-center" title="${esc(t('PlaceDesc'))}">${t('Place')}</th><th class="text-center" title="${esc(t('StateDesc'))}">${t('State')}</th>
			<th class="is-number">${t('Reward')}</th><th class="is-number">${t('Profit')}</th><th class="is-number">BP</th>
		</tr></thead><tbody>${rows}</tbody></table>`;
	}
});

// new bookings (e.g. the event list was opened): the log follows at once while it is shown
{
	let settle = ProfitTracker.Settle;
	ProfitTracker.Settle = (...args) => {
		let res = settle(...args);
		GBHistory.Badge();
		if (Investment.LogView && $('#invest-log').is(':visible')) GBHistory.RenderLog();
		return res;
	};
}
