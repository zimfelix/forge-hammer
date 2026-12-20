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

	Places: 7,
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
		let d = ProfitTracker.Load() || { done: [] }, rows = {};
		if (typeof Tracking !== 'undefined' && Tracking.db) {
			for (let o of await Tracking.db.bookings.where('player').equals(playerId).toArray()) rows[o.key || o.k] = o;
		}
		// the latest ones may not be in the database yet
		for (let o of d.done) if (o.p === playerId) rows[o.k] = o;
		return { list: Object.values(rows), d: d };
	},


	Sum: (list, d) => {
		let cols = Array.from({ length: GBHistory.Places + 1 }, () => ({ n: 0, safe: 0, unsafe: 0, net: 0 })),
			net = { safe: 0, unsafe: 0, all: 0, fp: 0 };
		for (let o of list) {
			let place = GBHistory.Place(o, d), c = cols[place >= 1 && place <= GBHistory.Places ? place - 1 : GBHistory.Places],
				value = (o.rw || 0) - (o.fp || 0);
			c.n++;
			c.net += value;
			net.all += value;
			net.fp += o.fp || 0;
			if (o.safe === true) { c.safe++; net.safe += value; }
			else if (o.safe === false) { c.unsafe++; net.unsafe += value; }
		}
		return { cols, net, n: list.length };
	},


	Html: (s, name) => {
		let t = key => FH.t('Boxes.GBHistory.' + key),
			num = n => n ? FH.HTML.Format(n) : '–',
			signed0 = n => (Math.round(n) > 0 ? '+' : '') + FH.HTML.Format(Math.round(n)),
			// four big figures without labels, the name is in the tooltip (wish of the user, 20.12.2026)
			big = (cls, text, desc) => `<b class="${cls}" title="${FH.HTML.escapeHtml(desc)}">${text}</b>`,
			// the column of unknown places only when there is one
			cols = s.cols[GBHistory.Places].n ? s.cols : s.cols.slice(0, GBHistory.Places),
			head = cols.map((c, i) => `<th${i === GBHistory.Places ? ` title="${FH.HTML.escapeHtml(t('UnknownDesc'))}"` : ''}>${i === GBHistory.Places ? '?' : i + 1}</th>`).join(''),
			row = (cls, label, desc, value) => `<tr class="${cls}"><th title="${FH.HTML.escapeHtml(desc)}">${label}</th>${cols.map(c => `<td>${value(c)}</td>`).join('')}</tr>`;
		return `<div class="gbh" title="">
			<div class="gbh-title">${FH.helper.str.Replacer(t('Title'), { name: FH.HTML.escapeHtml(name || ''), n: s.n })}</div>
			<div class="gbh-big">${big('gbh-all', 'Σ ' + FH.HTML.Format(Math.round(s.net.fp)), t('InvestDesc'))}${big('gbh-safe', signed0(s.net.safe), t('NetSafe'))}${big('gbh-unsafe', signed0(s.net.unsafe), t('NetUnsafe'))}${big('gbh-net', signed0(s.net.all), t('NetAll'))}</div>
			<table class="gbh-table">
				<tr><th></th>${head}</tr>
				${row('gbh-all', t('All'), t('AllDesc'), c => num(c.n))}
				${row('gbh-safe', t('Safe'), t('SafeDesc'), c => num(c.safe))}
				${row('gbh-unsafe', t('Unsafe'), t('UnsafeDesc'), c => num(c.unsafe))}
			</table>
		</div>`;
	},


	/**
	 * After every drawing of the calculator: from the cache at once, otherwise when the bookings are read.
	 */
	Show: () => {
		let gb = FH.Main.CurrentGB, playerId = gb?.Entity?.player_id;
		if (!gb || gb.isPreviousLevel || !playerId || playerId === FH.Player.ID || typeof ProfitTracker === 'undefined') return;
		let d = ProfitTracker.Load(), sig = (d?.done?.length || 0) + '|' + (d?.done?.at(-1)?.k || ''),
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
