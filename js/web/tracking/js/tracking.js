/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: history that is never shortened, for later charts. Own database ForgeHammerDB_Tracking_<player>:
 *  - friends:  every entry of the friends compass log
 *  - bookings: every investment booked by the profit tracker
 *  - daily:    one row per day with the latest totals (investments, profit, FP, friends)
 * Only copies what the other modules already know, nothing is requested. Goods and units per day are recorded by the
 * stats module; their automatic deletion is switched off here unless the user has chosen a period.
 */

FH.proxy.addHandler('StartupService', 'getData', () => setTimeout(Tracking.Init, 5000));

let Tracking = {

	db: null,
	// entries the modules keep for their own view, older ones are only in the database
	KeepLog: 500,
	KeepDone: 300,


	Init: async () => {
		if (Tracking.db || !FH.Player?.ID) return;
		let db = Tracking.db = new Dexie('ForgeHammerDB_Tracking_' + FH.Player.ID);
		db.version(1).stores({
			friends: 'key,date,type,player',
			bookings: 'key,date,player',
			daily: 'date'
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
		for (let part of [Tracking.SyncFriends, Tracking.SyncBookings, Tracking.SyncDaily]) {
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
