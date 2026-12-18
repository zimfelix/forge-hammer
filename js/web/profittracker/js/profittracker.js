/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: return (%) and net profit per player, derived from the same lists as the investments box.
 * An investment that drops out of the list has been levelled and is booked: reward (Arc bonus included) - own FP.
 * "Safe" ones (own FP >= missing FP) are exact. All others could have been overtaken, so they wait until the game
 * tells the final place (event "building of X reached level Y, you were on place Z") and never count as a guess.
 */

FH.proxy.addHandler('GreatBuildingsService', 'getContributions', (data) => ProfitTracker.Sync(data.responseData, true));
FH.proxy.addHandler('GreatBuildingsService', 'getOtherPlayerOverview', (data) => ProfitTracker.Sync(data.responseData, false));

// final places: live push while playing, or the event list in the town hall
FH.proxy.addWsHandler('OtherPlayerService', 'newEvent', (data) => ProfitTracker.SeeEvents([data.responseData]));
FH.proxy.addHandler('OtherPlayerService', 'getEventsPaginated', (data) => ProfitTracker.SeeEvents(data.responseData?.events));

// first start: take over what the investments box already knows
FH.proxy.addHandler('StartupService', 'getData', () => ProfitTracker.Seed());

let ProfitTracker = {

	Key: 'ProfitTracker',
	DoneLimit: 300,

	/**
	 * { since, open: { key: entry }, wait: [ entry ], done: [ entry ], places: { event: place }, players: { id: { n, fp, rw } } }
	 * entry = { k, p, fp, rw, safe, e, n, l }: key player_entity_level, player, own FP, reward with Arc bonus, city entity id,
	 * building name, level. wait = levelled, final place unknown. done holds the last bookings only, the sums are complete.
	 */
	Load: () => JSON.parse(FH.Storage.getItem(ProfitTracker.Key) || 'null'),
	Save: (d) => FH.Storage.setItem(ProfitTracker.Key, JSON.stringify(d)),
	Empty: () => ({ since: Date.now(), open: {}, wait: [], done: [], places: {}, players: {} }),


	Seed: async () => {
		if (ProfitTracker.Load()) return;
		let d = ProfitTracker.Empty();
		try {
			for (let gb of await IndexDB.db.investhistory.toArray()) {
				d.open[`${gb.playerId}_${gb.entity_id}_${gb.level || 0}`] = {
					p: gb.playerId, fp: gb.currentFp, rw: gb.profit || 0, safe: gb.currentFp >= gb.max_progress - gb.current_progress,
					e: gb.city_entity_id, n: gb.gbname, l: Number(gb.level) || 0
				};
			}
		} catch (e) {
			return; // no data yet, the next list starts the tracker
		}
		if (!ProfitTracker.Load()) ProfitTracker.Save(d);
	},


	Boost: (isGold) => (isGold ? Boosts.Sums.contribution_boost_gold : FH.Main.ArkBonus) || 0,


	Read: (gb) => {
		let isGold = gb.currentTier ? gb.currentTier.value === 'gold' : GreatBuildings.IsGoldTier(gb.city_entity_id, gb.level),
			arc = 1 + ProfitTracker.Boost(isGold) / 100;
		return {
			p: gb.player.player_id,
			fp: gb.forge_points,
			rw: FH.Main.round((gb.reward?.strategy_point_amount || 0) * arc),
			safe: gb.forge_points >= gb.max_progress - (gb.current_progress || 0),
			e: gb.city_entity_id,
			n: gb.name,
			l: Number(gb.level) || 0
		};
	},


	/**
	 * @param list investments from a game response
	 * @param full true = all own investments, false = the buildings of one player
	 */
	Sync: (list, full) => {
		if (!Array.isArray(list)) return;
		let d = ProfitTracker.Load() || ProfitTracker.Empty(),
			playerId = list[0]?.player?.player_id,
			now = {};
		if (!full && (playerId === undefined || playerId === FH.Player.ID)) return;
		// an empty answer while a lot is running is more likely an error than everything levelled at once
		if (full && !list.length && Object.keys(d.open).length >= 5) return;

		for (let gb of list) {
			if (!gb.player || gb.player.player_id === FH.Player.ID || !gb.forge_points) continue;
			now[`${gb.player.player_id}_${gb.entity_id}_${gb.level || 0}`] = ProfitTracker.Read(gb);
		}

		// booked, but still running after all: take the booking back
		d.wait = (d.wait || []).filter(b => !now[b.k]);
		d.done = d.done.filter(b => {
			if (!now[b.k]) return true;
			ProfitTracker.Add(d, b, -1);
			return false;
		});

		for (let k in d.open) {
			let o = d.open[k];
			if (now[k] || (!full && o.p !== playerId)) continue;
			d.wait.push(Object.assign({ k: k }, o));
			delete d.open[k];
		}
		Object.assign(d.open, now);
		ProfitTracker.Settle(d);
	},


	SeeEvents: (events) => {
		if (!Array.isArray(events)) return;
		events = events.filter(e => e?.type === 'great_building_contribution' && e.other_player?.player_id && e.rank);
		if (!events.length) return;

		let d = ProfitTracker.Load() || ProfitTracker.Empty(),
			places = Object.entries(d.places || {});
		for (let e of events) places.push([ProfitTracker.EventKey(e.other_player.player_id, e.great_building_name, e.level), e.rank]);
		d.places = Object.fromEntries(places.slice(-ProfitTracker.DoneLimit));
		ProfitTracker.Settle(d);
	},


	EventKey: (playerId, name, level) => `${playerId}|${name}|${level}`,


	/**
	 * Books everything that is certain: safe ones at once, the others as soon as the final place is known.
	 */
	Settle: (d) => {
		d.wait = (d.wait || []).filter(o => {
			if (!o.safe) {
				let place = d.places?.[ProfitTracker.EventKey(o.p, o.n, o.l + 1)];
				if (!place || !GreatBuildings.Levels[o.e]?.FPCosts[o.l]) return true;
				o.rw = GreatBuildings.GetLevelMaezen(o.e, o.l, ProfitTracker.Boost(GreatBuildings.IsGoldTier(o.e, o.l)))[place - 1] || 0;
			}
			ProfitTracker.Add(d, o, 1);
			d.done.push(o);
			return false;
		}).slice(-ProfitTracker.DoneLimit);
		d.done = d.done.slice(-ProfitTracker.DoneLimit);

		ProfitTracker.Save(d);
		if (typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
	},


	Add: (d, o, sign) => {
		let s = d.players[o.p] = d.players[o.p] || { n: 0, fp: 0, rw: 0 };
		s.n += sign;
		s.fp += sign * o.fp;
		s.rw += sign * o.rw;
	},


	/**
	 * { playerId: { n, fp, profit, openN, openFp, safeFp, openProfit, unsafeN, waitN, waitFp } }; openProfit and safeFp only count safe ones.
	 */
	Stats: () => {
		let d = ProfitTracker.Load() || ProfitTracker.Empty(),
			r = {},
			get = id => r[id] = r[id] || { n: 0, fp: 0, profit: 0, openN: 0, openFp: 0, safeFp: 0, openProfit: 0, unsafeN: 0, waitN: 0, waitFp: 0 };
		for (let id in d.players) {
			let s = d.players[id];
			if (s.n > 0) Object.assign(get(id), { n: s.n, fp: s.fp, profit: s.rw - s.fp });
		}
		for (let o of Object.values(d.open)) {
			let s = get(o.p);
			s.openN++;
			s.openFp += o.fp;
			if (o.safe) {
				s.openProfit += o.rw - o.fp;
				s.safeFp += o.fp;
			}
			else s.unsafeN++;
		}
		for (let o of d.wait || []) {
			let s = get(o.p);
			s.waitN++;
			s.waitFp += o.fp;
		}
		return r;
	},


	/**
	 * All investments at this player since the tracker started: finished, waiting and running.
	 */
	Count: (s) => s ? s.n + s.waitN + s.openN : 0,


	/**
	 * Profit per invested FP in percent (like "%" in the investments box), booked and safe running ones together.
	 */
	Return: (s) => {
		let fp = s ? s.fp + s.safeFp : 0;
		return fp ? (s.profit + s.openProfit) / fp * 100 : null;
	},


	/**
	 * Cells "return %" and "profit ⧗safe running" for the friends compass.
	 */
	Cells: (s) => {
		if (!s) return '<td></td><td></td>';
		let num = n => FH.HTML.Format(n),
			signed = n => (n > 0 ? '+' : '') + num(n),
			title = FH.HTML.escapeHtml(FH.helper.str.Replacer(FH.t('Boxes.ProfitTracker.Tooltip'), {
				n: s.n, fp: num(s.fp), profit: signed(s.profit), waitN: s.waitN, waitFp: num(s.waitFp),
				openN: s.openN, openFp: num(s.openFp), openProfit: signed(s.openProfit), unsafeN: s.unsafeN
			})),
			hasSafe = s.openN > s.unsafeN,
			percent = ProfitTracker.Return(s);
		return `<td class="text-right fc-profit" title="${title}">${percent === null ? '' : signed(Math.round(percent)) + '%'}</td>
			<td class="text-right fc-profit" title="${title}">${s.n ? `<b class="${s.profit < 0 ? 'error' : 'success'}">${signed(s.profit)}</b>` : ''}${hasSafe ? ` <small>⧗${signed(s.openProfit)}</small>` : ''}</td>`;
	}
};
