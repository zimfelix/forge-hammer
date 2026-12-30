/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: return (%) and net profit per player, derived from the same lists as the investments box.
 * An investment that drops out of the list has been levelled and is booked: reward (Arc bonus included) - own FP.
 * "Safe" in that box (own FP >= missing FP) ignores FP a player below already has. A place is certain (sure) when the
 * building was opened and the calculator data shows it, or with half of all FP. All others wait until the game
 * tells the final place (event "building of X reached level Y, you were on place Z") and never count as a guess.
 * The reward is fixed with the contribution boost at the time of the level-up, so a later Arc upgrade changes nothing.
 */

FH.proxy.addHandler('GreatBuildingsService', 'getContributions', (data) => ProfitTracker.Sync(data.responseData, true));
FH.proxy.addHandler('GreatBuildingsService', 'getOtherPlayerOverview', (data) => ProfitTracker.Sync(data.responseData, false));

// building opened or FP paid: the calculator data has the FP of every place (its entity is set a moment later)
FH.proxy.addHandler('GreatBuildingsService', 'all', (data) => {
	if (!['getConstruction', 'getConstructionRanking', 'contributeForgePoints'].includes(data.requestMethod)) return;
	setTimeout(() => ProfitTracker.SeeGB(FH.Main.CurrentGB), 100);
});

// final places: live push while playing, or the event list in the town hall
FH.proxy.addWsHandler('OtherPlayerService', 'newEvent', (data) => ProfitTracker.SeeEvents([data.responseData], true));
FH.proxy.addHandler('OtherPlayerService', 'getEventsPaginated', (data) => ProfitTracker.SeeEvents(data.responseData?.events));

// own contribution boost changed (game start, Arc upgrade): remember since when it applies
FH.proxy.addHandler('BoostService', 'all', () => setTimeout(ProfitTracker.SeeBoost, 1000));
FH.proxy.addHandler('CityMapService', 'reset', () => setTimeout(ProfitTracker.SeeBoost, 1000));

// own GB changed, also levelled by others while playing (push): the boosts module reads the GB boosts only at the start
// and on own payments, so the Arc bonus stayed old until the next reload (20.12.2026). Same signal as My GBs.
{
	let ownGBs = (data) => {
		let gbs = [].concat(data?.responseData || []).filter(x => x?.type === 'greatbuilding' && x.player_id === FH.Player.ID);
		if (!gbs.length || typeof Boosts === 'undefined') return;
		Boosts.InitLB(gbs);
		setTimeout(ProfitTracker.SeeBoost, 1000);
	};
	FH.proxy.addHandler('CityMapService', 'updateEntity', ownGBs);
	FH.proxy.addWsHandler('CityMapService', 'updateEntity', ownGBs);
}

// first start: take over what the investments box already knows
FH.proxy.addHandler('StartupService', 'getData', () => ProfitTracker.Seed());

let ProfitTracker = {

	Key: 'ProfitTracker',
	DoneLimit: 300,

	/**
	 * { since, open: { key: entry }, wait: [ entry ], done: [ entry ], places: { event: { r, t } }, boosts: [ { t, c, g } ], players: { id: { n, fp, rw } } }
	 * entry = { k, p, fp, rw, b, g, t, safe, sure, e, n, l }: key player_entity_level, player, own FP, reward with Arc bonus, city entity id,
	 * building name, level, b = reward without boost, g = gold tier, t = last seen. Booked ones also have a = boost used, d = date.
	 * Since 19.12.2026 also r = own place and bb = blueprints of it without boost as last seen; booked: bp = blueprints with boost,
	 * only if the final place is that place (a sure one always), else unknown. Collected for later, older ones have none.
	 * Since 30.12.2026 also mb = medals of that place without boost and md = booked with boost, same rule as bp.
	 * w = when it was first missing in a list; gone = torn down by its owner before the level-up, nothing came back (30.12.2026).
	 * places = final place and time of the level-up, boosts = own boost (copper, gold) since t. wait = levelled, final place unknown. done holds the last bookings only (older ones: tracking module), the sums are complete.
	 */
	Load: () => JSON.parse(FH.Storage.getItem(ProfitTracker.Key) || 'null'),
	// read only, cached and frozen (ForkPeek, speed 20.12.2026)
	Peek: () => ForkPeek(ProfitTracker.Key),
	Save: (d) => FH.Storage.setItem(ProfitTracker.Key, JSON.stringify(d)),
	Empty: () => ({ since: Date.now(), open: {}, wait: [], done: [], places: {}, boosts: [], players: {} }),


	Seed: async () => {
		if (ProfitTracker.Load()) return;
		let d = ProfitTracker.Empty();
		try {
			for (let gb of await IndexDB.db.investhistory.toArray()) {
				d.open[`${gb.playerId}_${gb.entity_id}_${gb.level || 0}`] = {
					p: gb.playerId, fp: gb.currentFp, rw: gb.profit || 0, safe: gb.currentFp >= gb.max_progress - gb.current_progress, sure: ProfitTracker.IsSure(gb.currentFp, gb.current_progress, gb.max_progress),
					e: gb.city_entity_id, n: gb.gbname, l: Number(gb.level) || 0
				};
			}
		} catch (e) {
			return; // no data yet, the next list starts the tracker
		}
		if (!ProfitTracker.Load()) ProfitTracker.Save(d);
	},


	Boost: (isGold) => (isGold ? Boosts.Sums.contribution_boost_gold : FH.Main.ArkBonus) || 0,


	SeeBoost: () => {
		let d = ProfitTracker.Load();
		if (d && ProfitTracker.LogBoost(d)) ProfitTracker.Save(d);
	},


	LogBoost: (d) => {
		d.boosts = d.boosts || [];
		let now = { t: Date.now(), c: ProfitTracker.Boost(false), g: ProfitTracker.Boost(true) },
			last = d.boosts[d.boosts.length - 1];
		// 0 right after the start only means: not loaded yet
		if (!now.c || (last && last.c === now.c && last.g === now.g)) return false;
		d.boosts.push(now);
		return true;
	},


	/**
	 * Own boost at a point in time; before the first record the oldest known one.
	 */
	BoostAt: (d, time, isGold) => {
		let b = (d.boosts || []).filter(x => x.t <= time).pop() || d.boosts?.[0];
		return b ? (isGold ? b.g : b.c) : ProfitTracker.Boost(isGold);
	},


	/**
	 * Nobody can pass any more, whoever is below: all other FP together (paid and missing) are not more than the own ones.
	 */
	IsSure: (fp, current, max) => fp >= max - current && fp * 2 >= max,


	// blueprints of a place without boost, as the game sends them; null if not known
	Blueprints: (reward, isGold) => typeof Parts !== 'undefined' && reward?.blueprintRewards ? Parts.GetBlueprintReward(reward, isGold ? 'gold' : null) : null,


	Read: (gb) => {
		let isGold = gb.currentTier ? gb.currentTier.value === 'gold' : GreatBuildings.IsGoldTier(gb.city_entity_id, gb.level),
			arc = 1 + ProfitTracker.Boost(isGold) / 100;
		return {
			p: gb.player.player_id,
			fp: gb.forge_points,
			rw: FH.Main.round((gb.reward?.strategy_point_amount || 0) * arc),
			b: gb.reward?.strategy_point_amount || 0,
			r: gb.rank,
			bb: ProfitTracker.Blueprints(gb.reward, isGold),
			mb: gb.reward?.resources?.medals || 0,
			g: isGold,
			t: Date.now(),
			safe: gb.forge_points >= gb.max_progress - (gb.current_progress || 0),
			sure: ProfitTracker.IsSure(gb.forge_points, gb.current_progress || 0, gb.max_progress),
			e: gb.city_entity_id,
			n: gb.name,
			l: Number(gb.level) || 0
		};
	},


	/**
	 * Own place in the opened building, same rule as the "safe" column of the calculator: own FP >= missing FP + FP of the
	 * next player. Once true it stays true, because others can only use up the missing FP.
	 */
	SeeGB: (gb) => {
		let entity = gb?.Entity, list = gb?.Rankings;
		if (!entity || !Array.isArray(list) || gb.isPreviousLevel || !entity.player_id || entity.player_id === FH.Player.ID) return;

		let max = entity.state?.forge_points_for_level_up,
			index = list.findIndex(r => r.player?.player_id === FH.Player.ID),
			own = list[index]?.forge_points || 0;
		if (!max || !own) return;

		let rest = max - list.reduce((sum, r) => sum + (r.forge_points || 0), 0),
			next = list.slice(index + 1).find(r => r.rank !== undefined && r.rank !== -1 && r.forge_points !== undefined)?.forge_points || 0,
			level = Number(entity.level) || 0,
			k = `${entity.player_id}_${entity.id}_${level}`,
			d = ProfitTracker.Load() || ProfitTracker.Empty(),
			before = d.open[k];
		d.open[k] = {
			p: entity.player_id,
			fp: own,
			rw: FH.Main.round((list[index].reward?.strategy_point_amount || 0) * (1 + ProfitTracker.Boost(gb.Tier === 'gold') / 100)),
			b: list[index].reward?.strategy_point_amount || 0,
			r: list[index].rank,
			bb: ProfitTracker.Blueprints(list[index].reward, gb.Tier === 'gold'),
			mb: list[index].reward?.resources?.medals || 0,
			g: gb.Tier === 'gold',
			t: Date.now(),
			safe: own >= rest,
			sure: own >= rest + next,
			e: entity.cityentity_id,
			n: FH.Main.CityEntities?.[entity.cityentity_id]?.name,
			l: level
		};
		// the same as before apart from the time: nothing to save or draw (speed, 20.12.2026)
		let same = (o) => JSON.stringify(Object.assign({}, o, { t: 0 }));
		if (before && same(before) === same(d.open[k])) return;
		ProfitTracker.Save(d);
		if (typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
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
		// when all running ones were last sent: older than the stock = finished ones still count as running (InvestChart.Stale)
		if (full) d.listAt = Date.now();

		for (let gb of list) {
			if (!gb.player || gb.player.player_id === FH.Player.ID || !gb.forge_points) continue;
			now[`${gb.player.player_id}_${gb.entity_id}_${gb.level || 0}`] = ProfitTracker.Read(gb);
		}

		// the list does not know the other places: keep what the opened building has shown
		for (let k in now) if (d.open[k]?.sure) now[k].sure = true;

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
			d.wait.push(Object.assign({ k: k }, o, { w: Date.now() }));
			delete d.open[k];
		}
		if (!full) ProfitTracker.FindGone(d, list, playerId);
		Object.assign(d.open, now);
		ProfitTracker.Settle(d);
	},


	/**
	 * Waiting ones of a player whose complete list of GBs no longer has the building: torn down, there will never be an event
	 * (30.12.2026, wish of the user). The same kind of GB under another id could be the same one: stays waiting.
	 * Old ones without w are left out: their events of 21.-23.12.2026 are lost, they may have been levelled before.
	 */
	FindGone: (d, list, playerId, time = Date.now()) => {
		let found = false;
		for (let o of d.wait || []) {
			if (o.p !== playerId || !o.k || !o.e || (o.t || 0) > time || (!o.w && (o.t || 0) < time - 3 * 864e5)) continue;
			let id = o.k.split('_')[1];
			if (list.some(gb => String(gb.entity_id) === id || gb.city_entity_id === o.e)) continue;
			o.gone = found = true;
			o.w = o.w || time;
		}
		return found;
	},


	/**
	 * The same once at the start with the lists already stored (opengbs), so the list need not be opened again.
	 */
	FindGoneStored: async () => {
		if (typeof OpenGBs === 'undefined' || !ProfitTracker.Peek()?.wait?.length) return;
		let rows = Object.values(await OpenGBs.Load() || {}), d = ProfitTracker.Load(), found = false;
		for (let id of new Set(d.wait.map(o => o.p))) {
			let list = rows.filter(r => r.player === id);
			if (!list.length) continue;
			if (ProfitTracker.FindGone(d, list.map(r => ({ entity_id: r.key.split('_')[1], city_entity_id: r.gb })), id, Math.max(...list.map(r => r.time)))) found = true;
		}
		if (found) ProfitTracker.Settle(d);
	},


	SeeEvents: (events, live) => {
		if (!Array.isArray(events)) return;
		events = events.filter(e => e?.type === 'great_building_contribution' && e.other_player?.player_id && e.rank);
		if (!events.length) return;

		let d = ProfitTracker.Load() || ProfitTracker.Empty(),
			places = Object.entries(d.places || {});
		for (let e of events) {
			let time = live ? Date.now() : +(typeof EventHandler !== 'undefined' && EventHandler.ParseDate(e.date) || 0) || null;
			places.push([ProfitTracker.EventKey(e.other_player.player_id, e.great_building_name, e.level), { r: e.rank, t: time }]);
		}
		// the last ones, and those a booking without bp still needs for its rebuilt blueprints (BPRebuild, 21.12.2026: they are
		// never stored, a dropped place would turn them back into "≥"); not known yet (LoadDone did not run) → drop nothing
		// also those of running and waiting ones: after a week away the list has more than DoneLimit events, the newest are read
		// first and were dropped before the next list could book them (28.12.2026)
		let need = ProfitTracker.NeedPlaces, from = places.length - ProfitTracker.DoneLimit,
			mine = new Set(Object.values(d.open).concat(d.wait || [], d.done.filter(o => o.gone)).map(o => ProfitTracker.EventKey(o.p, o.n, o.l + 1)));
		d.places = Object.fromEntries(need ? places.filter(([k], i) => i >= from || need.has(k) || mine.has(k)) : places);
		ProfitTracker.Settle(d);
		// the finished GBs were drawn before the final place was known here (module order)
		if ($('#invest-news').is(':visible') && ProfitTracker.Finished(d).length) Investment.ShowNews();
	},


	// places with a reward at this level: 5, 7 on gold levels (GreatBuildings.GetLevelRewards); unknown GB: 7, so nothing is guessed
	Paid: (o) => typeof GreatBuildings !== 'undefined' && GreatBuildings.Levels[o.e]?.FPCosts?.[o.l] ? (GreatBuildings.IsGoldTier(o.e, o.l) ? 7 : 5) : 7,


	EventKey: (playerId, name, level) => `${playerId}|${name}|${level}`,


	/**
	 * Result of a finished one (reward, blueprints, final place, time) written into it; false = not certain yet.
	 */
	Resolve: (d, o) => {
		let event = d.places?.[ProfitTracker.EventKey(o.p, o.n, o.l + 1)],
			place = event?.r || event, // a plain number in the first version
			boost = ProfitTracker.BoostAt(d, event?.t || Date.now(), o.g);
		// torn down: own FP lost, no final place. b stays, an event read later still books the real result (Settle)
		if (o.gone && !place) {
			Object.assign(o, { a: boost, rw: 0, bp: 0, d: o.w || Date.now() });
			return true;
		}
		delete o.gone;
		if (!o.sure) {
			if (!place || !GreatBuildings.Levels[o.e]?.FPCosts[o.l]) return false;
			o.b = GreatBuildings.GetLevelRewards(o.e, o.l)[place - 1] || 0;
		}
		else if (!event?.t && o.t && ProfitTracker.BoostAt(d, o.t, o.g) !== boost) return false;

		if (o.b !== undefined) {
			o.a = boost;
			o.rw = FH.Main.round(o.b * (1 + boost / 100));
		}
		// blueprints only where the place is known to be the one they were read for
		if (typeof o.bb === 'number' && (o.sure || (place && place === o.r))) o.bp = FH.Main.round(o.bb * (1 + boost / 100));
		// medals the same way, for the reward tooltip of the finished GBs (30.12.2026)
		if (typeof o.mb === 'number' && (o.sure || (place && place === o.r))) o.md = FH.Main.round(o.mb * (1 + boost / 100));
		// a final place without any reward gives no blueprints for sure (20.12.2026: overtaken to place 6 stayed "–")
		else if (place && place > ProfitTracker.Paid(o)) o.bp = 0;
		// final place, for the places table in the calculator (gbhistory, 20.12.2026); unknown stays unknown
		if (place) o.rf = place;
		else if (o.sure && o.r) o.rf = o.r;
		o.d = event?.t || Date.now();
		return true;
	},


	/**
	 * Finished ones the list of the town hall has not dropped yet: the event already told the final place, booked is only
	 * with the next full list. Copies with their result for the log and the finished GBs (21.12.2026: they showed "?" and
	 * were missing in the log). Never stored: the charts count them as running until that list (InvestChart.Rebuild).
	 */
	Finished: (d) => Object.entries(d?.open || {}).filter(([k, o]) => d.places?.[ProfitTracker.EventKey(o.p, o.n, o.l + 1)])
		.map(([k, o]) => Object.assign({ k: k }, o)).filter(o => ProfitTracker.Resolve(d, o)),


	/**
	 * Books everything that is certain: sure ones at once, the others as soon as the final place is known.
	 * The boost is the one at the level-up. Without a known time a sure one is only booked if the boost has not changed
	 * since it was last seen, otherwise it waits for the event as well.
	 */
	Settle: (d) => {
		ProfitTracker.LogBoost(d);
		// first version (18.12.2026) booked "safe" ones without knowing the final place
		d.done = d.done.filter(o => {
			if (!o.safe || o.sure !== undefined) return true;
			ProfitTracker.Add(d, o, -1);
			d.wait.push(Object.assign(o, { sure: false }));
			return false;
		});

		// booked as torn down, but it was levelled before that: the event read later has the real result
		d.done = d.done.filter(o => {
			if (!o.gone || !d.places?.[ProfitTracker.EventKey(o.p, o.n, o.l + 1)]) return true;
			ProfitTracker.Add(d, o, -1);
			delete o.gone;
			delete o.bp;
			d.wait.push(o);
			return false;
		});

		// the same for bookings made before (once, cheap): final place known, beyond the paid places, no blueprints
		for (let o of d.done) if (o.bp == null && o.rf && o.rf > ProfitTracker.Paid(o)) o.bp = 0;

		// a safe one is booked before its event was read: the event corrects the time, never the amounts (28.12.2026). Not for
		// minutes: the live event has the exact time, the event list only the minute
		for (let o of d.done) {
			let time = d.places?.[ProfitTracker.EventKey(o.p, o.n, o.l + 1)]?.t;
			if (time && Math.abs(time - (o.d || 0)) > 300000) o.d = time;
		}

		d.wait = (d.wait || []).filter(o => {
			if (!ProfitTracker.Resolve(d, o)) return true;
			ProfitTracker.Add(d, o, 1);
			d.done.push(o);
			return false;
		});

		// nothing changed (most lists of a player): no saving, nothing drawn again (speed, 20.12.2026: every list of a player
		// drew the friends compass and the statistics anew)
		let json = JSON.stringify(d);
		if (json === FH.Storage.getItem(ProfitTracker.Key)) return;
		FH.Storage.setItem(ProfitTracker.Key, json);
		// only the time a running one was last seen (t) changed: saved, but nothing drawn again (21.12.2026, perfprobe: every
		// friend with an own investment rebuilt the statistics, ~2.8 s of long tasks per minute). No view shows t of a running one
		let view = JSON.stringify(d, (k, v) => k === 't' || k === 'listAt' ? undefined : v);
		if (view === ProfitTracker.ViewSig) return;
		ProfitTracker.ViewSig = view;
		if (typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
		if (typeof InvestStats !== 'undefined') InvestStats.Refresh();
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
	// finished ones only (booked + waiting for the final place), not the running ones; all of them since the first
	// booking of the database, also the reconstructed ones (Done), else since the tracker started (wish of the user, 20.12.2026)
	Count: (s, id) => (id !== undefined && ProfitTracker.Done?.[id] !== undefined ? ProfitTracker.Done[id] : s ? s.n : 0) + (s ? s.waitN : 0),


	/**
	 * Finished investments per player from the bookings of the tracking database and the tracker ({ id: count }, c = several
	 * in one booking). Taken back ones are running again. Loaded when the compass shows the column.
	 */
	Done: null,
	// blueprints per player from the booked investments (wish of the user, 21.12.2026): { id: { b, g, pb, pg, miss, re, mb, mg, mpb, mpg } },
	// b/g = bronze/gold, pb/pg = of the special GBs (◆, Investment.GetSpecial), miss = bookings without an exact number, m* = of them per column (≥, lower bound counted)
	BP: null,
	// event keys of the final places that bookings without bp need (set by LoadDone, null before), kept by SeeEvents
	NeedPlaces: null,
	// the ◆ column shows bronze or gold of the special GBs, switched next to the search of the compass (21.12.2026)
	LoadDone: async () => {
		if (typeof Tracking === 'undefined' || !Tracking.db) return;
		// only when something changed (perfprobe 21.12.2026: every drawing of the compass read and summed everything again,
		// 1.4 s of long tasks in 4 min): same stored tracker and same number of bookings → the sums are still right
		// only what the sums depend on: the stored tracker changes with every list of a player (t = last seen), so the whole of
		// it would count again nearly every time (second perfprobe, 21.12.2026). Bookings (count, last one, numbers known),
		// the open and waiting ones (left out) and the ◆ choice
		let d = ProfitTracker.Peek() || ProfitTracker.Empty(), count;
		try { count = await Tracking.db.bookings.count(); }
		catch (e) { return console.warn('[ProfitTracker]', e); }
		let raw = [count, d.done.length, d.done.at(-1)?.k, d.done.filter(o => typeof o.bp === 'number').length,
			Object.keys(d.open).length, (d.wait || []).length, Object.keys(d.places || {}).at(-1), FH.Storage.getItem('InvestmentSpecial')].join('|');
		if (raw === ProfitTracker.DoneRaw && ProfitTracker.BP) return;
		let all = {}, out = {};
		try { for (let o of await Tracking.db.bookings.toArray()) all[o.key] = o; }
		catch (e) { return console.warn('[ProfitTracker]', e); }
		ProfitTracker.DoneRaw = raw;
		for (let o of d.done) if (o.k) all[o.k] = Object.assign({ player: o.p }, o);
		for (let k of Object.keys(d.open).concat((d.wait || []).map(o => o.k))) delete all[k];
		let bp = {}, need = new Set(), table = ProfitTracker.BPTable(Object.values(all).concat(Object.values(d.open), d.wait || []));
		for (let o of Object.values(all)) {
			let id = o.player ?? o.p;
			if (id === undefined || id === null) continue;
			out[id] = (out[id] || 0) + (o.c || 1);
			let s = bp[id] ||= { b: 0, g: 0, pb: 0, pg: 0, miss: 0, re: 0, mb: 0, mg: 0, mpb: 0, mpg: 0 },
				special = typeof Investment !== 'undefined' && Investment.IsSpecialGB?.(o.e, o.n),
				v = o.bp;
			if (typeof v !== 'number') {
				// its final place must stay in places (SeeEvents)
				if (!o.rf && o.l !== undefined) need.add(ProfitTracker.EventKey(id, o.n, o.l + 1));
				v = ProfitTracker.BPRebuild(o, d, table);
				if (v === null) {
					// "≥" only in the columns of this booking, with the safe lower bound (wish of the user, 21.12.2026)
					v = ProfitTracker.BPRebuild(o, d, table, true);
					s.miss++;
					s[o.g ? 'mg' : 'mb']++;
					if (special) s[o.g ? 'mpg' : 'mpb']++;
				}
				else s.re++;
			}
			if (o.g) { s.g += v; if (special) s.pg += v; }
			else { s.b += v; if (special) s.pb += v; }
		}
		ProfitTracker.NeedPlaces = need;
		let changed = JSON.stringify([out, bp]) !== JSON.stringify([ProfitTracker.Done, ProfitTracker.BP]);
		ProfitTracker.Done = out;
		ProfitTracker.BP = bp;
		if (changed && typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
	},


	/**
	 * Blueprints of a place as the game sent them (bb, without boost), by gold, place and level: { 'g|r': { level: bb } }.
	 * They depend only on these three, not on the building (21.12.2026: 1017 readings without a contradiction).
	 */
	BPTable: (list) => {
		let t = {};
		for (let o of list) {
			if (typeof o?.bb !== 'number' || !o.r || o.r < 1 || o.l === undefined) continue;
			(t[`${!!o.g}|${o.r}`] ||= {})[o.l] = o.bb;
		}
		return t;
	},


	/**
	 * Blueprints of a booking without bp (wish of the user, 21.12.2026: rebuilt from the event history): final place from
	 * the event (GBHistory.Place), blueprints of that place from the readings of the same place and kind. Exact only when
	 * the next readings below and above the level give the same number (they never fall with the level; tested leaving
	 * each level out: 383 right, 0 wrong), else null and the "≥" stays. Beyond the paid places 0. Never stored.
	 * floor: instead of null the safe lower bound (21.12.2026, wish of the user): the reading below the level with the boost,
	 * 0 without a final place or a reading below; counted with "≥", nothing estimated.
	 */
	BPRebuild: (o, d, table, floor) => {
		let r = typeof GBHistory !== 'undefined' ? GBHistory.Place(o, d) : (o.rf || 0),
			none = floor ? 0 : null;
		if (!r || o.l === undefined) return none;
		if (r > ProfitTracker.Paid(o)) return 0;
		let m = table[`${!!o.g}|${r}`];
		if (!m) return none;
		let lo = null, hi = null;
		for (let l of Object.keys(m).map(Number)) {
			if (l <= o.l && (lo === null || l > lo)) lo = l;
			if (l >= o.l && (hi === null || l < hi)) hi = l;
		}
		if (lo === null) return none;
		if (!floor && (hi === null || m[lo] !== m[hi])) return null;
		let boost = typeof o.a === 'number' ? o.a : ProfitTracker.BoostAt(d, o.d || o.date || Date.now(), o.g);
		return FH.Main.round(m[lo] * (1 + boost / 100));
	},


	/**
	 * All own FP paid into this player's buildings since the tracker started: finished, waiting and running.
	 */
	Stake: (s) => s ? s.fp + s.waitFp + s.openFp : 0,


	/**
	 * Profit per invested FP in percent: booked ones, as long as there are none the expected value of the running ones.
	 */
	Return: (s) => {
		if (!s) return null;
		if (s.fp) return s.profit / s.fp * 100;
		return s.safeFp ? s.openProfit / s.safeFp * 100 : null;
	},


	/**
	 * Cells "stake", "return %", "profit" (booked) and "⧗" (running safe ones) for the friends compass.
	 */
	Cells: (s) => {
		if (!s) return '<td></td><td></td><td></td><td></td>';
		let num = n => n === 0 ? '0' : FH.HTML.Format(n),
			signed = n => (n > 0 ? '+' : '') + num(n),
			line = (key, values) => FH.helper.str.Replacer(FH.t('Boxes.ProfitTracker.Tip.' + key), values),
			title = FH.HTML.escapeHtml([
				s.n ? line('Done', { n: s.n, fp: num(s.fp), profit: signed(s.profit) }) : '',
				s.openN ? line('Open', { n: s.openN, fp: num(s.openFp), profit: signed(s.openProfit) }) + (s.unsafeN ? line('Unsafe', { n: s.unsafeN }) : '') : '',
				s.waitN ? line('Wait', { n: s.waitN, fp: num(s.waitFp) }) : ''
			].filter(Boolean).join('\n')),
			percent = ProfitTracker.Return(s),
			// compact like the points (wish of the user, 21.12.2026): 12.3K, the head says "%", the running profit only in the tooltip
			k = n => !Math.round(n) ? '0' : Math.abs(n) >= 1000 ? (n > 0 ? '+' : '') + FriendsCompass.ShortNumber(n) : signed(Math.round(n)),
			cell = (text, cls = 'text-right') => `<td class="${cls} fc-profit" title="${title}"><small>${text}</small></td>`;
		let stake = ProfitTracker.Stake(s);
		// shortest: whole K (wish of the user, 21.12.2026), the exact value in the tooltip
		// ⧗ = profit of the running safe ones, already fixed (wish of the user, 21.12.2026: what is in it right now decides
		// whether a snipe friend is worth the place; Σ counts the running FP, % and profit only the finished ones)
		return cell(!stake ? '0' : stake >= 1000 ? Math.round(stake / 1000) + 'K' : String(stake))
			+ cell(percent === null ? '' : (s.fp ? '' : '⧗') + k(percent))
			+ cell(s.n ? k(s.profit) : '', 'text-right fc-gain')
			+ cell(s.safeFp ? k(s.openProfit) : '', 'text-right fc-run');
	},


	/**
	 * Blueprints of the booked investments of a player: bronze, gold, special GBs (◆) as "bronze·gold". "≥" when bookings
	 * without a number are among them (before 19.12.2026 or final place unknown). Nothing is estimated.
	 */
	/**
	 * BP columns of the friends compass that are switched on (settings): bronze, gold, ◆ bronze, ◆ gold (21.12.2026:
	 * two ◆ columns instead of the switch Br/Au, text in the colour of the kind).
	 */
	BPCols: () => [
		{ key: 'bpBronze', sort: 'bpb', v: 'b', cls: 'fc-bp' },
		{ key: 'bpGold', sort: 'bpg', v: 'g', cls: 'fc-bp fc-bp-g' },
		{ key: 'bpSpecBronze', sort: 'bppb', v: 'pb', cls: 'fc-bp fc-bp-prio', special: true },
		{ key: 'bpSpecGold', sort: 'bppg', v: 'pg', cls: 'fc-bp fc-bp-prio fc-bp-g', special: true }
	].filter(c => typeof FriendsCompass === 'undefined' || FriendsCompass.GetSetting(c.key)),


	BPCells: (id) => {
		let s = ProfitTracker.BP?.[id], cols = ProfitTracker.BPCols();
		if (!s) return cols.map(c => `<td class="${c.cls}"></td>`).join('');
		// "≥" per column: only where a booking of that kind has no exact number (21.12.2026)
		let ge = v => s['m' + v] ? '≥' : '',
			// the cell without "≥" (wish of the user, 21.12.2026: the compass only ranks friends, the lower bound is near enough);
			// the tooltip keeps "≥" and the number of bookings without an exact number, nothing of it is stored
			n = v => s[v] ? FriendsCompass.ShortNumber(s[v]) : '',
			f = v => ge(v) + FH.HTML.Format(s[v]),
			tip = FH.HTML.escapeHtml(FH.helper.str.Replacer(FH.t('Boxes.ProfitTracker.BP.Tip'), { b: f('b'), g: f('g'), pb: f('pb'), pg: f('pg') })
				+ (s.re ? '\n' + FH.helper.str.Replacer(FH.t('Boxes.ProfitTracker.BP.Rebuilt'), { n: s.re }) : '')
				+ (s.miss ? '\n' + FH.helper.str.Replacer(FH.t('Boxes.ProfitTracker.BP.Miss'), { n: s.miss }) : ''));
		return cols.map(c => `<td class="${c.cls}" title="${tip}"><small>${n(c.v)}</small></td>`).join('');
	}
};
