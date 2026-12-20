/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: contributors of every level of the own Great Buildings. The game sends the ranking of a level when the
 * player opens it (current level or paging through the old ones), it is kept in the tracking database. Nothing is
 * requested, so old levels are missing until they have been opened once. Level and paid FP of the own buildings are
 * recorded from the city map. Fills the My GBs tab of the investments box with three views: buildings (a click opens one
 * with its charts), contributors and overview (all buildings over time, FP of the
 * player and of everybody else).
 * Row: gb (cityentity_id), level (reached by these FP), cost, own (own FP), players [{ id, name, fp, rank, base, rel }],
 * rel = what the player was when the FP were paid (see Relation), only known for levels seen while running,
 * done, time (first seen as done / last seen while running), ran (last time seen while still running).
 */

let GBLevels = {

	// contributors are assumed to support with 1.9: more is a gift, less is a saving at the owner's expense
	Support: 1.9,
	// the same for the gold levels, from 101 on (buildings with a gold tier only)
	SupportGold: 1.2,
	// differences up to this are rounding, the gifts seen so far start far above (18.12.2026: up to 2, then from 36)
	Tolerance: 3,
	// levels shown after the running one in the chart of the planned cost
	Ahead: 150,
	// lines of the forecast, own colours so it is not mixed up with the recorded cost
	PlanColors: { cost: '#d8cfc4', own: '#b3a4ff' },
	StorageKey: 'GBLevels',
	// a building with new FP is recorded again after this time, a new level at once
	SnapEvery: 5 * 60000,
	// building that is opened in the list
	Open: null,
	// list of the levels to look at instead of the view
	Check: false,
	// only buildings with a gold tier in the list (built or not), reset like the rest (wish of the user, 20.12.2026)
	GoldOnly: false,
	IsGold: (gb) => (GreatBuildings.Levels[gb]?.FPCosts?.length || 0) > 200,
	// overview: figures above the chart, chosen in the settings or the biggest ones. Shown = { building: true | false },
	// switched by the player until the box is closed. Slots = colour of each building
	TopLines: 3,
	// list of all buildings beside the chart, to switch on more lines
	List: false,
	Shown: {},
	Slots: {},
	// drawn charts, for the values under the mouse
	Charts: [],
	Observed: null,
	Observer: null,
	Rows: {},
	Pending: new Set(),
	// per building { gb, time, level, fp, needed }, oldest first
	Progress: {},
	Timer: null,
	WatchTimer: null,
	LastState: '',


	Init: async () => {
		if (typeof Tracking === 'undefined' || !Tracking.db) return setTimeout(GBLevels.Init, 2000);
		GBLevels.LoadBonuses();
		for (let row of await Tracking.db.levels.toArray()) {
			let key = GBLevels.Key(row.gb, row.level);
			GBLevels.Rows[key] = GBLevels.Merge(row, GBLevels.Rows[key]);
		}
		await GBLevels.Flush();
		if (!GBLevels.Timer) {
			try {
				for (let row of await Tracking.db.progress.orderBy('time').toArray()) (GBLevels.Progress[row.gb] ||= []).push(row);
				GBLevels.Timer = setInterval(GBLevels.Snap, 60000);
				await GBLevels.Snap();
				// the own FP are known now: "spent" in the tab "statistics" (fpspent)
				if (typeof InvestStats !== 'undefined') InvestStats.Refresh();
			}
			catch (e) { console.warn('[GBLevels]', e); }
		}
		GBLevels.Refresh();
	},


	Key: (gb, level) => gb + '|' + level,


	/**
	 * A finished level never changes again and keeps the time it was first seen finished.
	 */
	Merge: (old, row) => {
		if (!row) return old;
		if (!old) return row;
		// the relation of the first look stays
		let first = Object.fromEntries(old.players.filter(p => p.rel).map(p => [p.id ?? p.name, p.rel])),
			players = row.players.map(p => Object.assign({}, p, first[p.id ?? p.name] ? { rel: first[p.id ?? p.name] } : {}));
		row = Object.assign({}, row, { players: players });
		if (old.done) return row.done ? Object.assign(row, { time: old.time, ran: old.ran }) : old;
		return row.done ? Object.assign(row, { ran: old.time }) : row;
	},


	/**
	 * What a player is right now: { f: category of the friends compass or 'open' (friends only), g: guild, n: neighbour }
	 */
	Relation: (id, sent) => {
		let dict = FH.Players.Dict?.[id] || {},
			compass = typeof FriendsCompass !== 'undefined' ? FriendsCompass.Load()?.players?.[id] : null,
			friend = compass ? !compass.removed && !compass.pending : !!(sent?.is_friend ?? dict.IsFriend),
			clan = sent?.clan_id ?? dict.ClanId,
			rel = {};
		if (friend) rel.f = compass?.cat || 'open';
		// the flag is not taken back when somebody leaves the guild, the id of the guild is
		if (sent?.is_guild_member || (clan !== undefined ? clan === FH.Guild.ID : dict.IsGuildMember)) rel.g = 1;
		if (sent?.is_neighbor ?? dict.IsNeighbor) rel.n = 1;
		return rel;
	},


	/**
	 * Labels of a contributor: { tags: [{ cls, text }], old } from the relations at the time of the payments. old = they
	 * were not recorded, shown is the one of today.
	 */
	RelationOf: (d) => {
		let now = GBLevels.Relation(d.id), old = !d.rels.length,
			rels = old ? [now] : d.rels, tags = [];
		for (let cat of new Set(rels.map(x => x.f).filter(x => x))) {
			let name = { group: 'Group', snipe: 'Snipe' }[cat];
			tags.push({ cls: cat, text: name ? FH.t('Boxes.FriendsCompass.Cat.' + name) : GBLevels.T('Rel.friend') + (cat === 'unknown' ? ' ?' : '') });
		}
		if (rels.some(x => x.g)) tags.push(now.g ? { cls: 'guild', text: GBLevels.T('Rel.guild') } : { cls: 'ex', text: GBLevels.T('Rel.ex') });
		if (rels.some(x => x.n)) tags.push({ cls: 'neighbor', text: GBLevels.T('Rel.neighbor') });
		return { tags: tags, old: old };
	},


	Flush: async () => {
		if (typeof Tracking === 'undefined' || !Tracking.db || !GBLevels.Pending.size) return;
		let keys = [...GBLevels.Pending];
		GBLevels.Pending.clear();
		try { await Tracking.db.levels.bulkPut(keys.map(k => GBLevels.Rows[k])); }
		catch (e) {
			for (let k of keys) GBLevels.Pending.add(k);
			console.warn('[GBLevels]', e);
		}
	},


	/**
	 * Ranking of one level. request = [building id, player id, level, FP], the level is missing for the current one.
	 */
	See: (data, postData) => {
		let paid = data.requestMethod === 'contributeForgePoints',
			rankings = data.requestMethod === 'getConstruction' ? data.responseData?.rankings : data.responseData,
			request = (Array.isArray(postData) ? postData : []).find(p => p?.requestClass === 'GreatBuildingsService' && p.requestMethod === data.requestMethod)?.requestData;
		if (!Array.isArray(rankings) || !Array.isArray(request) || request[1] != FH.Player.ID) return;

		let entity = FH.Main.CityMapData[request[0]];
		if (entity?.type !== 'greatbuilding') return;

		let current = entity.level || 0;
		if (paid && Number(request[2]) !== current) return GBLevels.FinishOwn(entity.cityentity_id, Number(request[2]) + 1, current, Number(request[3]) || 0);
		let level = data.requestMethod === 'getConstructionRanking' && request[2] ? Number(request[2]) : current + 1,
			row = GBLevels.ParseRow(entity.cityentity_id, level, level <= current, rankings, entity.state?.forge_points_for_level_up);
		if (!row) return;

		let key = GBLevels.Key(row.gb, row.level);
		GBLevels.Rows[key] = GBLevels.Merge(GBLevels.Rows[key], row);
		GBLevels.Pending.add(key);
		GBLevels.Flush();
		GBLevels.Refresh();
	},


	/**
	 * The player paid the last FP of a level: the answer is already about the next one, but what was left is now paid by
	 * the player, so the level is complete. Only if the payment was large enough for that.
	 */
	FinishOwn: (gb, level, current, amount) => {
		let key = GBLevels.Key(gb, level), row = GBLevels.Rows[key];
		if (level === current && row && !row.done) {
			let left = row.cost - row.own - row.players.reduce((sum, p) => sum + p.fp, 0);
			if (left >= 0 && amount >= left) {
				GBLevels.Rows[key] = GBLevels.Merge(row, Object.assign({}, row, { own: row.own + left, done: true, time: Date.now() }));
				GBLevels.Pending.add(key);
				GBLevels.Flush();
			}
		}
		GBLevels.Refresh();
	},


	/**
	 * The game changed something in the city: own buildings with other FP or a new level are shown and recorded at once.
	 */
	Watch: () => {
		clearTimeout(GBLevels.WatchTimer);
		GBLevels.WatchTimer = setTimeout(async () => {
			let state = JSON.stringify(GBLevels.Entities().map(e => [e.cityentity_id, e.level, e.state?.invested_forge_points, e.max_level]));
			if (state === GBLevels.LastState) return;
			GBLevels.LastState = state;
			// before that the stored progress would be doubled
			if (GBLevels.Timer) await GBLevels.Snap();
			GBLevels.Refresh();
		}, 300);
	},


	ParseRow: (gb, level, done, rankings, cost) => {
		let own = 0, sum = 0, players = [];
		for (let r of rankings) {
			let fp = Number(r?.forge_points) || 0;
			if (!fp) continue;
			sum += fp;
			if (r.player?.player_id === FH.Player.ID) {
				own += fp;
				continue;
			}
			let rank = r.rank > 0 ? r.rank : null,
				base = r.reward ? r.reward.strategy_point_amount || 0 : 0;
			// no reward in the answer: places of the level table
			if (!r.reward && rank && GreatBuildings.Levels[gb]?.FPCosts[level - 1]) base = GreatBuildings.GetLevelRewards(gb, level - 1)[rank - 1] || 0;
			let player = { id: r.player?.player_id ?? null, name: r.player?.name || '?', fp: fp, rank: rank, base: FH.Main.round(base) };
			// a finished level may be old, the relation of today says nothing about it
			if (!done) player.rel = GBLevels.Relation(player.id, r.player);
			players.push(player);
		}
		if (!sum) return null;
		return { gb: gb, level: level, cost: done ? sum : cost || 0, own: own, players: players, done: done, time: Date.now() };
	},


	// assumed support for reaching a level
	SupportOf: (gb, level) => level > 100 && GreatBuildings.IsGoldTier(gb, level - 1) ? GBLevels.Factor('SupportGold') : GBLevels.Factor('Support'),


	/**
	 * Support factor: the default above or the one the player typed in (click on the number in the bar), GBLevelsSupport.
	 */
	Factor: (key) => (GBLevels.Factors ||= JSON.parse(FH.Storage.getItem('GBLevelsSupport') || '{}') || {})[key] || GBLevels[key],
	Factors: null,


	SetFactor: (key, value) => {
		let n = parseFloat(String(value).replace(',', '.')),
			factors = Object.assign({}, GBLevels.Factors);
		if (n >= 1 && n <= 5 && n !== GBLevels[key]) factors[key] = Math.round(n * 100) / 100;
		else delete factors[key];
		GBLevels.Factors = factors;
		FH.Storage.setItem('GBLevelsSupport', JSON.stringify(factors));
		GBLevels.Refresh();
	},


	// FP above (gift) or below the assumed support, a few FP are only rounding
	Bonus: (p, support) => {
		let bonus = p.fp - FH.Main.round(p.base * support);
		return Math.abs(bonus) > GBLevels.Tolerance ? bonus : 0;
	},


	Entities: () => Object.values(FH.Main.CityMapData).filter(e => e.type === 'greatbuilding' && (e.player_id === undefined || e.player_id == FH.Player.ID)),
	Entity: (gb) => GBLevels.Entities().find(e => e.cityentity_id === gb),


	/**
	 * Great buildings built (or put out of the inventory) after the game start: the list of the investments box only knows
	 * the city of the start (CheckProgress), the city map is kept up to date (wish of the user, 20.12.2026: lighthouse).
	 */
	/**
	 * Effects of every GB per level (FoE-Bibel, dev/gb-bonuses.py). Only a local copy: no licence to publish it, so the file
	 * is never committed and the effects are missing without it (20.12.2026).
	 */
	Bonuses: null,
	// main ability = the first effect of its own, the general productions many GBs have are side ones (wish of the user,
	// 20.12.2026): main in colour with its shade, side ones white / grey without
	FxSide: /^(Gildengüter|Forge-Punkte|Münz-Produktion|Vorrats-?[Pp]roduktion|Güter-Produktion|Medaillen-Produktion|Bevölkerung|Zufriedenheit)$/,
	// only the main line is drawn, orange (blue is "you" in the other panels); side ones only in box and tooltip (20.12.2026)
	FxColors: { main: '#e76624', gold: '#ffc83c', side: ['#e8e2da', '#9a948d'] },
	LoadBonuses: async () => {
		if (GBLevels.Bonuses) return;
		GBLevels.Bonuses = await fetch(FH.extUrl + 'js/web/gblevels/data/gb-bonuses.json').then(r => r.ok ? r.json() : { gbs: {} }).catch(() => ({ gbs: {} }));
	},


	/**
	 * Effects of all levels the data has (wish of the user, 20.12.2026): { base, gold }, each [{ label, unit, color, draw, points }].
	 * Only the first line of each is drawn (own Y axis), the others are in the tooltip. Gold = columns with values only after
	 * level 100, never the main ability (Zeus would turn to "Militär-Boost").
	 */
	Effects: (gb) => {
		let all = GBLevels.Bonuses?.gbs?.[gb]?.bonuses || [],
			isGold = b => b.values.length > 100 && b.values.slice(0, 100).every(v => v === null),
			list = all.filter(b => !isGold(b)).slice(0, 3), gold = all.filter(isGold).slice(0, 3),
			// only general effects: the first one; two columns of the main ability (e.g. chance and amount) are both main
			label = list[Math.max(list.findIndex(b => !GBLevels.FxSide.test(b.label)), 0)]?.label,
			points = b => b.values.map((v, n) => ({ x: n + 1, y: v })).filter(p => p.y !== null),
			make = (bs, first) => bs.map((b, i) => ({ label: b.label, unit: b.unit, draw: i === 0, color: i === 0 ? first : GBLevels.FxColors.side[i - 1] || GBLevels.FxColors.side[1], points: points(b) })).filter(e => e.points.length);
		// main first
		return { base: make(list.filter(b => b.label === label).concat(list.filter(b => b.label !== label)), GBLevels.FxColors.main), gold: make(gold, GBLevels.FxColors.gold) };
	},


	FxText: (e, v) => v === undefined || v === null ? '–' : FH.HTML.Format(v) + (e.unit ? ' ' + e.unit : ''),


	AddBuilt: () => {
		let list = Investment.ProgressList || (Investment.ProgressList = []);
		for (let e of GBLevels.Entities()) {
			if (list.some(x => x.CeId === e.cityentity_id)) continue;
			let st = e.state || {}, fp = st.invested_forge_points || 0;
			list.push({ CeId: e.cityentity_id, Name: FH.Main.CityEntities?.[e.cityentity_id]?.name || e.cityentity_id, PrevLevel: e.level, NewLevel: e.level,
				PrevFP: fp, PrevNeeded: st.forge_points_for_level_up || null, NewFP: fp, Needed: st.forge_points_for_level_up || 0, DeltaFP: 0, Changed: false });
		}
		list.sort((a, b) => (b.Changed - a.Changed) || a.Name.localeCompare(b.Name));
	},


	/**
	 * Level as parts of its cost. state: 'done' = final, 'part' = finished, but seen last while it was running,
	 * 'run' = running now, 'none' = never opened. open = FP nobody is known for (running level: still to be paid).
	 * A part can have got more FP after the last look, so only gifts count there, nothing is called too little.
	 */
	Level: (gb, level, current) => {
		let row = GBLevels.Rows[GBLevels.Key(gb, level)],
			// cross-check: with the whole cost known nothing can have been added after the last look
			all = row && row.cost > 0 && row.own + row.players.reduce((sum, p) => sum + p.fp, 0) >= row.cost,
			v = { level: level, state: level > current ? 'run' : !row ? 'none' : row.done || all ? 'done' : 'part', cost: row?.cost || GreatBuildings.Levels[gb]?.FPCosts?.[level - 1] || 0, own: row?.own || 0, normal: 0, gift: 0, less: 0, players: [], row: row };
		for (let p of row?.players || []) {
			let bonus = v.state === 'run' ? 0 : GBLevels.Bonus(p, GBLevels.SupportOf(gb, level));
			if (bonus < 0 && v.state !== 'done') bonus = 0;
			v.players.push(Object.assign({ bonus: bonus }, p));
			v.gift += Math.max(bonus, 0);
			v.less += Math.min(bonus, 0);
			v.normal += p.fp - Math.max(bonus, 0);
		}
		v.players.sort((a, b) => b.fp - a.fp);
		v.open = Math.max(v.cost - v.own - v.normal - v.gift, 0);
		return v;
	},


	/**
	 * Finished levels of one building and the running one. fallback = level if the city map does not know it
	 */
	Levels: (gb, fallback) => {
		let current = GBLevels.Entity(gb)?.level ?? fallback ?? 0;
		return Array.from({ length: current + 1 }, (x, i) => GBLevels.Level(gb, i + 1, current));
	},


	/**
	 * Finished levels together. part = levels without the final state, share = own FP of all FP that are known.
	 */
	Sum: (levels) => {
		let s = { levels: 0, done: 0, part: 0, cost: 0, own: 0, normal: 0, gift: 0, less: 0, open: 0, missing: [], parts: [], players: new Set() };
		for (let v of levels) {
			if (v.state === 'run') continue;
			s.levels++;
			if (v.state === 'none') {
				s.missing.push(v.level);
				continue;
			}
			s[v.state]++;
			if (v.state === 'part') s.parts.push(v.level);
			for (let k of ['cost', 'own', 'normal', 'gift', 'less', 'open']) s[k] += v[k];
			for (let p of v.players) s.players.add(p.id ?? p.name);
		}
		let known = s.own + s.normal + s.gift;
		s.share = known ? s.own / known * 100 : null;
		return s;
	},


	/**
	 * Everything each contributor has paid, running levels included.
	 */
	Donors: (levels) => {
		let all = {};
		for (let v of levels) {
			for (let p of v.players) {
				let d = all[p.id ?? p.name] ||= { id: p.id, name: p.name, fp: 0, places: 0, gift: 0, less: 0, gifts: [], rels: [] };
				if (p.rel) d.rels.push(p.rel);
				d.fp += p.fp;
				d.places++;
				d.gift += Math.max(p.bonus, 0);
				d.less += Math.min(p.bonus, 0);
				if (p.bonus > 0) d.gifts.push(`${v.name} ${v.level}: +${p.bonus}`);
			}
		}
		return Object.values(all);
	},


	/**
	 * When the building was how far, as far as it was seen: { t, level, part }, part = paid share of the next level, the
	 * last one is now. Sources: the own recording (Snap) and levels that were opened while they were running.
	 */
	Times: (gb, levels) => {
		let points = (GBLevels.Progress[gb] || []).map(p => ({ t: p.time, level: p.level, part: p.needed ? p.fp / p.needed : 0 })),
			entity = GBLevels.Entity(gb);
		for (let v of levels) {
			// FP of a final level are newer than the last look at it while it ran
			if (v.row?.done && v.row.ran) points.push({ t: v.row.ran, level: v.level - 1, part: 0 });
			else if (v.row && !v.row.done) points.push({ t: v.row.time, level: v.level - 1, part: v.cost ? (v.own + v.normal + v.gift) / v.cost : 0 });
		}
		if (entity) {
			let s = GBLevels.State(entity);
			points.push({ t: Date.now(), level: s.level, part: s.needed ? s.fp / s.needed : 0 });
		}
		points.sort((a, b) => a.t - b.t || a.level - b.level || a.part - b.part);

		// paid FP never get less: a look without them must not bend the line down
		let last = null;
		return points.map(p => {
			p.part = Math.min(p.part, 1);
			p.value = p.level + p.part;
			if (last && p.value < last.value) p = Object.assign({}, last, { t: p.t });
			return last = p;
		});
	},


	/**
	 * All FP in the building at one point: the cost of its levels and what is paid for the next one.
	 */
	Paid: (gb, p) => {
		let costs = GreatBuildings.Levels[gb]?.FPCosts;
		if (!costs || costs.length < p.level) return null;
		return costs.slice(0, p.level).reduce((sum, c) => sum + c, 0) + p.part * (costs[p.level] || 0);
	},


	/**
	 * { level, fp, needed, max }, max = unlocked levels or null if the game has not sent them.
	 */
	State: (entity) => {
		let state = entity?.state || {}, level = entity?.level || 0, max = Number(entity?.max_level) || 0;
		return { level: level, fp: state.invested_forge_points || 0, needed: state.forge_points_for_level_up || 0, max: max && max >= level ? max : null };
	},


	/**
	 * Records level and paid FP of the own buildings, from the city map the game keeps up to date anyway: a new level at
	 * once, FP at most every few minutes.
	 */
	Snap: async () => {
		if (typeof Tracking === 'undefined' || !Tracking.db) return;
		let rows = [], now = Date.now();
		for (let entity of GBLevels.Entities()) {
			let s = GBLevels.State(entity),
				list = GBLevels.Progress[entity.cityentity_id] ||= [],
				last = list[list.length - 1];
			if (last && last.level === s.level && (last.fp === s.fp || now - last.time < GBLevels.SnapEvery)) continue;
			let row = { gb: entity.cityentity_id, time: now, level: s.level, fp: s.fp, needed: s.needed };
			list.push(row);
			rows.push(row);
		}
		if (!rows.length) return;
		try { await Tracking.db.progress.bulkPut(rows); }
		catch (e) { console.warn('[GBLevels]', e); }
	},


	Num: (n) => n ? FH.HTML.Format(Math.round(n)) : '0',
	// there is little room beside the axis
	AxisNum: (n) => n < 10000 ? GBLevels.Num(n) : InvestChart.Short(n),
	Signed: (n) => (n > 0 ? '+' : '') + GBLevels.Num(n),
	// levels gained, the running one as a part
	Gain: (n) => '+' + n.toLocaleString(FH.t('Local'), { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
	Percent: (n, about) => n === null ? '' : (about ? '≈ ' : '') + Math.round(n) + '%',
	T: (key, values) => FH.helper.str.Replacer(FH.t('Boxes.GBLevels.' + key), values || {}),
	Title: (text) => `title="${FH.HTML.escapeHtml(text)}"`,


	/**
	 * Levels as short ranges: 1, 3-5
	 */
	Ranges: (list) => {
		let out = [];
		for (let n of list) {
			let last = out[out.length - 1];
			if (last && last[1] === n - 1) last[1] = n;
			else out.push([n, n]);
		}
		return out.map(r => r[0] === r[1] ? r[0] : r[0] + '–' + r[1]).join(', ');
	},


	/**
	 * { view, gb, value, sort, dir, top }: top = buildings always shown in the overview, gb = '' for all (donors), value = level | fp (overview, view 'history'), sort
	 * ('' = neutral: most FP first) and dir (donors)
	 */
	Load: () => {
		let s = Object.assign({ view: 'gbs', gb: '', value: 'fp', sort: '', dir: -1, top: [] }, JSON.parse(FH.Storage.getItem(GBLevels.StorageKey) || '{}'));
		delete s.mode;
		delete s.step;
		if (s.value !== 'level') s.value = 'fp';
		return s;
	},


	Set: (change) => {
		FH.Storage.setItem(GBLevels.StorageKey, JSON.stringify(Object.assign(GBLevels.Load(), change)));
		GBLevels.Show();
		if (change.view) GBLevels.ScrollToOpen();
	},


	/**
	 * Replaces the content of the My GBs tab.
	 */
	Show: () => {
		let $tab = $('#invest-mygbs');
		if (!$tab.length) return;
		FH.HTML.AddCssFile('gblevels');

		// a newly opened box starts with the plain list
		if (GBLevels.Observed !== document.getElementById('InvestmentBody')) {
			GBLevels.Reset();
		}

		GBLevels.AddBuilt();
		let s = GBLevels.Load(),
			gbs = Investment.ProgressList.map(e => ({ id: e.CeId, name: e.Name, entry: e, levels: GBLevels.Levels(e.CeId, e.NewLevel).map(v => Object.assign(v, { name: e.Name })) }));
		if (!gbs.some(g => g.id === s.gb)) s.gb = '';

		let shown = s.gb && s.view === 'donors' ? gbs.filter(g => g.id === s.gb) : gbs,
			sum = GBLevels.Sum(shown.flatMap(g => g.levels)),
			esc = FH.HTML.escapeHtml, t = GBLevels.T,
			button = (key, value, label, tip) => `<button class="btn btn-slim${String(s[key]) === String(value) ? ' btn-active' : ''}" data-set="${key}" data-value="${value}"${tip ? ' ' + GBLevels.Title(tip) : ''}>${label}</button>`,
			h = [];
		GBLevels.Charts = [];

		let gaps = GBLevels.Gaps(gbs),
			open = gaps.reduce((n, g) => n + g.levels.length, 0);
		$('.investment-tabs .tab-mygbs a').toggleClass('gbl-warn', open > 0).attr('title', open ? t('CheckDesc', { n: open }) : '');

		h.push(`<div class="gbl-bar is-bar dark-bg"><span class="btn-group">${button('view', 'gbs', t('View.GBs'))}${button('view', 'donors', t('View.Donors'))}${button('view', 'history', t('View.Overview'))}</span>`);
		if (s.view === 'donors') {
			h.push(`<select class="gbl-gb"><option value="">${t('Total')}</option>${gbs.slice().sort((a, b) => a.name.localeCompare(b.name)).map(g => `<option value="${esc(g.id)}"${g.id === s.gb ? ' selected' : ''}>${esc(g.name)} (${g.levels.length - 1})</option>`).join('')}</select>`);
		}
		if (s.view === 'history') {
			h.push(`<span class="btn-group">${button('value', 'fp', 'FP', t('Value.fpDesc'))}${button('value', 'level', t('Value.level'))}</span>`);
		}
		if (open || GBLevels.Check) h.push(`<button class="btn btn-slim gbl-check${GBLevels.Check ? ' btn-active' : ''}" ${GBLevels.Title(t('CheckDesc', { n: open }))}>${open ? `⚠ ${t('Check', { n: open })}` : '✓'}</button>`);
		let support = n => n.toLocaleString(FH.t('Local'));
		let factor = key => `<span class="gbl-factor${GBLevels.Factor(key) !== GBLevels[key] ? ' changed' : ''}" data-factor="${key}">${support(GBLevels.Factor(key))}</span>`;
		h.push(`<span class="gbl-sum"><span class="gbl-support" ${GBLevels.Title(t('SupportDesc', { bronze: support(GBLevels.Factor('Support')), gold: support(GBLevels.Factor('SupportGold')) }) + '\n' + t('SupportEdit', { bronze: support(GBLevels.Support), gold: support(GBLevels.SupportGold) }))}><i class="bronze"></i>${factor('Support')} <i class="gold"></i>${factor('SupportGold')}</span><span ${GBLevels.Title([t('OwnDesc')].concat(GBLevels.KnownText(sum)).join('\n'))}>${t('Own')} <strong>${GBLevels.Percent(sum.share, sum.done < sum.levels) || '–'}</strong></span><span ${GBLevels.Title(t('GiftDesc'))}>${t('Gift')} <strong class="success">${GBLevels.Signed(sum.gift)}</strong></span></span></div>`);
		h.push(`<div class="gbl-view">${GBLevels.Check ? GBLevels.CheckHtml(gaps) : s.view === 'donors' ? GBLevels.DonorsHtml(shown, s) : s.view === 'history' ? GBLevels.HistoryHtml(shown, s) : GBLevels.GBsHtml(shown)}</div>`);

		$tab.html(h.join(''));
		GBLevels.Bind($tab);
		GBLevels.Fit();
	},


	/**
	 * How complete the recording is, only for tooltips: it must not look like the level.
	 */
	KnownText: (sum, list) => {
		let tip = [];
		if (sum.done === sum.levels) return tip;
		if (sum.done) tip.push(GBLevels.T('Final', { n: sum.done }));
		if (sum.part) tip.push(list ? GBLevels.T('PartList', { levels: GBLevels.Ranges(sum.parts) }) : GBLevels.T('Part', { n: sum.part }));
		if (sum.missing.length) tip.push(list ? GBLevels.T('MissingList', { levels: GBLevels.Ranges(sum.missing) }) : GBLevels.T('Missing', { n: sum.missing.length }));
		tip.push(GBLevels.T('OpenHint'));
		return tip;
	},


	/**
	 * Finished levels whose FP are not completely known: { name, levels: [numbers], fp }, e.g. because others finished
	 * them while the player did not look.
	 */
	Gaps: (gbs) => gbs.map(g => {
		let levels = g.levels.filter(v => v.state === 'none' || v.state === 'part');
		return { name: g.name, levels: levels.map(v => v.level), fp: levels.reduce((sum, v) => sum + (v.state === 'none' ? v.cost : v.open), 0) };
	}).filter(g => g.levels.length),


	CheckHtml: (gaps) => {
		let t = GBLevels.T;
		if (!gaps.length) return `<div class="gbl-empty">✓ ${t('CheckDone')}</div>`;
		return `<div class="gbl-how">${t('CheckHow')}</div><table class="foe-table slim gbl-gaps"><thead class="sticky"><tr><th>${FH.t('Boxes.GreatBuildings.GreatBulding')}</th><th>${t('CheckLevels')}</th><th>${t('CheckFP')}</th></tr></thead><tbody>${gaps.map(g => `<tr><td>${FH.HTML.escapeHtml(g.name)}</td><td><strong>${GBLevels.Ranges(g.levels)}</strong></td><td>${GBLevels.Num(g.fp)}</td></tr>`).join('')}</tbody></table>`;
	},


	GBsHtml: (gbs) => {
		let t = GBLevels.T, num = GBLevels.Num, title = GBLevels.Title,
			h = [`<table class="foe-table slim gbl-gbs"><thead class="sticky"><tr><th>${FH.t('Boxes.GreatBuildings.GreatBulding')}</th><th class="gbl-goldcol${GBLevels.GoldOnly ? ' on' : ''}" data-goldfilter ${title(t('GoldFilterDesc'))}>★</th><th ${title(t('LevelDesc'))}>${FH.t('Boxes.GreatBuildings.Level')}</th><th>${FH.t('Boxes.GreatBuildingsProgress.Progress')}</th><th ${title(t('NewDesc'))}>${FH.t('Boxes.GreatBuildingsProgress.DeltaFP')}</th><th ${title(t('OwnDesc'))}>${t('Own')}</th><th ${title(t('GiftDesc'))}>${t('Gift')}</th><th>${FH.t('Boxes.GreatBuildingsProgress.Donators')}</th></tr></thead><tbody>`];
		if (!gbs.length) return `<div class="gbl-empty">${t('NoGBs')}</div>`;
		let goldCell = id => `<td class="gbl-goldcol">${GBLevels.IsGold(id) ? '★' : ''}</td>`;
		for (let g of gbs.filter(g => !GBLevels.GoldOnly || GBLevels.IsGold(g.id))) {
			let sum = GBLevels.Sum(g.levels), e = g.entry,
				state = GBLevels.State(GBLevels.Entity(g.id)),
				needed = state.needed || e.Needed || 0,
				paid = state.needed ? state.fp : e.NewFP || 0,
				level = g.levels.length - 1,
				open = g.id === GBLevels.Open;
			h.push(`<tr class="gbl-row${e.Changed ? ' changed' : ''}${open ? ' open' : ''}" data-gb="${FH.HTML.escapeHtml(g.id)}" ${title(t('RowDesc'))}>
				<td>${FH.HTML.escapeHtml(g.name)}</td>${goldCell(g.id)}
				<td>${e.PrevLevel !== null && e.PrevLevel < level ? `<span class="leveled">${e.PrevLevel} → ${level}</span>` : level}${state.max ? ` <span class="gbl-max">/ ${state.max}</span>` : ''}${sum.done < sum.levels ? ` <span class="gbl-gap" ${title(GBLevels.KnownText(sum, true).join('\n'))}>⚠</span>` : ''}</td>
				<td class="progress"><div class="progbar" style="width: ${needed ? Math.min(paid / needed * 100, 100) : 0}%"></div> ${num(paid)} / ${num(needed)}</td>
				<td>${e.Changed && e.DeltaFP ? `<strong class="success">${GBLevels.Signed(e.DeltaFP)}</strong>` : ''}</td>
				<td ${title(GBLevels.KnownText(sum, true).join('\n'))}>${GBLevels.Percent(sum.share, sum.done < sum.levels)}</td>
				<td>${sum.gift ? `<strong class="success">${GBLevels.Signed(sum.gift)}</strong>` : ''}</td>
				<td>${sum.players.size || ''}</td>
			</tr>`);
			if (open) h.push(`<tr class="gbl-detail"><td colspan="8">${GBLevels.DetailHtml(g)}</td></tr>`);
		}
		// every other GB of the game, pale, to look at its costs and effects (wish of the user, 20.12.2026)
		let built = new Set(gbs.map(g => g.id)),
			missing = Object.keys(GreatBuildings.Levels || {}).filter(id => !built.has(id) && FH.Main.CityEntities?.[id] && (!GBLevels.GoldOnly || GBLevels.IsGold(id)))
				.map(id => ({ id: id, name: FH.Main.CityEntities[id].name || id, entry: { NewLevel: 0 }, levels: [], missing: true }))
				.sort((a, b) => a.name.localeCompare(b.name));
		if (missing.length) h.push(`<tr class="gbl-missing-head"><td colspan="8">${t('NotBuilt', { n: missing.length })}</td></tr>`);
		for (let g of missing) {
			let open = g.id === GBLevels.Open, first = GreatBuildings.Levels[g.id]?.FPCosts?.[0];
			h.push(`<tr class="gbl-row gbl-missing${open ? ' open' : ''}" data-gb="${FH.HTML.escapeHtml(g.id)}" ${title(t('MissingDesc'))}>
				<td>${FH.HTML.escapeHtml(g.name)}</td>${goldCell(g.id)}<td>–</td><td class="progress">${first ? '0 / ' + num(first) : ''}</td><td></td><td></td><td></td><td></td></tr>`);
			if (open) h.push(`<tr class="gbl-detail"><td colspan="8">${GBLevels.DetailHtml(g)}</td></tr>`);
		}
		return h.join('') + '</tbody></table>';
	},


	/**
	 * Content of an opened building: planned cost, effects, gold effects, three panels that share the width (recorded cost
	 * per level and level over time are gone, wish of the user, 20.12.2026).
	 */
	DetailHtml: (g) => {
		let t = GBLevels.T, num = GBLevels.Num,
			level = FH.t('Boxes.GreatBuildings.Level'),
			levelTitle = v => `${level} ${v}`,
			chart = (title, html) => `<div class="gbl-panel"><div class="gbl-legend">${title}</div>${html}</div>`,
			h = [];

		// what the levels cost, from the running one (marked) to Ahead levels later (wish of the user, 20.12.2026); hover shows
		// the points in all level charts of the building (sync)
		let now = g.levels.length, plan = GBLevels.Plan(g.id, now).filter(v => v.level >= now), planMax = Math.max(...plan.map(v => v.cost), 1),
			planText = value => v => { let x = plan.find(p => p.level === v); return x ? num(value(x)) + ' FP' : null; };
		h.push(chart(`${t('Plan')} · <span class="gbl-key" ${GBLevels.Title(t('CostDesc'))}><i style="background: ${GBLevels.PlanColors.cost}"></i>${t('CostAll')}</span> · <span class="gbl-key" ${GBLevels.Title(t('PlanDesc'))}><i style="background: ${GBLevels.PlanColors.own}"></i>${t('PlanOwn')}</span> · <span>${t('PlanNext', { n: GBLevels.Ahead })}</span>`, plan.length ? GBLevels.Chart({
			x: plan.length > 1 ? [now, plan[plan.length - 1].level] : [now - 1, now + 1], title: v => levelTitle(v) + (v === now ? ' · ' + t('State.run') : ''), y: [0, planMax], xTicks: GBLevels.Ticks(now, plan[plan.length - 1].level, 5, true).map(n => ({ v: n, text: n })),
			yTicks: GBLevels.Ticks(0, planMax, 4).map(n => ({ v: n, text: GBLevels.AxisNum(n) })), mark: now, gold: GBLevels.IsGold(g.id) ? 100 : null, sync: g.id,
			// from the running level up to the one under the mouse
			sum: v => {
				let part = plan.filter(p => p.level >= now && p.level <= v);
				return v < now || !part.length ? null : { title: t('SumFrom', { from: now, to: v }), rows: [
					[t('CostAll'), GBLevels.PlanColors.cost, part.reduce((n, p) => n + p.cost, 0)],
					[t('PlanOwn'), GBLevels.PlanColors.own, part.reduce((n, p) => n + p.own, 0)]
				] };
			},
			lines: [
				{ name: t('CostAll'), color: GBLevels.PlanColors.cost, text: planText(v => v.cost), points: plan.map(v => ({ x: v.level, y: v.cost })) },
				{ name: t('PlanOwn'), color: GBLevels.PlanColors.own, text: planText(v => v.own), points: plan.map(v => ({ x: v.level, y: v.own })) }
			]
		}) : `<div class="gbl-empty">${t('NoPlan')}</div>`));

		// effects over all levels, then the gold tier in place of the cost (wish of the user, 20.12.2026): only the first line is
		// drawn with its own Y axis, the built level is the dashed mark, no blue box any more
		let built = g.entry?.NewLevel || 0, fx = GBLevels.Effects(g.id),
			fxChart = (list, from) => {
				let e = list[0], end = Math.max(...list.map(f => f.points[f.points.length - 1].x)), top = Math.max(...e.points.map(p => p.y), 1e-9),
					ticks = GBLevels.Ticks(0, top, 3);
				return GBLevels.Chart({
					x: [from, Math.max(end, from + 1)], title: levelTitle, y: [0, Math.max(ticks[ticks.length - 1], top)], mark: built >= from && built <= end ? built : null, sync: g.id,
					xTicks: GBLevels.Ticks(from, end, 5, true).map(n => ({ v: n, text: n })),
					yTicks: ticks.map(n => ({ v: n, text: GBLevels.AxisNum(n) + (e.unit === '%' ? '%' : '') })),
					lines: list.map(f => ({ name: f.label + (f.unit === '%' ? ' %' : ''), color: f.color, hidden: !f.draw, text: v => GBLevels.FxText(f, f.points.find(p => p.x === v)?.y), points: f.points }))
				});
			},
			fxTitle = (key, list) => `${t(key)}${list.length ? ` <span><i style="background: ${list[0].color}"></i>${FH.HTML.escapeHtml(list[0].label)}</span>` : ''}`;
		h.push(chart(fxTitle('Effects', fx.base), fx.base.length ? fxChart(fx.base, 0) : `<div class="gbl-empty">${t(GBLevels.Bonuses?.gbs?.[g.id] ? 'NoEffectsLeft' : 'NoEffects')}</div>`));
		h.push(chart(fxTitle('Gold', fx.gold), fx.gold.length ? fxChart(fx.gold, 100) : `<div class="gbl-empty">${t('NoGold')}</div>`));

		return `<div class="gbl-open">${g.missing ? '' : GBLevels.GoalHtml(g)}<div class="gbl-panels">${h.join('')}</div></div>`;
	},


	/**
	 * Cost of every level from the table of the game up to Ahead levels after the running one, own = what is left to pay
	 * when every place is taken with the usual support. Empty for buildings without a table.
	 */
	Plan: (gb, running) => {
		let costs = GreatBuildings.Levels[gb]?.FPCosts || [];
		return costs.slice(0, running + GBLevels.Ahead).map((cost, i) => ({
			level: i + 1, cost: cost,
			own: Math.max(cost - GreatBuildings.GetLevelRewards(gb, i).reduce((sum, r) => sum + FH.Main.round(r * GBLevels.SupportOf(gb, i + 1)), 0), 0)
		}));
	},


	/**
	 * Goal with a deadline per building (wish of the user, 20.12.2026: Arc 80 within 14 days). Saved as { level, from, until },
	 * dates as YYYY-MM-DD, until counts as a whole day.
	 */
	GoalKey: 'GBLevelsGoals',
	Editing: null,
	Day: 86400000,
	Goals: () => JSON.parse(FH.Storage.getItem(GBLevels.GoalKey) || '{}') || {},
	SetGoal: (gb, goal) => {
		let all = GBLevels.Goals();
		if (goal) all[gb] = goal;
		else delete all[gb];
		FH.Storage.setItem(GBLevels.GoalKey, JSON.stringify(all));
		GBLevels.Editing = null;
		GBLevels.Refresh();
	},
	DateOf: (text, end) => {
		let [y, m, d] = String(text || '').split('-').map(Number);
		return y && m && d ? new Date(y, m - 1, d + (end ? 1 : 0)).getTime() : null;
	},


	/**
	 * Way to the goal: FP left (all FP, patrons too: the level is done only with all of them), FP needed per day up to the
	 * deadline, real pace from the recorded progress (last 3 days and since the start), the level that pace reaches by the
	 * deadline, blueprints from the BP tab. Null without cost table or building.
	 */
	Pace: (g, goal) => {
		let costs = GreatBuildings.Levels[g.id]?.FPCosts, entity = GBLevels.Entity(g.id);
		if (!costs || !entity) return null;
		let s = GBLevels.State(entity), now = Date.now(), day = GBLevels.Day,
			to = Math.min(goal.level, costs.length),
			from = GBLevels.DateOf(goal.from), until = GBLevels.DateOf(goal.until, true),
			sum = n => costs.slice(0, n).reduce((a, c) => a + c, 0),
			have = sum(s.level) + s.fp, total = sum(to), rest = Math.max(total - have, 0),
			points = GBLevels.Times(g.id, g.levels),
			// FP per day since a time; the first recorded point when there is none before it
			since = time => {
				let p = points.filter(p => p.t <= time).pop() || points[0], paid = p ? GBLevels.Paid(g.id, p) : null;
				return !p || paid === null || now - p.t < day / 4 ? null : { rate: Math.max(have - paid, 0) / (now - p.t) * day, t: p.t };
			},
			recent = since(now - 3 * day), start = from ? since(from) : null,
			left = until ? (until - now) / day : null,
			reach = value => { let lvl = 0, acc = 0; while (lvl < costs.length && acc + costs[lvl] <= value) acc += costs[lvl++]; return lvl; },
			bp = typeof InvestBP !== 'undefined' ? InvestBP.Goal(g.id, s.level, s.max, to) : null,
			stock = typeof InvestDepth !== 'undefined' ? InvestDepth.Snaps[g.id]?.at(-1)?.c : undefined;
		return {
			to: to, level: s.level, rest: rest, done: s.level >= to,
			own: GBLevels.Plan(g.id, to).filter(p => p.level > s.level && p.level <= to).reduce((n, p) => n + p.own, 0),
			need: left > 0 ? rest / left : null, left: left, recent: recent, start: start,
			dayNo: from ? Math.floor((now - from) / day) + 1 : null, days: from && until ? Math.round((until - from) / day) : null,
			forecast: recent && left > 0 ? reach(have + recent.rate * left) : null,
			bpNeed: bp ? bp.needC : null, bpHave: stock === undefined ? null : stock
		};
	},


	/**
	 * One line above the panels of an opened building: the goal, or a field to set it.
	 */
	GoalHtml: (g) => {
		let t = GBLevels.T, num = GBLevels.Num, esc = FH.HTML.escapeHtml, goal = GBLevels.Goals()[g.id],
			date = text => moment(GBLevels.DateOf(text)).format('DD.MM.');
		if (GBLevels.Editing === g.id) {
			let level = (g.entry?.NewLevel || 0), today = moment().format('YYYY-MM-DD'),
				v = goal || { level: Math.ceil((level + 1) / 10) * 10, from: today, until: moment().add(13, 'days').format('YYYY-MM-DD') };
			return `<div class="gbl-goal edit">🎯 ${t('Goal.Level')} <input type="number" min="1" data-k="level" value="${esc(v.level)}"> ${t('Goal.From')} <input type="date" data-k="from" value="${esc(v.from)}"> ${t('Goal.Until')} <input type="date" data-k="until" value="${esc(v.until)}" ${GBLevels.Title(t('Goal.UntilDesc'))}> <button class="btn btn-slim" data-goal-save>✓</button> <button class="btn btn-slim" data-goal-cancel>↩</button>${goal ? ` <button class="btn btn-slim" data-goal-del ${GBLevels.Title(t('Goal.Delete'))}>✕</button>` : ''}</div>`;
		}
		if (!goal) return `<div class="gbl-goal empty" data-goal>🎯 ${t('Goal.Set')}</div>`;
		let p = GBLevels.Pace(g, goal);
		if (!p) return `<div class="gbl-goal" data-goal>🎯 → ${esc(goal.level)} · ${t('Goal.NoData')}</div>`;
		let head = `🎯 → <strong>${p.to}</strong> · ${date(goal.from)}–${date(goal.until)}${p.dayNo && p.days ? ` (${t('Goal.Day', { n: Math.min(Math.max(p.dayNo, 0), p.days), of: p.days })})` : ''}`;
		if (p.done) return `<div class="gbl-goal" data-goal>${head} · <strong class="success">${t('Goal.Done')} ✓</strong></div>`;
		let ok = p.recent && p.need !== null && p.recent.rate >= p.need,
			tip = [t('Goal.Desc'),
				`${t('Goal.Rest')}: ${num(p.rest)} FP (${t('PlanOwn')} ≈ ${num(p.own)} FP)`,
				p.need !== null ? `${t('Goal.Need')}: ${num(p.need)} FP / ${t('Goal.PerDay')} · ${t('Goal.Left', { n: p.left.toLocaleString(FH.t('Local'), { maximumFractionDigits: 1 }) })}` : t('Goal.Over'),
				p.recent ? `${t('Goal.Recent')}: ${num(p.recent.rate)} FP / ${t('Goal.PerDay')}` : '',
				p.start ? `${t('Goal.SinceStart', { date: moment(p.start.t).format('DD.MM. HH:mm') })}: ${num(p.start.rate)} FP / ${t('Goal.PerDay')}` : '',
				p.bpNeed !== null ? `${t('Goal.BP')}: ${p.bpHave === null ? '?' : num(p.bpHave)} / ${num(p.bpNeed)} (${t('Goal.BPDesc')})` : '',
				t('Goal.Edit')].filter(Boolean).join('\n');
		return `<div class="gbl-goal" data-goal ${GBLevels.Title(tip)}>${head}`
			+ ` · ${t('Goal.Rest')} <strong>${num(p.rest)}</strong> FP`
			+ (p.need !== null ? ` · ${t('Goal.Need')} <strong>${num(p.need)}</strong>/${t('Goal.Day1')}` : ` · <span class="danger">${t('Goal.Over')}</span>`)
			+ ` · ${t('Goal.Recent3')} <strong class="${p.recent ? (ok ? 'success' : 'danger') : ''}">${p.recent ? num(p.recent.rate) : '–'}</strong>/${t('Goal.Day1')}`
			+ (p.forecast !== null ? ` · ${t('Goal.Forecast')} <strong class="${p.forecast >= p.to ? 'success' : 'danger'}">${p.forecast}</strong>` : '')
			+ (p.bpNeed ? ` · BP <span class="${p.bpHave !== null && p.bpHave >= p.bpNeed ? 'success' : 'gbl-goal-warn'}">${p.bpHave === null ? '?' : num(p.bpHave)} / ${num(p.bpNeed)}</span>` : '')
			+ `</div>`;
	},


	LevelText: (p) => `${FH.t('Boxes.GreatBuildings.Level')} ${p.level}${p.part ? ` (+${Math.floor(p.part * 100)}%)` : ''}`,


	/**
	 * Text of the last recorded state at a time, from all points and not only the drawn ones.
	 */
	Last: (points, text) => (time) => {
		let p = points.filter(p => p.t <= time).pop();
		return p ? text(p) : null;
	},


	/**
	 * Round numbers between two values, at most about count of them.
	 */
	Ticks: (from, to, count, whole) => {
		let raw = Math.max((to - from) / count, 1e-9),
			base = 10 ** Math.floor(Math.log10(raw)),
			step = [1, 2, 5, 10].map(n => n * base).find(n => n >= raw * 0.999),
			out = [];
		if (whole) step = Math.max(Math.round(step), 1);
		for (let i = Math.ceil(from / step - 1e-9); i * step <= to + 1e-9; i++) out.push(i * step);
		return out;
	},


	/**
	 * Full hours or days between two times, at most count of them.
	 */
	TimeTicks: (from, to, count) => {
		let hours = [0.25, 0.5, 1, 2, 3, 6, 12, 24, 48, 72, 168, 336, 720, 2160, 4320, 8760].find(h => (to - from) / (h * 36e5) <= count) || 17520,
			t = moment(from).startOf('day'), out = [];
		while (t.valueOf() <= to) {
			if (t.valueOf() >= from) out.push({ v: t.valueOf(), text: t.format(t.hour() || t.minute() ? 'HH:mm' : 'DD.MM.') });
			if (hours < 24) t.add(hours * 60, 'minutes');
			else t.add(hours / 24, 'days');
		}
		return out;
	},


	/**
	 * Lines over time, the value axis holds whole levels or FP.
	 */
	TimeChart: (lines, from, to, count, whole, zero, head) => {
		let values = lines.flatMap(l => l.points.map(p => p.y)),
			low = zero ? 0 : Math.min(...values), top = Math.max(...values);
		if (whole) {
			low = Math.floor(low);
			top = Math.max(Math.ceil(top), low + 1);
		}
		top = Math.max(top, low + 1);
		return GBLevels.Chart({ head: head, title: v => moment(v).format('DD.MM.YY HH:mm'), x: [from, Math.max(to, from + 60000)], y: [low, top], xTicks: GBLevels.TimeTicks(from, to, count), yTicks: GBLevels.Ticks(low, top, 4, whole).map(n => ({ v: n, text: GBLevels.AxisNum(n) })), lines: lines });
	},


	/**
	 * At most about 30 of the real points, evenly over the whole time, the first and the last one always: enough for the
	 * width of the chart, with more of them the line would only tremble. Everything stays in the database.
	 */
	Thin: (points) => {
		if (points.length < 3) return points;
		let from = points[0].t, size = Math.max((points[points.length - 1].t - from) / 30, 1), out = [], slot = -1;
		for (let p of points) {
			let k = Math.ceil((p.t - from) / size);
			if (k === slot && out.length > 1) out.pop();
			out.push(p);
			slot = k;
		}
		return out;
	},


	/**
	 * Smooth line through every point (monotone cubic, Fritsch-Carlson): it never swings above or below two neighbours, so
	 * a level can not seem to sink. points = [[x, y]]
	 */
	Path: (points) => {
		let p = points.filter((a, i) => i === points.length - 1 || points[i + 1][0] - a[0] > 1e-6),
			n = p.length, f = v => v.toFixed(2);
		if (n < 2) return '';
		let dx = [], slope = [], m = [];
		for (let i = 0; i < n - 1; i++) {
			dx.push(p[i + 1][0] - p[i][0]);
			slope.push((p[i + 1][1] - p[i][1]) / dx[i]);
		}
		for (let i = 0; i < n; i++) {
			let a = slope[i - 1], b = slope[i];
			if (i === 0) m.push(b);
			else if (i === n - 1) m.push(a);
			else if (a * b <= 0) m.push(0);
			else {
				let w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
				m.push((w1 + w2) / (w1 / a + w2 / b));
			}
		}
		let d = `M${f(p[0][0])},${f(p[0][1])}`;
		for (let i = 0; i < n - 1; i++) {
			let h = dx[i] / 3;
			d += `C${f(p[i][0] + h)},${f(p[i][1] + m[i] * h)} ${f(p[i + 1][0] - h)},${f(p[i + 1][1] - m[i + 1] * h)} ${f(p[i + 1][0])},${f(p[i + 1][1])}`;
		}
		return d;
	},


	/**
	 * Line chart that takes the size of its parent. x, y = [from, to], ticks { v, text }, title(x) = first line of the tooltip, head = behind it,
	 * lines { name, color, text, points }, points { x, y }, text(x) = value for the tooltip or null,
	 * mark = x of a pale line, gold = x of a thin light line (level 100 of a gold tier), sync = key: hover shows cross and dots in every chart with it. No dots except under the mouse, a line of one point is a dot. Every line
	 * has a pale area below it.
	 */
	Chart: (c) => {
		let id = GBLevels.Charts.push(c) - 1,
			x = v => (v - c.x[0]) / (c.x[1] - c.x[0]) * 100,
			y = v => 100 - (v - c.y[0]) / (c.y[1] - c.y[0]) * 100,
			fills = [], paths = [];
		c.lines.forEach((l, i) => {
			let path = GBLevels.Path(l.points.map(p => [x(p.x), y(p.y)]));
			if (!path) return;
			// only in the tooltip (side effects)
			if (l.hidden) return;
			// they lie on top of each other: many of them are paler
			fills.push(`<linearGradient id="gbl-fill-${id}-${i}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100"><stop stop-color="${l.color}" stop-opacity="${c.lines.length > 1 ? Math.max(Math.min(1.2 / c.lines.length, 0.24), 0.08) : 0.4}"/><stop offset="1" stop-color="${l.color}" stop-opacity="0"/></linearGradient><path d="${path}L${x(l.points[l.points.length - 1].x)},100L${x(l.points[0].x)},100Z" fill="url(#gbl-fill-${id}-${i})"/>`);
			paths.push(`<path class="line" d="${path}" stroke="${l.color}"/>`);
		});
		return `<div class="gbl-lines" data-chart="${id}">
			${c.yTicks.map(n => `<span class="gbl-y" style="top: ${y(n.v)}%">${n.text}</span><hr${n.v === 0 ? ' class="zero"' : ''} style="top: ${y(n.v)}%">`).join('')}
			${c.xTicks.map(n => `<span class="gbl-x" style="left: ${x(n.v)}%">${n.text}</span>`).join('')}
			${c.mark ? `<div class="gbl-now" style="left: ${x(c.mark)}%"></div>` : ''}
			${c.gold && c.gold > c.x[0] && c.gold <= c.x[1] ? `<div class="gbl-gold" style="left: ${x(c.gold)}%"></div>` : ''}
			<svg viewBox="0 0 100 100" preserveAspectRatio="none">${fills.join('')}${paths.join('')}</svg>
			${c.lines.filter(l => l.points.length === 1).map(l => `<i class="gbl-dot single" style="left: ${x(l.points[0].x)}%; top: ${y(l.points[0].y)}%; background: ${l.color}"></i>`).join('')}</div>`;
	},


	/**
	 * Values of all lines at the drawn point next to the mouse, like the tooltip of the statistics.
	 */
	Hover: (el, mouseX) => {
		let c = GBLevels.Charts[el.dataset.chart], area = el.getBoundingClientRect(),
			mouse = c.x[0] + (mouseX - area.left) / area.width * (c.x[1] - c.x[0]),
			at = c.lines.flatMap(l => l.points.map(p => p.x)).reduce((best, x) => best === null || Math.abs(x - mouse) < Math.abs(best - mouse) ? x : best, null),
			box = el.closest('.gbl-open, .gbl-history');
		GBLevels.Leave();
		if (at === null || !box) return;
		let left = (at - c.x[0]) / (c.x[1] - c.x[0]) * 100,
			dots = c.lines.filter(l => !l.hidden).flatMap(l => l.points.filter(p => p.x === at).map(p => `<i class="gbl-dot gbl-hover" style="left: ${left}%; top: ${100 - (p.y - c.y[0]) / (c.y[1] - c.y[0]) * 100}%; background: ${l.color}"></i>`)),
			rows = c.lines.map(l => [l, l.text(at)]).filter(r => r[1] !== null);
		$(el).append(`<div class="gbl-cross gbl-hover" style="left: ${left}%"></div>` + dots.join(''));
		// the same level in the other charts of the building, without a second tooltip
		if (c.sync) $(box).find('.gbl-lines[data-chart]').not(el).each(function () {
			let o = GBLevels.Charts[this.dataset.chart];
			if (!o || o.sync !== c.sync || at < o.x[0] || at > o.x[1]) return;
			let l2 = (at - o.x[0]) / (o.x[1] - o.x[0]) * 100;
			$(this).append(`<div class="gbl-cross gbl-hover" style="left: ${l2}%"></div>` + o.lines.filter(l => !l.hidden).flatMap(l => l.points.filter(p => p.x === at).map(p => `<i class="gbl-dot gbl-hover" style="left: ${l2}%; top: ${100 - (p.y - o.y[0]) / (o.y[1] - o.y[0]) * 100}%; background: ${l.color}"></i>`)).join(''));
		});

		let sum = c.sum?.(at),
			sumHtml = sum ? `<div class="gbl-tip-sum"><small>${sum.title}</small>${sum.rows.map(([name, color, n]) => `<div><i style="background: ${color}"></i><span class="gbl-name">${FH.HTML.escapeHtml(name)}</span>: ${GBLevels.Num(n)} FP</div>`).join('')}</div>` : '',
			$tip = $(`<div class="gbl-tip gbl-hover"><b>${c.title(at)}</b>${c.head ? ` <small>${c.head}</small>` : ''}${rows.map(([l, text]) => `<div><i style="background: ${l.color}"></i><span class="gbl-name">${FH.HTML.escapeHtml(l.name)}</span>: ${text}</div>`).join('')}${sumHtml}</div>`).appendTo(box),
			frame = box.getBoundingClientRect(),
			x = area.left - frame.left + area.width * left / 100,
			width = $tip.outerWidth();
		// beside the line, never outside of the box
		$tip.css({
			left: Math.max(x + 10 + width > frame.width ? x - 10 - width : x + 10, 0) + 'px',
			top: Math.max(Math.min(area.top - frame.top, frame.height - $tip.outerHeight()), 0) + 'px'
		});
	},


	Leave: () => $('#invest-mygbs .gbl-hover').remove(),


	DonorsHtml: (gbs, s) => {
		let t = GBLevels.T, num = GBLevels.Num, title = GBLevels.Title, esc = FH.HTML.escapeHtml,
			list = GBLevels.Donors(gbs.flatMap(g => g.levels)).map(d => Object.assign(d, { relation: GBLevels.RelationOf(d) })),
			// paid and missing FP share one scale
			max = Math.max(...list.map(d => d.fp - d.less), 1),
			all = list.reduce((sum, d) => sum + d.fp, 0),
			head = (key, label, tip) => `<th class="gbl-sort${s.sort === key ? ' on' : ''}" data-sort="${key}"${tip ? ' ' + title(tip) : ''}>${label}${s.sort === key ? (s.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`,
			// nobody special last
			rel = d => d.relation.tags.map(x => x.text).join(' ') || '\uffff',
			tip = d => {
				let lines = [t('ShareDesc', { percent: Math.round(d.fp / all * 100) }), `${t('Paid')}: ${num(d.fp)} FP`];
				if (d.gift) lines.push(t('OfThat', { gift: num(d.gift) }));
				if (d.less) lines.push(t('LessBar', { less: num(-d.less) }));
				return lines.join('\n');
			};
		if (!list.length) return `<div class="gbl-empty">${t('OpenHint')}</div>`;

		list.sort((a, b) => s.sort && s.dir * (s.sort === 'name' ? a.name.localeCompare(b.name) : s.sort === 'rel' ? rel(a).localeCompare(rel(b)) : a[s.sort] - b[s.sort]) || b.fp - a.fp);
		return `<table class="foe-table slim gbl-donors"><thead class="sticky"><tr>${head('name', FH.t('General.Player'))}${head('rel', t('Rel'), t('RelDesc'))}${head('fp', 'FP', t('FPDesc'))}<th class="gbl-barcol"><span class="gbl-key"><i class="normal"></i>${t('Normal')}</span><span class="gbl-key"><i class="gift"></i>${t('Gift')}</span><span class="gbl-key"><i class="less"></i>${t('Less')}</span></th>${head('places', t('Places'), t('PlacesDesc'))}${head('gift', t('Gift'), t('GiftDesc'))}${head('less', t('Less'), t('LessDesc'))}</tr></thead><tbody>${list.map(d => `<tr>
			<td>${esc(d.name)}</td>
			<td class="gbl-rel${d.relation.old ? ' old' : ''}" ${title(d.relation.tags.length ? d.relation.tags.map(x => x.text).join(', ') + '\n' + t(d.relation.old ? 'RelNow' : 'RelThen') : '')}>${d.relation.tags.map(x => `<i class="${x.cls}"></i>`).join('')}</td>
			<td>${num(d.fp)}</td>
			<td class="gbl-barcol" ${title(tip(d))}><div class="gbl-hbar"><div style="width: ${d.fp / max * 100}%"><i class="normal"></i>${d.gift ? `<i class="gift" style="width: ${d.gift / d.fp * 100}%"></i>` : ''}</div>${d.less ? `<i class="less" style="width: ${-d.less / max * 100}%"></i>` : ''}</div></td>
			<td>${d.places}</td>
			<td ${title(d.gifts.join('\n'))}>${d.gift ? `<strong class="success">${GBLevels.Signed(d.gift)}</strong>` : ''}</td>
			<td>${d.less ? `<strong class="error">${num(d.less)}</strong>` : ''}</td>
		</tr>`).join('')}</tbody></table>`;
	},


	/**
	 * FP of the player and of everybody else in all buildings over time: { points: [{ t, own, others }], unknown }. A level
	 * counts from when its FP were seen, levels without a time count from the beginning. unknown = FP of finished levels
	 * nobody is known for.
	 */
	Totals: (gbs, start, now) => {
		let events = [], unknown = 0;
		for (let g of gbs) {
			let times = GBLevels.Times(g.id, g.levels);
			for (let v of g.levels) {
				if (v.state !== 'run') unknown += v.state === 'none' ? v.cost : v.open;
				if (!v.row) continue;
				let t = v.state === 'done' ? v.row.ran && times.find(p => p.level >= v.level)?.t : v.row.time;
				events.push({ t: Math.max(t || start, start), own: v.own, others: v.normal + v.gift });
			}
		}
		events.sort((a, b) => a.t - b.t);
		let sum = { t: start, own: 0, others: 0 }, points = [Object.assign({}, sum)];
		for (let e of events) {
			sum = { t: e.t, own: sum.own + e.own, others: sum.others + e.others };
			if (points[points.length - 1].t === e.t) points.pop();
			points.push(sum);
		}
		if (sum.t < now) points.push(Object.assign({}, sum, { t: now }));
		return { points: points, own: sum.own, others: sum.others, unknown: unknown };
	},


	/**
	 * All buildings over time from the first record until now with their ranking, beside it the FP of the player and of
	 * everybody else together.
	 */
	HistoryHtml: (gbs, s) => {
		let t = GBLevels.T, esc = FH.HTML.escapeHtml, num = GBLevels.Num, now = Date.now(), fp = s.value === 'fp', lines = [];
		for (let g of gbs) {
			let points = GBLevels.Times(g.id, g.levels), end = points[points.length - 1];
			if (!points.length) continue;
			let paid = GBLevels.Paid(g.id, end);
			if (fp && paid === null) continue;
			let parts = GBLevels.Totals([g], points[0].t, now);
			lines.push({
				id: g.id, name: g.name, since: points[0].t, level: end.level, value: fp ? paid : end.value, gain: end.value - points[0].value, paid: paid,
				points: GBLevels.Thin(points).map(p => ({ x: p.t, y: fp ? GBLevels.Paid(g.id, p) : p.value })),
				text: time => {
					let p = points.filter(x => x.t <= time).pop(), part = parts.points.filter(x => x.t <= time).pop(), sum = p ? GBLevels.Paid(g.id, p) : null,
						// FP of levels that were never opened
						missing = Math.round((sum || 0) - (part?.own || 0) - (part?.others || 0));
					if (!p) return null;
					return `${sum === null ? '' : `<b class="own">${num(part?.own)}</b> / <b class="others">${num(part?.others)}</b> / <b>${num(sum)}</b>${missing > 0 ? ` <small>${num(missing)} ?</small>` : ''} `}(${FH.t('Boxes.GreatBuildings.Level')} ${p.level})`;
				}
			});
		}
		if (!lines.length) return `<div class="gbl-empty">${t('NoTime')}</div>`;

		// same order as the ends of the lines
		lines.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
		// the chosen ones, free places go to the biggest ones
		let top = lines.filter(l => s.top.includes(l.id));
		top = top.concat(lines.filter(l => !top.includes(l))).slice(0, GBLevels.TopLines);
		for (let l of lines) l.on = GBLevels.Shown[l.id] ?? top.includes(l);
		// a building keeps its colour while the order changes, with more buildings than colours only the shown ones get one
		let coloured = lines.length > InvestChart.Colors.length ? lines.filter(l => l.on) : lines.slice().sort((a, b) => a.id.localeCompare(b.id)),
			taken = new Set();
		for (let l of coloured) {
			let slot = GBLevels.Slots[l.id];
			if (taken.has(slot)) delete GBLevels.Slots[l.id];
			else if (slot !== undefined) taken.add(slot);
		}
		for (let l of coloured) {
			if (GBLevels.Slots[l.id] !== undefined) continue;
			let slot = InvestChart.Colors.findIndex((c, i) => !taken.has(i));
			if (slot < 0) break;
			taken.add(slot);
			GBLevels.Slots[l.id] = slot;
		}
		for (let l of lines) l.color = InvestChart.Colors[GBLevels.Slots[l.id]] || InvestChart.Rest;

		let start = Math.min(...lines.map(l => l.since)),
			visible = lines.filter(l => l.on),
			tip = l => GBLevels.Title(`${l.name}: ${FH.t('Boxes.GreatBuildings.Level')} ${l.level}${l.paid === null ? '' : ` · ${num(l.paid)} FP`}\n${t('Since', { date: moment(l.since).format('DD.MM.YY HH:mm') })}: ${GBLevels.Gain(l.gain)} ${t('Levels')}\n${t('LineDesc')}`),
			amount = l => fp ? num(l.paid) : l.level,
			// lines switched on for the moment are only marked in the list
			figures = lines.filter(l => top.includes(l)),
			list = figures.map(l => `<div class="is-figure gbl-rank${l.on ? ' on' : ''}" style="--line: ${l.color}" data-line="${esc(l.id)}" ${tip(l)}><small>${esc(l.name)}</small><b>${amount(l)}</b></div>`).join('')
				+ (lines.length > GBLevels.TopLines ? `<div class="is-figure gbl-more${GBLevels.List ? ' on' : ''}" style="--line: var(--text-highlight)" ${GBLevels.Title(t('MoreDesc'))}><small>${t('Total')}</small><b>${visible.length} / ${lines.length} ${GBLevels.List ? '▴' : '▾'}</b></div>` : ''),
			all = GBLevels.List ? `<div class="gbl-list">${lines.map(l => `<div class="gbl-item${l.on ? ' on' : ''}" data-line="${esc(l.id)}" ${tip(l)}><i style="background: ${l.color}"></i><span>${esc(l.name)}</span><b>${amount(l)}</b></div>`).join('')}</div>` : '',
			totals = GBLevels.Totals(gbs, start, now),
			thin = GBLevels.Thin(totals.points),
			line = (key, color, name) => ({ name: name, color: color, text: GBLevels.Last(totals.points, p => num(p[key]) + ' FP'), points: thin.map(p => ({ x: p.t, y: p[key] })) }),
			total = (name, color, value) => `<div class="is-figure on" style="--line: ${color}"><small>${name}</small><b>${num(value)}</b></div>`,
			unknown = totals.unknown ? '\n' + t('Unknown', { fp: num(totals.unknown) }) : '';
		return `<div class="gbl-history">
			<div class="is-figures gbl-ranks">${list}</div>
			<div class="is-figures gbl-totals" ${GBLevels.Title(t('TotalDesc') + unknown)}>${total(t('Part.own'), '#338ced', totals.own)}${total(t('Others'), '#d28e05', totals.others)}</div>
			<div class="gbl-panel gbl-main"><div class="gbl-legend">${fp ? t('Value.fpDesc') : t('OverTime')}</div>${visible.length ? GBLevels.TimeChart(visible, start, now, 5, !fp, false, `<span class="own">${t('Part.own')}</span> / <span class="others">${t('Others')}</span> / ${t('CostAll')}`) : '<div class="gbl-lines"></div>'}</div>
			<div class="gbl-panel"><div class="gbl-legend">${t('TotalFP')}</div>${GBLevels.TimeChart([line('own', '#338ced', t('Part.own')), line('others', '#d28e05', t('Others'))], start, now, 3, false, true)}</div>
			${all}
		</div>`;
	},


	/**
	 * Opens a building in the list or folds it, an opened one moves to the top.
	 */
	Toggle: (gb) => {
		GBLevels.Open = GBLevels.Open === gb ? null : gb;
		GBLevels.Editing = null;
		if (GBLevels.Open && typeof InvestDepth !== 'undefined' && !Object.keys(InvestDepth.Snaps).length && !GBLevels.BPLoading) {
			GBLevels.BPLoading = true;
			InvestDepth.LoadBlueprints().then(() => GBLevels.Refresh()).catch(e => console.warn('[GBLevels]', e));
		}
		GBLevels.Refresh();
		GBLevels.ScrollToOpen();
	},


	ScrollToOpen: () => {
		let body = document.getElementById('InvestmentBody'),
			row = body?.querySelector('.gbl-row.open');
		if (row) body.scrollTop += row.getBoundingClientRect().top - body.querySelector('.gbl-gbs thead').getBoundingClientRect().bottom;
	},


	Bind: ($tab) => {
		$tab.off('.gbl').on('click.gbl', '.gbl-check', () => {
				GBLevels.Check = !GBLevels.Check;
				GBLevels.Show();
			}).on('click.gbl', '[data-set]', function () {
				GBLevels.Check = false;
				GBLevels.Set({ [this.dataset.set]: this.dataset.value });
			})
			.on('change.gbl', '.gbl-gb', function () { GBLevels.Set({ gb: this.value }); })
			.on('click.gbl', '[data-sort]', function () {
				let s = GBLevels.Load(), key = this.dataset.sort;
				let first = key === 'name' || key === 'rel' || key === 'less' ? 1 : -1;
				// first direction, the other one, neutral
				GBLevels.Set(s.sort !== key ? { sort: key, dir: first } : s.dir === first ? { dir: -first } : { sort: '' });
			})
			.on('click.gbl', '.gbl-row', function () { GBLevels.Toggle(this.dataset.gb); })
			.on('click.gbl', '.gbl-factor', function () {
				let key = this.dataset.factor,
					$input = $(`<input type="text" inputmode="decimal" class="gbl-factor-input" value="${GBLevels.Factor(key).toLocaleString(FH.t('Local'))}">`).replaceAll(this);
				// Enter or leaving the field saves, empty = default, Escape keeps the old value
				$input.on('keydown', e => {
					e.stopPropagation();
					if (e.key === 'Enter') $input.trigger('blur');
					else if (e.key === 'Escape') {
						$input.off('blur');
						GBLevels.Refresh();
					}
				}).on('blur', () => GBLevels.SetFactor(key, $input.val())).trigger('focus').trigger('select');
			})
			.on('click.gbl', '.gbl-more', () => {
				GBLevels.List = !GBLevels.List;
				GBLevels.Refresh();
			})
			.on('click.gbl', '[data-line]', function (e) {
				let gb = this.dataset.line;
				if (e.metaKey || e.ctrlKey) {
					GBLevels.Open = gb;
					return GBLevels.Set({ view: 'gbs' });
				}
				GBLevels.Shown[gb] = !this.classList.contains('on');
				GBLevels.Refresh();
			})
			.on('click.gbl', '[data-goal]', function () {
				GBLevels.Editing = GBLevels.Open;
				GBLevels.Refresh();
				$('.gbl-goal.edit input').first().trigger('focus').trigger('select');
			})
			.on('keydown.gbl', '.gbl-goal.edit input', function (e) {
				e.stopPropagation();
				if (e.key === 'Enter') $('.gbl-goal.edit [data-goal-save]').trigger('click');
				else if (e.key === 'Escape') $('.gbl-goal.edit [data-goal-cancel]').trigger('click');
			})
			.on('click.gbl', '[data-goal-save]', function () {
				let v = {};
				$(this).closest('.gbl-goal').find('input').each(function () { v[this.dataset.k] = this.value; });
				v.level = parseInt(v.level, 10);
				if (!(v.level > 0) || !GBLevels.DateOf(v.from) || !GBLevels.DateOf(v.until) || v.until < v.from) return;
				GBLevels.SetGoal(GBLevels.Editing, v);
			})
			.on('click.gbl', '[data-goal-cancel]', () => {
				GBLevels.Editing = null;
				GBLevels.Refresh();
			})
			.on('click.gbl', '[data-goal-del]', () => GBLevels.SetGoal(GBLevels.Editing, null))
			.on('click.gbl', '[data-goldfilter]', function () {
				GBLevels.GoldOnly = !GBLevels.GoldOnly;
				GBLevels.Refresh();
			})
			.on('mousemove.gbl', '.gbl-lines[data-chart]', function (e) { GBLevels.Hover(this, e.clientX); })
			.on('mouseleave.gbl', '.gbl-lines[data-chart]', GBLevels.Leave);
	},


	/**
	 * History and an opened building take the height that is left in the box, so nothing has to be scrolled.
	 */
	Fit: () => {
		let body = document.getElementById('InvestmentBody');
		if (!body) return;
		// folded box (automatically when the player leaves the building): the next time it starts with the default lines
		if (!body.clientHeight) {
			if (GBLevels.Reset()) GBLevels.Refresh();
			return;
		}
		if (GBLevels.Observed !== body) {
			GBLevels.Observer?.disconnect();
			GBLevels.Observer = new ResizeObserver(GBLevels.Fit);
			GBLevels.Observer.observe(body);
			GBLevels.Observed = body;
		}
		let tabs = body.querySelector('.investment-tabs > ul')?.offsetHeight || 37,
			bar = body.querySelector('.gbl-bar')?.offsetHeight || 28,
			rest = body.clientHeight - tabs - bar,
			row = body.querySelector('.gbl-row.open'),
			used = row ? row.offsetHeight + body.querySelector('.gbl-gbs thead').offsetHeight : 0;
		$('#invest-mygbs').css({ '--gbl-top': tabs + 'px', '--gbl-head': tabs + bar + 'px', '--gbl-height': Math.max(rest - 4, 120) + 'px', '--gbl-open': Math.max(rest - used - 4, 120) + 'px' });
	},


	/**
	 * Every visit of the town hall starts the same: buildings folded, own order and all buildings again, only the chosen
	 * lines. True if there was something to forget.
	 */
	Reset: () => {
		let s = GBLevels.Load(),
			changed = GBLevels.List || GBLevels.Check || !!GBLevels.Open || !!s.sort || !!s.gb || Object.keys(GBLevels.Shown).length > 0;
		changed = changed || GBLevels.GoldOnly;
		GBLevels.List = GBLevels.Check = GBLevels.GoldOnly = false;
		GBLevels.Open = GBLevels.Editing = null;
		GBLevels.Shown = {};
		if (s.sort || s.gb) FH.Storage.setItem(GBLevels.StorageKey, JSON.stringify(Object.assign(s, { sort: '', gb: '' })));
		return changed;
	},


	/**
	 * Choice of the buildings above the chart, in the settings of the tab.
	 */
	SettingsHtml: () => {
		let t = GBLevels.T, esc = FH.HTML.escapeHtml, top = GBLevels.Load().top,
			gbs = Investment.ProgressList.slice().sort((a, b) => a.Name.localeCompare(b.Name));
		return `<hr><p>${t('TopDesc')}:</p>${Array.from({ length: GBLevels.TopLines }, (x, i) => `<select class="gbl-top"><option value="">${t('Auto')}</option>${gbs.map(e => `<option value="${esc(e.CeId)}"${e.CeId === top[i] ? ' selected' : ''}>${esc(e.Name)}</option>`).join('')}</select>`).join('<br>')}`;
	},


	SaveSettings: () => {
		let top = $('#InvestmentSettingsBox .gbl-top').map((i, el) => el.value).get().filter(x => x);
		GBLevels.Reset();
		GBLevels.Set({ top: [...new Set(top)] });
	},


	/**
	 * Updates the open tab while levels are opened in the game, the scroll position stays.
	 */
	Refresh: () => {
		let body = document.getElementById('InvestmentBody');
		if (!body || !$('#invest-mygbs').length) return;
		if (GBLevels.Editing && $('.gbl-goal.edit input:focus').length) return;
		let top = body.scrollTop, lists = ['.gbl-ranks', '.gbl-list'].map(x => [x, $(x).scrollTop() || 0]);
		GBLevels.Show();
		body.scrollTop = top;
		for (let [x, y] of lists) $(x).scrollTop(y);
	}
};


Investment.ShowMyGBs = GBLevels.Show;

// the player has left the town hall
{
	let leave = Investment.LeaveList;
	Investment.LeaveList = (...args) => {
		if (GBLevels.Reset()) GBLevels.Refresh();
		return leave?.(...args);
	};
}
// the list in the town hall was opened: show the current state
FH.proxy.addHandler('GreatBuildingsService', 'getContributions', () => setTimeout(GBLevels.Refresh, 300));

// the list of all buildings closes as soon as the player does something else, the lines stay
{
	let close = () => {
		if (!GBLevels.List) return;
		GBLevels.List = false;
		$('#invest-mygbs .gbl-list').remove();
		GBLevels.Refresh();
	};
	// seen before the other handlers (they may replace the target), done after them
	document.addEventListener('click', (e) => {
		if (GBLevels.List && !e.target.closest?.('#invest-mygbs :is(.gbl-list, .gbl-more, [data-line])')) setTimeout(close);
	}, true);
	$(window).on('blur.gblList', close);
}

// own part of the settings, added from outside
{
	let show = Investment.ShowMyGBsSettings, save = Investment.SaveMyGBsSettings;
	Investment.ShowMyGBsSettings = () => {
		show();
		$('#save-mygbs-settings').parent().before(GBLevels.SettingsHtml());
	};
	Investment.SaveMyGBsSettings = () => {
		GBLevels.SaveSettings();
		save();
	};
}

// a moment later: the building itself is updated in the same answer
for (let method of ['getConstruction', 'getConstructionRanking', 'contributeForgePoints']) {
	FH.proxy.addHandler('GreatBuildingsService', method, (data, postData) => setTimeout(() => GBLevels.See(data, postData), 100));
}

FH.proxy.addHandler('StartupService', 'getData', () => setTimeout(GBLevels.Init, 6000));
// own payments, level-ups and (pushed while playing) payments of others
FH.proxy.addHandler('CityMapService', 'updateEntity', () => GBLevels.Watch());
FH.proxy.addWsHandler('CityMapService', 'updateEntity', () => GBLevels.Watch());
