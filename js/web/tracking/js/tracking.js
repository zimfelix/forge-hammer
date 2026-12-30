/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: history that is never shortened, for later charts. Own database ForgeHammerDB_Tracking_<player>:
 *  - friends:  every entry of the friends compass log
 *  - bookings: every investment booked by the profit tracker
 *  - scores:   points of every friend and the own city, one row per player and day
 *  - levels:   contributors per level of the own GBs (written by the gblevels module)
 *  - progress: level and paid FP of the own GBs over time (written by the gblevels module)
 *  - wealth:   free FP, running investments and their safe profit, one row per half hour (the Σ of the investments box),
 *              number of all (openN), number and FP of the safe ones (openSafeN, openSafeFp),
 *              what the Arc boost adds to the safe ones (openSafeArc, since 30.12.2026),
 *              and the part of each with stakes of 1-10 FP (same names with Small)
 *              and all FP ever spent by part (spOut, spOwn, spResearch, spOther, see fpspent)
 *  - daily:    one row per day with the latest totals (investments, profit, FP, friends)
 *  - own:      own points, won battles and era, one row per half hour (since 19.12.2026)
 *  - blueprints: every answer of the BlueprintService as it came (since 19.12.2026), evaluated later
 *  - othergbs: latest state of every GB of other players whose GB list was opened, also without own FP (since
 *              20.12.2026, opengbs module); othergbslog: one row when a GB is new, levels or reaches MAX
 *  - goodsflow: every change of a good with where it came from (since 20.12.2026): the stock the game sends, minus the
 *              last one, the source from the requests of the same answer (trade, battle, quest, made, research, other)
 *  - online:   time played per hour (since 30.12.2026, written by the online module)
 * Only copies what the other modules already know, nothing is requested. Goods and units per hour and day are recorded by
 * the stats module (statsTreasurePlayerH/D, all resources); their automatic deletion is switched off here unless the user has chosen a period.
 */

FH.proxy.addHandler('StartupService', 'getData', () => setTimeout(Tracking.Init, 5000));

// blueprints come per great building; the form is not known well yet, so the answer is kept as it came
FH.proxy.addHandler('BlueprintService', 'all', (data, postData) => {
	if (!data?.responseData) return;
	let request = (Array.isArray(postData) ? postData : []).find(p => p?.requestClass === 'BlueprintService' && p.requestMethod === data.requestMethod)?.requestData;
	// unlocked levels of the GB when the stock was seen: an unlock sends no blueprint answer, so the evaluation takes the
	// pieces of a later unlock off by itself (20.12.2026)
	let d = data.responseData, gb = d.cityentity_id || d.blueprints?.buildingId || d.building_id || d.cityEntityId,
		max = null;
	try { if (gb && typeof GBLevels !== 'undefined' && FH.Main.CityMapData) max = GBLevels.State(GBLevels.Entity(gb)).max; }
	catch (e) { max = null; }
	Tracking.Blueprints.push({ time: Date.now(), method: data.requestMethod, request: request ?? null, data: d, max: max ?? null });
	if (Tracking.db) Tracking.SyncBlueprints().catch(e => console.warn('[Tracking]', e));
});

// goods: every new stock the game sends, the source from the requests that came with it (20.12.2026)
FH.proxy.addHandler('ResourceService', 'getPlayerResources', (data, postData) => Tracking.SeeGoods(data.responseData?.resources, postData));
FH.proxy.addHandler('ResourceService', 'getPlayerResourceBag', (data, postData) => {
	if (data.responseData?.type?.value && data.responseData.type.value !== 'PlayerMain') return;
	Tracking.SeeGoods(data.responseData?.resources?.resources || data.responseData?.resources, postData);
});

// someone accepted a trade of the user (live push): the goods come with the next stock, booked there as trade (20.12.2026)
FH.proxy.addWsHandler('OtherPlayerService', 'newEvent', (data) => {
	let ev = data.responseData;
	if (ev?.type === 'trade_accepted' && ev.need?.good_id) Tracking.PendingTrades.push({ id: ev.id ?? ev.eventid ?? null, need: ev.need, offer: ev.offer, time: Date.now() });
});

let Tracking = {

	db: null,
	// entries the modules keep for their own view, older ones are only in the database
	KeepLog: 500,
	KeepDone: 300,
	WealthEvery: 30 * 60000,
	// answers of the BlueprintService not in the database yet
	Blueprints: [],
	/**
	 * The time before the recording, only for the user of this fork: data/own-before.json, a local file that is never
	 * published (v2, 21.12.2026: before, every installation got these rows). Without it nothing is reconstructed.
	 *   own        points and won battles [time, points, battles], told by the user and read from ForgeDB once
	 *   goodsMade  goods produced on the first two days { time, good, change }, told by the user
	 */
	Before: null,
	LoadBefore: async () => fetch(FH.extUrl + 'js/web/tracking/data/own-before.json').then(r => r.ok ? r.json() : null)
		.then(b => b?.own?.length ? b : null).catch(() => null),
	OwnStep: 4 * 3600000,
	// time played before it was measured, also a local file that is never published: [[hour, ms, rough]]
	LoadOnline: async () => fetch(FH.extUrl + 'js/web/tracking/data/online-before.json').then(r => r.ok ? r.json() : null).catch(() => null),


	Init: async () => {
		if (Tracking.db || !FH.Player?.ID) return;
		// before the database is there: everything drawn from it already knows whether there is a time before
		let before = await Tracking.LoadBefore();
		if (Tracking.db) return;
		Tracking.Before = before;
		let db = Tracking.db = new Dexie('ForgeHammerDB_Tracking_' + FH.Player.ID);
		db.version(1).stores({
			friends: 'key,date,type,player',
			bookings: 'key,date,player',
			daily: 'date'
		});
		db.version(2).stores({
			scores: '[player+date],player,date'
		});
		db.version(3).stores({
			levels: '[gb+level],gb'
		});
		db.version(4).stores({
			progress: '[gb+time],time'
		});
		db.version(5).stores({
			wealth: 'slot'
		});
		db.version(6).stores({
			own: 'slot',
			blueprints: '[method+time],time'
		});
		db.version(7).stores({
			goods: 'key,time,good'
		});
		db.version(8).stores({
			goodsflow: 'key,time,good,src'
		});
		// GB lists of other players, also the GBs without own FP (opengbs module, 20.12.2026)
		db.version(9).stores({
			othergbs: 'key,player,time',
			othergbslog: '[key+time],time,player'
		});
		// time played per hour (module online, 30.12.2026)
		db.version(10).stores({
			online: 'slot'
		});
		if (typeof OnlineTime !== 'undefined') Tracking.LoadOnline().then(OnlineTime.Load);
		Tracking.KeepStats();
		// the compass may be open before the database (box layout reopens it right after the start): its BP and done
		// investments follow now, drawn only when they changed (bug 21.12.2026: BP only after sorting)
		if (typeof ProfitTracker !== 'undefined') {
			ProfitTracker.LoadDone();
			ProfitTracker.FindGoneStored().catch(e => console.warn('[ProfitTracker]', e));
		}
		// lists that came before the database
		Tracking.ScoresSoon();
		setTimeout(Tracking.Sync, 60000);
		setInterval(Tracking.Sync, 300000);
	},


	KeepStats: () => {
		let stored = JSON.parse(FH.Storage.getItem('DataKeepDays') || '{}');
		for (let c of IndexDB.DataCategories) {
			if (c.def === 365 && !c.options && stored[c.id] === undefined && c.legacy?.() === undefined) IndexDB.SetKeepDays(c.id, 0);
		}
	},


	Sync: async () => {
		if (!Tracking.db) return;
		for (let part of [Tracking.SyncFriends, Tracking.SyncBookings, Tracking.SyncScores, Tracking.SyncDaily, Tracking.SyncWealth, Tracking.SyncOwn, Tracking.SeedOwn, Tracking.SeedGoods, Tracking.SyncBlueprints, Tracking.SyncGoodsFlow]) {
			try { await part(); }
			catch (e) { console.warn('[Tracking]', e); }
		}
	},


	LogKey: (l) => `${l.date}|${l.type}|${l.id ?? ''}`,


	/**
	 * Copies the log, then shortens it to the latest entries: only what is safely in the database is taken out.
	 */
	SyncFriends: async () => {
		let rows = FriendsCompass.Load().log.map(l => Object.assign({}, l, { key: Tracking.LogKey(l), player: l.id }));
		if (!rows.length) return;
		await Tracking.db.friends.bulkPut(rows);

		let data = FriendsCompass.Load(),
			extra = data.log.length - Tracking.KeepLog,
			saved = new Set(rows.map(r => r.key));
		if (extra <= 0) return;
		data.log = data.log.filter((l, i) => i >= extra || !saved.has(Tracking.LogKey(l)));
		FriendsCompass.Save(data);
	},


	SyncBookings: async () => {
		let d = ProfitTracker.Load();
		if (!d) return;
		let rows = d.done.filter(o => o.k).map(o => Object.assign({}, o, { key: o.k, player: o.p, date: o.d || o.t || Date.now() }));
		await Tracking.db.bookings.bulkPut(rows);
		// bookings that were taken back
		await Tracking.db.bookings.bulkDelete(Object.keys(d.open).concat((d.wait || []).map(o => o.k).filter(Boolean)));

		d = ProfitTracker.Load();
		let extra = d.done.length - Tracking.KeepDone,
			saved = new Set(rows.map(r => r.key));
		if (extra <= 0) return;
		d.done = d.done.filter((o, i) => i >= extra || !saved.has(o.k));
		ProfitTracker.Save(d);
	},


	/**
	 * Latest known points per friend, filed under the day they were seen (not the day of this run), so a player the
	 * game has not shown leaves a gap instead of a made-up value. The row of a day keeps its latest value and its first
	 * one (first, firstTime): the change of a new friend counts from the first value on (21.12.2026).
	 */
	SyncScores: async () => {
		// time = when the game sent the score (list or any other player list via PlayerTrace), not when the list was
		// last seen: lastSeen also moves without a new score (7-day change in the compass, 20.12.2026)
		let data = FriendsCompass.Load(),
			rows = [],
			add = (player, seen) => {
				if (seen && typeof seen.v === 'number' && seen.t) rows.push({ player: Number(player), date: moment(seen.t).format('YYYY-MM-DD'), score: seen.v, time: seen.t });
			};
		for (let id in data.players) {
			let p = data.players[id];
			// open requests too: the game sends their points, so the history is there when they accept (21.12.2026)
			if (p.removed) continue;
			add(id, FriendsCompass.Points.Seen(p, id));
		}
		// the own points come with the friends list
		if (data.selfId && data.selfScoreAt) add(data.selfId, { v: data.selfScore, t: data.selfScoreAt });
		let old = await Tracking.db.scores.bulkGet(rows.map(r => [r.player, r.date]));
		rows = rows.map((r, i) => Tracking.MergeScore(old[i], r)).filter(Boolean);
		if (rows.length) await Tracking.db.scores.bulkPut(rows);
	},


	/**
	 * Right after a friends list or a new request, not only every 5 minutes: the first value of a new friend must be
	 * stored before the next list replaces it or the game is closed (21.12.2026).
	 */
	ScoresTimer: null,
	ScoresSoon: () => {
		clearTimeout(Tracking.ScoresTimer);
		if (Tracking.db) Tracking.ScoresTimer = setTimeout(() => Tracking.SyncScores().catch(e => console.warn('[Tracking]', e)), 1000);
	},


	/**
	 * Row of a day with its first value kept, null when there is nothing newer. Rows from before 21.12.2026 have no
	 * first value: theirs is the one they hold now, the earlier ones of that day are lost.
	 */
	MergeScore: (old, row) => {
		if (!old) return Object.assign({}, row, { first: row.score, firstTime: row.time });
		if (old.time >= row.time) return null;
		return Object.assign({}, old, row, { first: old.first ?? old.score, firstTime: old.firstTime ?? old.time });
	},


	/**
	 * The row of a half hour keeps its latest state. Nothing is recorded as long as the stock is unknown.
	 */
	SyncWealth: async () => {
		let row = await Tracking.WealthRow();
		if (row) await Tracking.db.wealth.put(row);
	},


	/**
	 * The state of now as a row of the table wealth, null while the stock is unknown. Also drawn as the last point of the
	 * charts without being stored (wish of the user, 20.12.2026: the snapshot must be exact, not up to 5 minutes old).
	 */
	WealthRow: async () => {
		let d = ProfitTracker.Load(), fp = Number(StrategyPoints.AvailableFP), now = Date.now();
		if (!d || !isFinite(fp)) return null;
		let open = Object.values(d.open), small = InvestStats.OfSize(open, 0), spent = typeof FPSpent !== 'undefined' ? await FPSpent.Row(d) : {};
		return Object.assign({
			slot: Math.floor(now / Tracking.WealthEvery) * Tracking.WealthEvery,
			time: now,
			// when the game last sent all running investments (InvestChart.Stale)
			list: d.listAt || null,
			fp: fp,
			openFp: open.reduce((s, o) => s + o.fp, 0),
			openSafeProfit: open.reduce((s, o) => s + (o.safe ? o.rw - o.fp : 0), 0),
			openN: open.length,
			openNSmall: small.length,
			openFpSmall: small.reduce((s, o) => s + o.fp, 0),
			openSafeProfitSmall: small.reduce((s, o) => s + (o.safe ? o.rw - o.fp : 0), 0),
			// part of the Arc boost in the rewards of the safe ones, without gold levels (InvestChart.ThenData, since 30.12.2026)
			openSafeArc: open.reduce((s, o) => s + (o.safe && !o.g && typeof o.b === 'number' ? o.rw - o.b : 0), 0),
			openSafeN: open.filter(o => o.safe).length,
			openSafeNSmall: small.filter(o => o.safe).length,
			openSafeFp: open.reduce((s, o) => s + (o.safe ? o.fp : 0), 0),
			openSafeFpSmall: small.reduce((s, o) => s + (o.safe ? o.fp : 0), 0)
		}, spent);
	},


	/**
	 * Own points and won battles, as the game last sent them with a list that has the own city in it (friends, guild,
	 * neighbours). The row of a half hour keeps its latest state, nothing is recorded while both are unknown.
	 */
	SyncOwn: async () => {
		let self = FH.Players?.Dict?.[FH.Player.ID] || {},
			compass = typeof FriendsCompass !== 'undefined' ? FriendsCompass.Load() : {},
			score = self.Score ?? (compass.selfId ? compass.selfScore : undefined),
			battles = self.WonBattles,
			now = Date.now();
		if (typeof score !== 'number' && typeof battles !== 'number') return;
		await Tracking.db.own.put({
			slot: Math.floor(now / Tracking.WealthEvery) * Tracking.WealthEvery,
			time: now,
			score: typeof score === 'number' ? score : null,
			battles: typeof battles === 'number' ? battles : null,
			era: FH.CurrentEra || null
		});
	},


	/**
	 * The time before the recording, est = reconstructed. Recorded rows are never touched; reconstructed ones are written
	 * again, so a corrected reconstruction replaces the old one. The straight line up to the first recorded row follows as soon as there is one.
	 */
	SeedOwn: async () => {
		if (!Tracking.Before) return;
		let row = ([time, score, battles]) => ({ slot: Math.floor(time / Tracking.WealthEvery) * Tracking.WealthEvery, time: time, score: score, battles: battles, era: null, est: 1 }),
			rows = Tracking.Before.own.map(row),
			last = Tracking.Before.own.at(-1),
			all = await Tracking.db.own.toArray(),
			first = all.filter(r => !r.est && typeof r.score === 'number' && r.time > last[0]).sort((a, b) => a.time - b.time)[0];
		if (first) {
			// the points grow a little faster every day (geometric), the battles in a straight line
			let battles = typeof first.battles === 'number' ? first.battles : last[2];
			for (let t = last[0] + Tracking.OwnStep; t < first.time; t += Tracking.OwnStep) {
				let f = (t - last[0]) / (first.time - last[0]);
				rows.push(row([t, Math.round(last[1] * Math.pow(first.score / last[1], f)), Math.round(last[2] + (battles - last[2]) * f)]));
			}
		}
		// the reconstruction of an earlier version goes, recorded rows stay and win over a reconstructed one in their slot
		let taken = new Set(all.filter(r => !r.est).map(r => r.slot)),
			old = all.filter(r => r.est).map(r => r.slot);
		rows = rows.filter(r => !taken.has(r.slot));
		await Tracking.db.transaction('rw', Tracking.db.own, async () => {
			if (old.length) await Tracking.db.own.bulkDelete(old);
			if (rows.length) await Tracking.db.own.bulkPut(rows);
		});
	},


	/**
	 * Goods before the recording, one row per change of one good (ledger, 19.12.2026, wish of the user: every good on its own,
	 * to be evaluated later). From the start of the reconstructed points to the first hourly reading of the stats module:
	 *   start  stock before the first trade: what the first reading has more than all changes explain
	 *   trade  a trade others accepted (event of the town hall, exact: ref = event id, player = partner)
	 *   made   production told by the user (goodsMade)
	 *   use    what the first reading has less: research (told by the user), right after the last time the good came in
	 * stock = amount of the good after the row. No good is ever below 0 (the start is raised, and the use with it).
	 * All est: the changes of trades are exact, the stocks are not. Written again on every run, like SeedOwn.
	 */
	SeedGoods: async () => {
		if (!Tracking.Before) return;
		let start = Tracking.Before.own[0][0];
		if (typeof EventHandler === 'undefined' || !EventHandler.db || typeof IndexDB === 'undefined') return;
		await IndexDB.getDB();
		let first = await IndexDB.db.statsTreasurePlayerH.orderBy('date').first();
		if (!first?.resources || +first.date <= start) return;
		let end = +first.date,
			events = await EventHandler.db.Events.where('eventtype').equals('trade_accepted').toArray(),
			changes = [];
		for (let e of events) {
			let time = +e.date;
			if (time < start || time >= end) continue;
			if (e.need?.good_id) changes.push({ time: time, good: e.need.good_id, change: Number(e.need.value) || 0, src: 'trade', ref: e.eventid, player: e.playerid });
			if (e.offer?.good_id) changes.push({ time: time, good: e.offer.good_id, change: -(Number(e.offer.value) || 0), src: 'trade', ref: e.eventid, player: e.playerid });
		}
		for (let m of Tracking.Before.goodsMade || []) if (m.time >= start && m.time < end) changes.push(Object.assign({ src: 'made' }, m));

		// goods: everything traded, and every good of an era with a stock at the first reading
		let ids = typeof Stats !== 'undefined' && Stats.goodsSubTypes?.length ? Stats.goodsSubTypes : (FH.Goods?.List || []).map(g => g.id),
			goods = new Set(changes.map(c => c.good).concat(ids.filter(id => Number(first.resources[id]) > 0))),
			rows = [];
		for (let good of goods) {
			let mine = changes.filter(c => c.good === good).sort((a, b) => a.time - b.time),
				gap = (Number(first.resources[good]) || 0) - mine.reduce((n, c) => n + c.change, 0),
				stock = Math.max(0, gap), use = Math.max(0, -gap),
				inTimes = mine.filter(c => c.change > 0).map(c => c.time),
				useTime = Math.min(end - 1, (inTimes.length ? Math.max(...inTimes) : end - 60000) + 60000),
				low = 0, run = stock;
			// never below 0: a good given before it came in was there before
			for (let c of mine.concat(use ? [{ time: useTime, change: -use }] : []).sort((a, b) => a.time - b.time)) low = Math.min(low, run += c.change);
			stock -= low;
			use -= low;
			if (use) mine.push({ time: useTime, good: good, change: -use, src: 'use' });
			mine.sort((a, b) => a.time - b.time);
			if (stock) rows.push({ time: start, good: good, change: stock, src: 'start' });
			rows.push(...mine);
			run = 0;
			for (let r of rows.filter(r => r.good === good)) r.stock = run += r.change;
		}
		for (let r of rows) Object.assign(r, { key: `${r.time}|${r.good}|${r.src}|${r.ref ?? ''}`, est: 1 });

		await Tracking.db.transaction('rw', Tracking.db.goods, async () => {
			await Tracking.db.goods.filter(r => !!r.est).delete();
			if (rows.length) await Tracking.db.goods.bulkPut(rows);
		});
	},


	/**
	 * Where goods come from (H5, 20.12.2026, wish of the user). Every stock of the game minus the last one (kept in the
	 * storage, so what changed while offline counts at the next start) is one row per good. The source comes from the
	 * other requests of the same answer; ws pushes and the start have none (other). Trades others accepted are in the
	 * event log as well: the evaluation (InvestGoods.Origin) takes them from there and out of "other".
	 */
	FlowKey: 'GoodsFlowLast',
	Flow: [],
	// trades others accepted while playing, not yet in a stock
	PendingTrades: [],
	// several stocks in one answer come at the same millisecond: a number keeps their rows apart
	FlowSeq: 0,
	Sources: [
		['trade', /^(TradeService|MarketService)$/],
		['battle', /^(BattlefieldService|GuildExpeditionService|GuildBattlegroundService|CampaignService|PVPArenaService|ArmyUnitManagementService)$/],
		['quest', /^(QuestService|ChallengeService|DailyChallengeService)$/],
		['made', /^CityProductionService$/],
		['research', /^ResearchService$/]
	],
	GoodIds: () => typeof Stats !== 'undefined' && Stats.goodsSubTypes?.length ? Stats.goodsSubTypes : (FH.Goods?.List || []).map(g => g.id),


	SeeGoods: (resources, postData) => {
		if (!resources || typeof resources !== 'object') return;
		let ids = Tracking.GoodIds();
		if (!ids.length) return;
		let now = Date.now(), seq = ++Tracking.FlowSeq, stock = Object.fromEntries(ids.map(id => [id, Number(resources[id]) || 0])),
			last = JSON.parse(FH.Storage.getItem(Tracking.FlowKey) || 'null');
		FH.Storage.setItem(Tracking.FlowKey, JSON.stringify({ time: now, stock: stock }));
		if (!last?.stock) return;
		let requests = (Array.isArray(postData) ? postData : []).filter(p => p?.requestClass && p.requestClass !== 'ResourceService'),
			classes = [...new Set(requests.map(p => p.requestClass))],
			src = (Tracking.Sources.find(([, test]) => classes.some(c => test.test(c))) || ['other'])[0],
			req = [...new Set(requests.map(p => p.requestClass + '.' + p.requestMethod))].join(' ').slice(0, 200);
		let change = Object.fromEntries(ids.map(id => [id, stock[id] - (Number(last.stock[id]) || 0)]));
		// trades pushed live: booked as trade with the event id, only if this stock has them (else an earlier one had them)
		for (let tr of Tracking.PendingTrades.splice(0)) {
			let got = tr.need.good_id, n = Number(tr.need.value) || 0, gave = tr.offer?.good_id, m = Number(tr.offer?.value) || 0;
			// the offer is not open any more (InvestChart.CalcOffers), known without the event log; no change of the stock
			if (gave && m) Tracking.Flow.push({ key: `${now}|${gave}|gave|${tr.id}`, time: now, good: gave, change: 0, stock: stock[gave] ?? 0, src: 'trade', gave: m, ev: tr.id, req: 'ws trade_accepted' });
			if (!(got in change) || change[got] < n) continue;
			change[got] -= n;
			Tracking.Flow.push({ key: `${now}|${got}|trade|${tr.id}`, time: now, good: got, change: n, stock: stock[got], src: 'trade', ref: tr.id, req: 'ws trade_accepted' });
			// the given goods only if this stock has them less: an own offer may have taken them when it was made, booked then
			if (gave in change && m && change[gave] <= -m) {
				change[gave] += m;
				Tracking.Flow.push({ key: `${now}|${gave}|trade|${tr.id}`, time: now, good: gave, change: -m, stock: stock[gave], src: 'trade', ref: tr.id, req: 'ws trade_accepted' });
			}
		}
		for (let id of ids) {
			if (change[id]) Tracking.Flow.push({ key: `${now}|${seq}|${id}`, time: now, good: id, change: change[id], stock: stock[id], src: src, req: req });
		}
		if (Tracking.db && Tracking.Flow.length) Tracking.SyncGoodsFlow().catch(e => console.warn('[Tracking]', e));
	},


	SyncGoodsFlow: async () => {
		if (!Tracking.Flow.length) return;
		let rows = Tracking.Flow.splice(0);
		try { await Tracking.db.goodsflow.bulkPut(rows); }
		catch (e) {
			Tracking.Flow.unshift(...rows);
			throw e;
		}
	},


	SyncBlueprints: async () => {
		if (!Tracking.Blueprints.length) return;
		let rows = Tracking.Blueprints.splice(0);
		try { await Tracking.db.blueprints.bulkPut(rows); }
		catch (e) {
			Tracking.Blueprints.unshift(...rows);
			throw e;
		}
	},


	/**
	 * The row of today is replaced until the day is over. seen = when the game last sent the running investments.
	 */
	SyncDaily: async () => {
		let d = ProfitTracker.Load(),
			players = Object.values(FriendsCompass.Load().players).filter(p => !p.removed),
			sum = (list, f) => list.reduce((s, o) => s + (f(o) || 0), 0);
		if (!d) return;
		let open = Object.values(d.open), booked = Object.values(d.players), wait = d.wait || [],
			fp = Number(StrategyPoints.AvailableFP);
		await Tracking.db.daily.put({
			date: moment().format('YYYY-MM-DD'),
			time: Date.now(),
			fp: isFinite(fp) ? fp : null,
			openN: open.length,
			openFp: sum(open, o => o.fp),
			openSafeProfit: sum(open, o => o.safe ? o.rw - o.fp : 0),
			waitN: wait.length,
			waitFp: sum(wait, o => o.fp),
			bookedN: sum(booked, p => p.n),
			bookedFp: sum(booked, p => p.fp),
			bookedReward: sum(booked, p => p.rw),
			seen: open.reduce((t, o) => Math.max(t, o.t || 0), 0) || null,
			friends: players.filter(p => !p.pending).length,
			requests: players.filter(p => p.pending && !p.incoming).length
		});
	}
};
