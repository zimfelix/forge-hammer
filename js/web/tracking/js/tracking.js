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
 * Only copies what the other modules already know, nothing is requested. Goods and units per hour and day are recorded by
 * the stats module (statsTreasurePlayerH/D, all resources); their automatic deletion is switched off here unless the user has chosen a period.
 */

FH.proxy.addHandler('StartupService', 'getData', () => setTimeout(Tracking.Init, 5000));

// blueprints come per great building; the form is not known well yet, so the answer is kept as it came
FH.proxy.addHandler('BlueprintService', 'all', (data, postData) => {
	if (!data?.responseData) return;
	let request = (Array.isArray(postData) ? postData : []).find(p => p?.requestClass === 'BlueprintService' && p.requestMethod === data.requestMethod)?.requestData;
	Tracking.Blueprints.push({ time: Date.now(), method: data.requestMethod, request: request ?? null, data: data.responseData });
	if (Tracking.db) Tracking.SyncBlueprints().catch(e => console.warn('[Tracking]', e));
});

let Tracking = {

	db: null,
	// entries the modules keep for their own view, older ones are only in the database
	KeepLog: 500,
	KeepDone: 300,
	WealthEvery: 30 * 60000,
	// answers of the BlueprintService not in the database yet
	Blueprints: [],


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
		Tracking.KeepStats();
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
		for (let part of [Tracking.SyncFriends, Tracking.SyncBookings, Tracking.SyncScores, Tracking.SyncDaily, Tracking.SyncWealth, Tracking.SyncOwn, Tracking.SyncBlueprints]) {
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
		let data = FriendsCompass.Load(),
			traces = typeof PlayerTrace !== 'undefined' ? PlayerTrace.Load() : {},
			rows = [], listSeen = 0,
			add = (player, score, time) => {
				if (typeof score === 'number' && time) rows.push({ player: Number(player), date: moment(time).format('YYYY-MM-DD'), score: score, time: time });
			};
		for (let id in data.players) {
			let p = data.players[id], t = traces[id];
			if (p.removed || p.pending) continue;
			listSeen = Math.max(listSeen, p.lastSeen || 0);
			if (t?.sc !== undefined && t.scl > (p.lastSeen || 0)) add(id, t.sc, t.scl);
			else add(id, p.score, p.lastSeen);
		}
		// the own points come with the friends list
		if (data.selfId) add(data.selfId, data.selfScore, listSeen);
		await Tracking.db.scores.bulkPut(rows);
	},


	/**
	 * The row of a half hour keeps its latest state. Nothing is recorded as long as the stock is unknown.
	 */
	SyncWealth: async () => {
		let d = ProfitTracker.Load(), fp = Number(StrategyPoints.AvailableFP), now = Date.now();
		if (!d || !isFinite(fp)) return;
		let open = Object.values(d.open), small = InvestStats.OfSize(open, 0), spent = typeof FPSpent !== 'undefined' ? await FPSpent.Row(d) : {};
		await Tracking.db.wealth.put(Object.assign({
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
		}, spent));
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
