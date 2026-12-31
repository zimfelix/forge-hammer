/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: players who do not want to be sniped (wish of the user, 31.12.2026). Set by hand with a click on the empty
 * column right of the category, in the investments or in the friends compass, and shown in the sign of the GB calculator
 * (OpenGBs.Sign). Belongs to the player, not to a GB, and is kept apart from the friends list: also for guild members,
 * neighbours and removed friends. Changes at these players are ticked off by themselves in the investments
 * (Investment.AutoSeen, TickNoSnipe), else it is only a sign: nothing is hidden. Not for upstream (helps sniping).
 */

FH.HTML.AddCssFile('nosnipe');

let NoSnipe = {

	// { playerId: time of the mark }
	Key: 'NoSnipe',

	Has: (id) => !!ForkPeek(NoSnipe.Key)?.[id],

	Title: (on) => FH.t('Boxes.NoSnipe.' + (on ? 'On' : 'Off')),

	/**
	 * Sign of a player, empty as long as he is not marked; a click on it switches.
	 */
	Mark: (id) => {
		let on = NoSnipe.Has(id);
		return `<span class="nosnipe${on ? ' on' : ''}" data-nosnipe="${id}" title="${FH.HTML.escapeHtml(NoSnipe.Title(on))}"></span>`;
	},

	Cell: (id) => `<td class="is-number text-center nosnipe-cell" data-number="${NoSnipe.Has(id) ? 1 : 0}">${NoSnipe.Mark(id)}</td>`,

	Toggle: (id) => {
		let all = JSON.parse(FH.Storage.getItem(NoSnipe.Key) || 'null') || {};
		if (all[id]) delete all[id];
		else all[id] = Date.now();
		FH.Storage.setItem(NoSnipe.Key, JSON.stringify(all));
		NoSnipe.Refresh(id);
	},

	/**
	 * Every sign of this player on the screen (all his GBs, compass, finished GBs) without drawing a box again.
	 */
	Refresh: (id) => {
		let on = NoSnipe.Has(id);
		for (let el of document.querySelectorAll(`[data-nosnipe="${id}"]`)) {
			el.classList.toggle('on', on);
			el.title = NoSnipe.Title(on);
			let cell = el.closest('td.nosnipe-cell');
			if (cell) cell.dataset.number = on ? 1 : 0;
		}
		if (typeof OpenGBs !== 'undefined') OpenGBs.Sign();
		// what is new there right now is ticked off at once; the finished GBs read the sign themselves
		if (typeof Investment !== 'undefined') {
			if (on) Investment.TickNoSnipe(Investment.ShownStates());
			Investment.RefreshLook();
		}
	}
};

// while capturing: the rows have clicks of their own (points of the friend, note), they must not react
document.addEventListener('click', (e) => {
	let el = e.target.closest?.('[data-nosnipe]');
	if (!el) return;
	e.stopPropagation();
	e.preventDefault();
	NoSnipe.Toggle(el.dataset.nosnipe);
}, true);
