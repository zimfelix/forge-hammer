/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: log 📜 of the own finished investments in the investments box, how each ended (final place, safe / unsafe
 * at the last look). Only bookings of the profit tracker (tracking DB + the latest ones), nothing new is recorded or
 * requested. A final place is never guessed: unknown ones show "?". Not for upstream (helps sniping). The lines in the
 * GB calculator were removed on 21.12.2026 (wish of the user).
 */

let GBHistory = {

	/**
	 * Final place of a booking, 0 = unknown. Since 20.12.2026 stored when booked (rf); older ones: the event of the
	 * level-up, a sure place, a reconstructed one (exact from the event list) or the reward that belongs to one place.
	 */
	Place: (o, d) => {
		if (o.gone) return 0;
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


	/**
	 * How an investment ended: safe (safe at the last look), held (unsafe, final place not worse than the last seen one),
	 * passed (unsafe, overtaken but still a reward), out (no reward), unknown (no last place or no safe flag, e.g.
	 * reconstructed ones and those before 19.12.2026), gone (torn down before the level-up). { kind, place, last }
	 */
	Outcome: (o, d) => {
		let place = GBHistory.Place(o, d), last = o.r || 0, kind = 'unknown';
		if (o.gone) kind = 'gone';
		else if (o.safe === true) kind = 'safe';
		else if (o.safe === false) {
			if (!(o.rw > 0)) kind = 'out';
			else if (place && last) kind = place <= last ? 'held' : 'passed';
		}
		return { kind, place, last };
	}
};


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
			wait = (ProfitTracker.Peek()?.wait || []).filter(o => (o.t || 0) > from), n = wait.length;
		$btn.find('.gbh-badge').remove();
		if (n) $btn.append(`<span class="gbh-badge" title="${FH.HTML.escapeHtml(FH.helper.str.Replacer(FH.t('Boxes.GBHistory.Log.Waiting'), { n: n }) + '\n' + GBHistory.WaitLines(wait).join('\n'))}">${n}</span>`);
	},


	/**
	 * Which ones are waiting and between which times to look in the event list: last seen running – first missing (wish of
	 * the user, 30.12.2026). The newest ones, the rest as a number.
	 */
	WaitMax: 5,
	WaitLines: (wait) => {
		let lines = wait.slice().sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, GBHistory.WaitMax).map(o => {
			let from = moment(o.t), to = o.w ? moment(o.w) : null,
				time = to ? `${from.format('DD.MM. HH:mm')} – ${to.format(to.isSame(from, 'day') ? 'HH:mm' : 'DD.MM. HH:mm')}`
					: FH.helper.str.Replacer(FH.t('Boxes.GBHistory.Log.After'), { time: from.format('DD.MM. HH:mm') });
			return `${FH.Players.Dict?.[o.p]?.PlayerName || o.p} · ${o.n || '?'} (${o.l || 0}→${(o.l || 0) + 1}) · ${time}`;
		});
		if (wait.length > lines.length) lines.push(`+${wait.length - lines.length}`);
		return lines;
	},


	LogRows: async () => {
		let d = ProfitTracker.Peek() || { done: [], wait: [] }, from = Date.now() - GBHistory.LogDays * 864e5, rows = {};
		if (typeof Tracking !== 'undefined' && Tracking.db) {
			for (let o of await Tracking.db.bookings.where('date').above(from).toArray()) rows[o.key || o.k] = o;
		}
		// finished by the event, not booked yet; a booking of the same one replaces it
		for (let o of ProfitTracker.Finished(d).concat(d.done)) if ((o.d || 0) > from) rows[o.k] = o;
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
			wait = list.filter(o => o.wait), waiting = wait.length,
			icon = { safe: '🛡', held: '✅', passed: '⚠', out: '❌', gone: '🏚', unknown: '' },
			head = `<div class="gbh-log-head"><span>${t('Head', { n: list.length, days: GBHistory.LogDays })}</span>${waiting
				? `<span class="gbh-log-wait">${t('Waiting', { n: waiting })}</span>` : `<span class="gbh-log-ok">✓ ${t('AllBooked')}</span>`}</div>`
				+ (waiting ? `<div class="gbh-log-which" title="${esc(t('WhichDesc'))}">${GBHistory.WaitLines(wait).map(l => `<div>${esc(l)}</div>`).join('')}</div>` : '');
		if (!list.length) return head;
		let rows = list.map(o => {
			let name = FH.Players.Dict?.[o.p]?.PlayerName || o.p,
				out = o.wait ? null : GBHistory.Outcome(o, d),
				profit = (o.rw || 0) - (o.fp || 0),
				place = o.wait ? `${o.r || '?'} → <b>?</b>` : `${out.last && out.last !== out.place ? out.last + ' → ' : ''}${out.place || (o.gone ? '–' : '?')}`,
				state = o.wait ? `<span title="${esc(t('WaitDesc'))}">?</span>` : `<span title="${esc(FH.t('Boxes.GBHistory.' + ({ safe: 'Safe', held: 'HeldDesc', passed: 'PassedDesc', out: 'OutDesc', gone: 'GoneDesc', unknown: 'UnknownDesc' })[out.kind]))}">${icon[out.kind] || (o.safe === false ? '⧗' : '')}</span>`;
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
