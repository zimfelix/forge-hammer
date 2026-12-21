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
 *              and the part of each with stakes of 1-10 FP (same names with Small)
 *              and all FP ever spent by part (spOut, spOwn, spResearch, spOther, see fpspent)
 *  - daily:    one row per day with the latest totals (investments, profit, FP, friends)
 *  - own:      own points, won battles and era, one row per half hour (since 19.12.2026)
 *  - blueprints: every answer of the BlueprintService as it came (since 19.12.2026), evaluated later
 *  - othergbs: latest state of every GB of other players whose GB list was opened, also without own FP (since
 *              20.12.2026, opengbs module); othergbslog: one row when a GB is new, levels or reaches MAX
 *  - goodsflow: every change of a good with where it came from (since 20.12.2026): the stock the game sends, minus the
 *              last one, the source from the requests of the same answer (trade, battle, quest, made, research, other)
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
	// own points and won battles before the recording, [time, points, battles] every 2 hours and around each jump, told by
	// the user on 19.12.2026: slow at first (about 100,000 to 200,000 up to 17.12. midday), then four jumps from upgrading
	// one building to about 1 million within 8 hours (17.12., times guessed), then a little faster every day. Exact from
	// ForgeDB (foestats.com, once): 18.12. and 19.12. at midnight; its readings of 16./17.12. did not fit and were dropped.
	// The battles follow the ForgeDB charts. ForgeDB is a day behind: the gap up to the first own row grows the same way.
	// Never requested by the extension (rule "data sources" in AGENTS.md).
	OwnBefore: [
		[1797375600000, 100000, 56], [1797382800000, 103766, 58], [1797390000000, 107674, 60], [1797397200000, 111729, 62],
		[1797404400000, 115936, 64], [1797411600000, 120303, 66], [1797418800000, 124833, 68], [1797426000000, 129534, 70],
		[1797433200000, 134412, 71], [1797440400000, 139474, 72], [1797447600000, 144727, 74], [1797454800000, 150177, 75],
		[1797462000000, 155833, 76], [1797469200000, 161702, 76], [1797476400000, 167791, 77], [1797483600000, 174110, 78],
		[1797490800000, 180667, 78], [1797498000000, 187471, 78], [1797505200000, 194531, 78], [1797510600000, 200000, 78],
		[1797512400000, 392851, 78], [1797517800000, 401650, 79], [1797519600000, 594668, 79], [1797525000000, 603980, 79],
		[1797526800000, 797173, 80], [1797534000000, 810406, 80], [1797539400000, 820834, 80], [1797541200000, 1014410, 80],
		[1797548400000, 1029230, 81], [1797555600000, 1042762, 85], [1797562800000, 1056472, 89], [1797570000000, 1070362, 98],
		[1797577200000, 1084435, 106], [1797584400000, 1098693, 118], [1797591600000, 1113138, 131], [1797598800000, 1127773, 144],
		[1797606000000, 1142601, 158], [1797613200000, 1157624, 172], [1797620400000, 1172844, 186], [1797627600000, 1188264, 198],
		[1797634800000, 1203887, 210]
	],
	OwnStep: 4 * 3600000,
	// goods made before the recording, told by the user on 19.12.2026: 100 wine and 100 bronze every 8 hours on the first
	// two days (16. and 17.12.), later only trades and a few quests (left out)
	GoodsMade: [[16, 8], [16, 16], [17, 0], [17, 8], [17, 16], [18, 0]].flatMap(([day, hour]) =>
		['wine', 'bronze'].map(good => ({ time: +new Date(2026, 11, day, hour), good: good, change: 100 }))),


	Init: async () => {
		if (Tracking.db || !FH.Player?.ID) return;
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
		Tracking.KeepStats();
		// the compass may be open before the database (box layout reopens it right after the start): its BP and done
		// investments follow now, drawn only when they changed (bug 21.12.2026: BP only after sorting)
		if (typeof ProfitTracker !== 'undefined') ProfitTracker.LoadDone();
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
	 * game has not shown leaves a gap instead of a made-up value. The row of a day keeps its latest value.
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
			if (p.removed || p.pending) continue;
			add(id, FriendsCompass.Points.Seen(p, id));
		}
		// the own points come with the friends list
		if (data.selfId && data.selfScoreAt) add(data.selfId, { v: data.selfScore, t: data.selfScoreAt });
		await Tracking.db.scores.bulkPut(rows);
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
			fp: fp,
			openFp: open.reduce((s, o) => s + o.fp, 0),
			openSafeProfit: open.reduce((s, o) => s + (o.safe ? o.rw - o.fp : 0), 0),
			openN: open.length,
			openNSmall: small.length,
			openFpSmall: small.reduce((s, o) => s + o.fp, 0),
			openSafeProfitSmall: small.reduce((s, o) => s + (o.safe ? o.rw - o.fp : 0), 0),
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
		let row = ([time, score, battles]) => ({ slot: Math.floor(time / Tracking.WealthEvery) * Tracking.WealthEvery, time: time, score: score, battles: battles, era: null, est: 1 }),
			rows = Tracking.OwnBefore.map(row),
			last = Tracking.OwnBefore.at(-1),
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
	 *   made   production told by the user (GoodsMade)
	 *   use    what the first reading has less: research (told by the user), right after the last time the good came in
	 * stock = amount of the good after the row. No good is ever below 0 (the start is raised, and the use with it).
	 * All est: the changes of trades are exact, the stocks are not. Written again on every run, like SeedOwn.
	 */
	SeedGoods: async () => {
		let start = Tracking.OwnBefore[0][0];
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
		for (let m of Tracking.GoodsMade) if (m.time >= start && m.time < end) changes.push(Object.assign({ src: 'made' }, m));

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
