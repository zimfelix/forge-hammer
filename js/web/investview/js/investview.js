/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: view of the contributions list: filter bar, page compass, sorting, marks with notes, activity, player,
 * ratio and reward cells, FP per day.
 * Extends the Investment object (investment module), so everything is called as Investment.X and the upstream file stays
 * close to the original.
 */

Object.assign(Investment, {

	// status column + filter bar for the contributions table

	/**
	 * Ratio profit / FP left: how much profit one FP spent on finishing the level brings.
	 */
	BuildRatioCell: (realProfit, restFp) => {
		if (restFp <= 0) return `<td class="is-number text-center gbratio" data-number="-999">-</td>`;
		let ratio = realProfit / restFp;
		let cls = ratio >= 2 ? ' good' : (ratio < 1 ? ' low' : '');
		return `<td class="is-number text-center gbratio${cls}" data-number="${ratio.toFixed(3)}" title="${FH.HTML.escapeHtml(FH.helper.str.Replacer(FH.t('Boxes.Investment.Overview.RatioRow'), { rest: restFp, profit: realProfit - restFp }))}">${ratio.toFixed(1)}</td>`;
	},


	/**
	 * Reward of the own place as the game shows it: FP, medals and blueprints with the own Arc bonus, as sent with the list.
	 */
	BuildRewardTip: (gb, isGold) => {
		let row = (image, amount, key) => amount ? `<span><img src="${FH.extUrl}js/web/x_img/${image}.png" alt="">+${FH.HTML.Format(amount)} ${FH.t(key)}</span>` : '',
			rows = row('forgepoints', gb.profit, 'Boxes.Investment.Reward.FP') + row('medal', gb.medals, 'General.Medals') + row(isGold ? 'blueprint_gold' : 'blueprint', gb.blueprints, 'Boxes.Investment.Overview.Blueprints');
		return `<div class="invest-reward"><b>${FH.t('Boxes.Investment.Rank')} ${gb.rank}</b>${rows || `<span>${FH.t('Boxes.Investment.Reward.None')}</span>`}</div>`;
	},


	/**
	 * safe = own FP >= rest FP: only players who already have FP in the building might still pass.
	 */
	GetStatus: (isSafe, isOut) => isOut ? { key: 'out', sort: 2, label: 'Boxes.Investment.Status.Out' }
		: isSafe ? { key: 'safe', sort: 1, label: 'Boxes.Investment.Status.Safe' } : { key: 'unsafe', sort: 0, label: 'Boxes.Investment.Status.Unsafe' },


	/**
	 * out = no place with a reward can bring a profit any more: all five places are held by others and each one is either
	 * out of reach (own FP + rest FP do not pass its FP, a tie keeps the earlier one) or costs at least its reward.
	 * Both only get worse until the level is done (FP of the others grow, the rest shrinks), so it stays true.
	 * Checked when the GB is opened in the game, kept per GB with its level: InvestmentOut { player_entity: level }.
	 */
	CheckOut: (gb) => {
		let entity = gb?.Entity, list = gb?.Rankings, total = entity?.state?.forge_points_for_level_up;
		if (!entity || !Array.isArray(list) || gb.isPreviousLevel || !total || !entity.player_id || entity.player_id === FH.Player.ID) return;

		let key = entity.player_id + '_' + entity.id,
			level = Number(entity.level) || 0,
			own = list.find(r => r.player?.player_id === FH.Player.ID)?.forge_points || 0,
			reach = own + total - list.reduce((sum, r) => sum + (r.forge_points || 0), 0),
			boost = typeof Parts !== 'undefined' && typeof Boosts !== 'undefined' ? Number(Parts.GetContributionBoost(gb.Tier)) : NaN,
			places = list.filter(r => r.rank > 0 && r.reward),
			// without the own Arc bonus only the reach counts
			worthless = r => !isNaN(boost) && FH.Main.round((r.reward.strategy_point_amount || 0) * (100 + boost) / 100) <= r.forge_points + 1 - own,
			isOut = [1, 2, 3, 4, 5].every(n => places.some(r => r.rank === n))
				&& places.every(r => r.player?.player_id !== FH.Player.ID && r.forge_points > 0 && (reach <= r.forge_points || worthless(r))),
			out = Investment.GetOut();
		if (isOut === (out[key] === level)) return;
		if (isOut) out[key] = level;
		else delete out[key];
		FH.Storage.setItem('InvestmentOut', JSON.stringify(out));

		// open table: the row changes right away, back to safe/unsafe only with the next list
		let $row = $('#InvestmentTable tbody tr[data-key]').filter((i, el) => el.dataset.key === key && Number(el.dataset.level) === level);
		if (!isOut || !$row.length) return;
		let status = Investment.GetStatus(false, true),
			$cell = $row.attr('data-status', status.key).children('td.gbstatus');
		$cell.attr('data-number', status.sort * 100000 + Number($cell.attr('data-number')) % 100000).html(Investment.BuildStatusDot(status));
		Investment.ShowLook();
		Investment.ApplyFilter();
		Investment.RenderCompass();
	},


	GetOut: () => JSON.parse(FH.Storage.getItem('InvestmentOut') || '{}') || {},


	/**
	 * State as a coloured dot: yellow = unsafe, green = safe, grey = out. A loss is only the red number left of it.
	 */
	BuildStatusDot: (status) => {
		let cls = status.key,
			title = FH.t(status.label);
		return `<span class="status-dot status-${cls}" title="${FH.HTML.escapeHtml(title)}"></span>`;
	},


	/**
	 * Category of the player in the friends compass: snipe, friend, group, unknown, open (friend without one) or
	 * null = not a friend (stranger, request still open or removed).
	 */
	FriendCat: (playerId) => {
		let p = typeof FriendsCompass !== 'undefined' ? (Investment.CompassPlayers ||= FriendsCompass.PeekPlayers())[playerId] : null;
		return p && !p.removed && !p.pending ? p.cat || 'open' : null;
	},


	// compass data read once per table, see Show
	CompassPlayers: null,


	/**
	 * Worth a look: snipes and strangers whose GBs can be opened (guild, neighbour). Friends of the other categories do
	 * not snipe, their changes need no look. gb = special buildings (Arc) of strangers always need one.
	 */
	IsWatched: (playerId, gb) => {
		let cat = Investment.FriendCat(playerId);
		return cat === 'snipe' || (cat === null && (Investment.IsReachable(playerId) || (!!gb && Investment.IsSpecialGB(gb))));
	},


	/**
	 * GBs of the player can be opened: friend in the compass or in the game, guild member or neighbour. Read anew for
	 * every table, so an accepted request counts at once. Without any of these (stranger, request still open) nothing
	 * can be done there: at the very bottom (wish of the user, 21.12.2026), ticked off only if safe (AutoSeen).
	 */
	IsReachable: (playerId) => {
		if (Investment.FriendCat(playerId) !== null) return true;
		let d = FH.Players.Dict?.[playerId];
		return !!(d && (d.IsFriend || d.IsGuildMember || d.IsNeighbor));
	},


	/**
	 * Friend in the compass or in the game, request still open = no.
	 */
	IsFriend: (playerId) => Investment.FriendCat(playerId) !== null || !!FH.Players.Dict?.[playerId]?.IsFriend,


	/**
	 * In the own guild right now. The flag is not taken back when somebody leaves the guild, the id of the guild is.
	 */
	IsGuildmate: (playerId) => {
		let d = FH.Players.Dict?.[playerId];
		return !!d && (d.ClanId !== undefined ? !!d.ClanId && d.ClanId === FH.Guild.ID : !!d.IsGuildMember);
	},


	/**
	 * Changes of the guild while playing (29.12.2026): a full member list without a player whose last known guild is the own
	 * one = has left. Joining and other guilds come with the next data of the player (clan_id).
	 */
	SeeGuildList: (members) => {
		if (!Array.isArray(members) || !members.length || !FH.Guild.ID) return;
		let ids = new Set(members.map(m => String(m.player_id)));
		for (let [id, d] of Object.entries(FH.Players.Dict || {})) {
			if (ids.has(id) || Number(id) === FH.Player.ID || !Investment.IsGuildmate(id)) continue;
			d.ClanId = null;
			d.IsGuildMember = false;
		}
	},


	/**
	 * The only case that is ticked off by itself (wish of the user, 21.12.2026): neither a friend (any more) nor in the own
	 * guild, and the place is safe. Everything else stays until it is ticked off or opened: safe at a friend or in the guild,
	 * out, unsafe at a stranger.
	 */
	AutoSeen: (playerId, safe) => !!safe && !Investment.IsFriend(playerId) && !Investment.IsGuildmate(playerId),


	/**
	 * Special building (blue, by default the Arc): always first in "New" and in the finished GBs, if it can be reached.
	 */
	IsSpecialGB: (gb, name) => {
		// read once per choice: called for every comparison while sorting (21.12.2026, speed)
		let raw = FH.Storage.getItem('InvestmentSpecial'), m = Investment.SpecialMemo;
		if (!m || m.raw !== raw || !m.names.length) {
			let ids = Investment.GetSpecial();
			m = Investment.SpecialMemo = { raw: raw, ids: new Set(ids), names: ids.map(id => FH.Main.CityEntities?.[id]?.name).filter(Boolean) };
		}
		return m.ids.has(gb) || (!!name && m.names.includes(name));
	},
	SpecialMemo: null,


	CatOrder: { snipe: 0, stranger: 1, guild: 2, unknown: 3, group: 4, friend: 5, open: 6 },
	CatLetters: { snipe: 'S', stranger: '–', guild: '', unknown: '?', group: 'B', friend: 'F', open: '' },


	/**
	 * What the chip shows: the category of the compass; without one the guild sign while in the same guild (wish of the user,
	 * 29.12.2026), else stranger or open. Only the display, nothing is decided by it.
	 */
	ChipCat: (playerId) => {
		let cat = Investment.FriendCat(playerId) || 'stranger';
		return (cat === 'stranger' || cat === 'open') && Investment.IsGuildmate(playerId) ? 'guild' : cat;
	},


	/**
	 * Category chip like in the friends compass, strangers and guild members get their own one.
	 */
	BuildCatChip: (playerId) => {
		let cat = Investment.ChipCat(playerId),
			name = { friend: 'Friend', group: 'Group', snipe: 'Snipe', unknown: 'Unknown' }[cat],
			title = name ? FH.t('Boxes.FriendsCompass.Cat.' + name) : FH.t('Boxes.Investment.Cat.' + ({ stranger: 'Stranger', guild: 'Guild' }[cat] || 'Open'));
		return `<span class="inv-cat inv-cat-${cat}" title="${FH.HTML.escapeHtml(title)}">${Investment.CatLetters[cat]}</span>`;
	},


	BuildCatCell: (playerId) => `<td class="is-number text-center cat-cell" data-number="${Investment.CatOrder[Investment.ChipCat(playerId)]}">${Investment.BuildCatChip(playerId)}</td>`,


	// page compass: off after every start, switching it on only lasts until then
	ShowCompass: false,


	/**
	 * Remembers the order of the in-game list (10 rows per page) from the server response.
	 */
	SavePositions: (contributions) => {
		let positions = {};
		contributions.forEach((c, index) => {
			positions[c.player.player_id + '_' + c.entity_id] = index;
		});
		FH.Storage.setItem('InvestmentPositions', JSON.stringify(positions));
	},


	BuildPositionCell: (index) => {
		if (index === undefined) return '<td class="is-number text-center gbposition" data-number="9999">–</td>';
		let page = Math.floor(index / 10) + 1, row = index % 10 + 1;
		return `<td class="is-number text-center gbposition" data-number="${index}">${page}/${row}</td>`;
	},


	GetFilter: () => {
		let defaults = { status: 'all', mark: 'all', fpMin: '', fpMax: '', text: '', pick: '', secure: Investment.SecureViews[0] };
		return Object.assign(defaults, JSON.parse(FH.Storage.getItem('InvestmentFilter') || '{}'));
	},


	BuildFilterBar: () => {
		// a newly opened box starts with the whole list
		let body = document.getElementById('InvestmentBody');
		if (body !== Investment.FilterBody) {
			Investment.FilterBody = body;
			Investment.ResetFilter(true);
		}
		let f = Investment.GetFilter();
		let option = (value, key) => `<option value="${value}"${f.status === value ? ' selected' : ''}>${FH.t(key)}</option>`;

		return `<div id="invest-filter" class="dark-bg">
			<button id="invest-look" class="btn"></button>
			<select id="invest-filter-status">
				${option('all', 'Boxes.Investment.Filter.All')}
				${option('unsafe', 'Boxes.Investment.Status.Unsafe')}
				${option('safe', 'Boxes.Investment.Status.Safe')}
				${option('out', 'Boxes.Investment.Status.Out')}
				${option('loss', 'Boxes.Investment.Status.Loss')}
			</select>
			<button id="invest-filter-mark" class="btn${f.mark !== 'all' ? ' btn-active' : ''}" title="${FH.t('Boxes.Investment.Filter.MarkAny')}"></button>
			<input id="invest-filter-text" type="text" placeholder="${FH.t('Boxes.Investment.Filter.Search')}" value="${FH.HTML.escapeHtml(f.text)}">
			<span id="invest-filter-fp" title="${FH.t('Boxes.Investment.Filter.FPDesc')}">FP
				<input id="invest-filter-fpmin" type="number" min="0" placeholder="min" value="${FH.HTML.escapeHtml(f.fpMin)}">–<input id="invest-filter-fpmax" type="number" min="0" placeholder="max" value="${FH.HTML.escapeHtml(f.fpMax)}">
			</span>
			<button id="invest-special" class="btn" title="${FH.t('Boxes.Investment.Special.Desc')}">◆</button>
			${Object.entries(Investment.Picks).map(([key, sign]) => `<button class="btn invest-pick invest-pick-${key}${f.pick === key ? ' btn-active' : ''}" data-pick="${key}" title="${FH.t('Boxes.Investment.Pick.' + key)}">${sign}</button>`).join('')}
			<span class="btn-group invest-secure${f.pick === 'secure' ? '' : ' hide'}">${Investment.SecureViews.map(v => `<button class="btn btn-slim${f.secure === v ? ' btn-active' : ''}" data-secure="${v}" title="${FH.t('Boxes.Investment.Secure.' + v + 'Desc')}">${FH.t('Boxes.Investment.Secure.' + v)}</button>`).join('')}</span>
			<button id="invest-filter-reset" class="btn" title="${FH.t('Boxes.Investment.Filter.Reset')}">✕</button>
			<span id="invest-filter-count"></span>
			<button id="invest-log-toggle" class="btn${Investment.LogView ? ' btn-active' : ''}" title="${FH.HTML.Tooltip(FH.t('Boxes.GBHistory.Log.Toggle'))}">📜</button>
			<button id="invest-compass-toggle" class="btn${Investment.ShowCompass ? ' btn-active' : ''}" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.Compass.Toggle'))}">◉</button>
		</div>`;
	},


	BindFilterBar: () => {
		$('#invest-filter').on('input change', 'select, input', () => {
			FH.Storage.setItem('InvestmentFilter', JSON.stringify({
				status: $('#invest-filter-status').val(),
				mark: Investment.GetFilter().mark,
				pick: Investment.GetFilter().pick,
				secure: Investment.GetFilter().secure,
				fpMin: $('#invest-filter-fpmin').val(),
				fpMax: $('#invest-filter-fpmax').val(),
				text: $('#invest-filter-text').val(),
			}));
			Investment.ApplyFilter();
		});

		// only the marked ones, on or off like the compass
		$('#invest-filter-mark').on('click', () => {
			let f = Investment.GetFilter();
			FH.Storage.setItem('InvestmentFilter', JSON.stringify(Object.assign(f, { mark: f.mark === 'all' ? 'any' : 'all' })));
			Investment.ApplyFilter();
		});

		$('#invest-filter .invest-secure').on('click', 'button', function () {
			FH.Storage.setItem('InvestmentFilter', JSON.stringify(Object.assign(Investment.GetFilter(), { secure: this.dataset.secure })));
			Investment.ApplyFilter();
		});

		// $ / ▼, one at a time. "New" goes off: together they would hide most of what is looked for
		$('#invest-filter .invest-pick').on('click', function () {
			let f = Investment.GetFilter();
			FH.Storage.setItem('InvestmentFilter', JSON.stringify(Object.assign(f, { pick: f.pick === this.dataset.pick ? '' : this.dataset.pick })));
			if (!Investment.OnlyChanged) return Investment.ApplyFilter();
			Investment.LookPending = false;
			Investment.OnlyChanged = false;
			Investment.Show();
		});

		$('#invest-special').on('click', (e) => {
			e.stopPropagation();
			Investment.ToggleSpecialList();
		});

		$('#invest-look').on('click', () => {
			// by hand: no automatic start any more in this visit
			Investment.LookPending = false;
			Investment.OnlyChanged = !Investment.OnlyChanged;
			Investment.Show();
		});

		$('#invest-compass-toggle').on('click', () => {
			let on = Investment.ShowCompass = !Investment.ShowCompass;
			$('#invest-compass-toggle').toggleClass('btn-active', on);
			$('#invest-compass').toggleClass('hide', !on);
			if (on) Investment.RenderCompass();
		});

		$('#invest-filter-count').on('click', () => Investment.UnCap());
		// fork: log of the finished GBs of the last days (gbhistory module)
		$('#invest-log-toggle').on('click', () => GBHistory.ToggleLog());
		GBHistory.Badge?.();
		if (Investment.LogView) GBHistory.RenderLog();
		$('#invest-filter-reset').on('click', () => {
			Investment.ResetFilter();
			Investment.ApplyFilter();
		});
	},


	/**
	 * All filters of the list off, also "New", and the sort back to the order of the list. True if one was on.
	 * The sort is kept only within one visit (the game sends the list again after every opened GB).
	 */
	ResetFilter: (fresh) => {
		let changed = !!FH.Storage.getItem('InvestmentFilter') || !!FH.Storage.getItem('InvestmentSort') || Investment.OnlyChanged,
			$sorted = $('#InvestmentTable tr.sorter-header th.ascending, #InvestmentTable tr.sorter-header th.descending').first();
		FH.Storage.removeItem('InvestmentFilter');
		FH.Storage.removeItem('InvestmentSort');
		Investment.OnlyChanged = false;
		Investment.ShowAll = false;
		// a new visit: the next list decides again whether "New" starts on and shows the contributions (ShowLook)
		if (fresh) {
			Investment.LookPending = Investment.JumpPending = true;
			Investment.EndWork();
			Investment.EndClimb();
		}
		$('#invest-look').removeClass('btn-active');
		$('#invest-filter-status').val('all');
		$('#invest-filter-mark, #invest-filter .invest-pick').removeClass('btn-active');
		$('#invest-filter input').val('');
		if ($sorted.length) Investment.SortBy($sorted);
		return changed;
	},


	// special filters right of ◆ (wish of the user, 29.12.2026): secure = worth securing, passed = somebody has overtaken
	// climb = a better place with a certain profit (or the own one made certain)
	Picks: { secure: '$', passed: '▼', climb: '▲' },
	SecureRank: 2,
	SecureProgress: 0.5,
	// $ in three views (wish of the user, 29.12.2026), the first one is the standard. Of 115 such places not paid into again
	// only 17 would have brought a profit after securing, waiting brought +206 FP on average (dev/docs/investment.md)
	SecureViews: ['profit', 'late', 'all'],
	SecureLate: 0.75,


	/**
	 * FP still to be paid until the own ones are not less than the missing ones (state "safe"). Players behind with FP of
	 * their own are not known from the list, with them it costs more.
	 */
	SecureCost: (own, rest) => Math.max(0, Math.ceil((rest - own) / 2)),


	/**
	 * secure: place 1 or 2, more than half of the level done and not safe yet. view: profit = still a profit after securing
	 * (SecureCost), late = nearly full (SecureLate), all.
	 * passed: on a place with a reward when the GB was looked at last, further down now (WasPassed).
	 */
	IsPicked: (pick, row, look, view) => {
		let rank = Number(row.querySelector('td.gbrank')?.dataset.number) || 0, d = row.dataset;
		if (pick === 'secure') {
			let own = Number(d.fp) || 0, now = Number(d.progress) || 0, max = Number(d.maxProgress) || 0;
			if (d.status !== 'unsafe' || rank < 1 || rank > Investment.SecureRank || now <= max * Investment.SecureProgress) return false;
			if (view === 'late') return now >= max * Investment.SecureLate;
			if (view === 'all') return true;
			return (Number(row.querySelector('td.gbback')?.dataset.number) || 0) - own - Investment.SecureCost(own, max - now) > 0;
		}
		return Investment.WasPassed(look, d.key, Number(d.level) || 0, rank);
	},


	/**
	 * Looked at = opened in the game or ticked off, like "New". What was ticked off stays in it until the town hall is closed.
	 */
	WasPassed: (look, key, level, rank) => {
		let base = look?.base?.[key];
		if (!rank || !base || (Number(base.level) || 0) !== level) return false;
		if (look.seen?.[key]?.x) return true;
		let from = Math.min(base.r || Infinity, look.seen?.[key]?.r || Infinity);
		return from <= 5 && rank > from;
	},


	/**
	 * $ worked through like "New" (wish of the user, 29.12.2026), with a tick of its own: most of these rows have no new FP, so
	 * the tick of "New" does not exist there. { key: { l level, p progress, o own FP when ticked, v views it was in, only in
	 * this visit } }. Ticked = opened in the game, ✓ or hotkey. Stays with its tick until the town hall is closed, also when it
	 * is safe by then. After that it is gone until somebody else pays in.
	 */
	WorkKey: 'InvestmentSecured',
	// sets the tick of the row as well (data-work, only while $ is on, see investment.css)
	ShowsWork: (row, work, view) => {
		let d = row.dataset, w = work[d.key], done = Investment.IsWorked(w, Number(d.level) || 0, Number(d.progress) || 0, Number(d.fp) || 0);
		d.work = done ? '1' : '0';
		return done ? !!w.v?.includes(view) : Investment.IsPicked('secure', row, null, view);
	},
	GetWork: () => JSON.parse(FH.Storage.getItem(Investment.WorkKey) || '{}') || {},
	// own FP do not bring it back, only those of others
	IsWorked: (w, level, progress, own) => !!w && w.l === level && progress - own <= w.p - w.o,
	// list: [{ key, level, p, own }]
	Work: (list) => {
		let work = Investment.GetWork(), rows = new Map($('#InvestmentTable tbody tr[data-grown]').toArray().map(el => [el.dataset.key, el]));
		for (let g of list) {
			let el = rows.get(g.key), old = work[g.key]?.l === g.level ? work[g.key] : null;
			work[g.key] = { l: g.level, p: g.p, o: g.own, v: Investment.SecureViews.filter(view => old?.v?.includes(view) || (el && Investment.IsPicked('secure', el, null, view))) };
		}
		FH.Storage.setItem(Investment.WorkKey, JSON.stringify(work));
	},
	// end of the visit: the ticked ones go, finished GBs and older levels are forgotten
	EndWork: () => {
		if (!FH.Storage.getItem(Investment.WorkKey)) return;
		let cur = Investment.PeekLook()?.cur, work = Investment.GetWork(), keep = {};
		for (let key in work) {
			if (cur && (Number(cur[key]?.level) || 0) !== work[key].l) continue;
			delete work[key].v;
			keep[key] = work[key];
		}
		FH.Storage.setItem(Investment.WorkKey, JSON.stringify(keep));
	},


	/**
	 * ▲ (wish of the user, 29.12.2026): places that bring a certain profit. The list has no FP of the others, so it only gives
	 * candidates (ClimbScan); the numbers are exact once the GB was opened in the game (SeeClimb).
	 * { key: { l level, p progress, o own FP, t time, h: { q place, c cost, v profit, b blueprints, n profit of the present place }, w 1 = blueprints counted (◆) or none, x ticked by hand,
	 * s was shown in ▲ in this visit: stays with its tick } }. Good until somebody else pays in.
	 */
	ClimbKey: 'InvestmentClimbs',
	ClimbRank: 3,
	ClimbMin: 100,
	// FP a blueprint may cost, only for the special buildings (◆). A first value of the user (29.12.2026)
	ClimbBP: 50,
	// blueprints of place 1 to 5 against each other, only for the candidates
	ClimbShare: [0, 9, 6, 5, 4, 3],
	GetClimb: () => JSON.parse(FH.Storage.getItem(Investment.ClimbKey) || '{}') || {},


	/**
	 * Cheapest way to a place nobody can take any more: the q-th of the others (f FP) must not pass even with all FP that are
	 * left. A better place must bring more than the present one only when that is certain already: a place anybody can
	 * still take is no reason to leave a certain profit (29.12.2026, Arc of a stranger: +230 certain, +341 not). null = nothing to win.
	 * The same cost as in the GB calculator. Now and then less would do (several would have to pass at once), never more.
	 * rivals: FP of the others without the owner, rewards: { place: FP with the Arc bonus }, extra: { place: worth of its blueprints in FP }
	 */
	CalcClimb: (own, rest, rank, rivals, rewards, extra = {}) => {
		let fp = rivals.slice().sort((a, b) => b - a), best = null,
			held = rank > 0 && rank <= 5 && Math.max((fp[rank - 1] || 0) + 1 - own, Math.ceil(((fp[rank - 1] || 0) + rest - own) / 2)) <= 0,
			now = held ? (rewards[rank] || 0) + (extra[rank] || 0) - own : 0;
		for (let q = 1; q <= 5 && q <= (rank || 5); q++) {
			let f = fp[q - 1] || 0,
				// a tie keeps the earlier one: one more than now, not less than all he can still reach
				c = Math.max(f + 1 - own, Math.ceil((f + rest - own) / 2)),
				v = (rewards[q] || 0) - own - c, worth = v + (extra[q] || 0);
			if (c <= 0 || c > rest || worth <= 0 || (q !== rank && worth <= now)) continue;
			if (!best || worth > best.worth) best = { q: q, c: c, v: v, worth: worth };
		}
		return best && { q: best.q, c: best.c, v: best.v };
	},


	// GB on the screen (SeeGB)
	SeeClimb: (gb, key, level, paid, own) => {
		let total = gb.Entity.state?.forge_points_for_level_up, list = gb.Rankings,
			boost = typeof Parts !== 'undefined' && typeof Boosts !== 'undefined' ? Number(Parts.GetContributionBoost(gb.Tier)) : NaN;
		if (!total || isNaN(boost)) return;
		let places = list.filter(r => r.rank > 0), mine = places.find(r => r.player?.player_id === FH.Player.ID),
			plus = n => FH.Main.round((n || 0) * (100 + boost) / 100),
			special = Investment.IsSpecialGB(gb.Entity.cityentity_id),
			prints = r => plus(ProfitTracker.Blueprints(r.reward, gb.Tier === 'gold')),
			hit = Investment.CalcClimb(own, total - paid, mine?.rank, places.filter(r => r !== mine).map(r => r.forge_points || 0),
				Object.fromEntries(places.filter(r => r.reward).map(r => [r.rank, plus(r.reward.strategy_point_amount)])),
				special ? Object.fromEntries(places.filter(r => r.reward).map(r => [r.rank, prints(r) * Investment.ClimbBP])) : {}),
			climb = Investment.GetClimb(), old = climb[key],
			row = Investment.GetFilter().pick === 'climb' ? Investment.ClimbScan().get(key) : null;
		// what the present place would bring if it lasts, for the tooltip
		if (hit && hit.q !== mine?.rank) hit.n = plus(mine?.reward?.strategy_point_amount) - own;
		if (hit) hit.b = prints(places.find(r => r.rank === hit.q));
		climb[key] = { l: level, p: paid, o: own, t: Date.now() };
		if (special) climb[key].w = 1;
		if (hit) climb[key].h = hit;
		// ticked by hand and nothing new since
		if (old?.x && old.o === own && Investment.IsWorked(old, level, paid, own)) climb[key].x = 1;
		if (row) climb[key].s = 1;
		FH.Storage.setItem(Investment.ClimbKey, JSON.stringify(climb));
	},


	/**
	 * Rows of ▲: key => { done, hit }. Candidates: place 1 to ClimbRank and at least ClimbMin FP profit in the best case, that
	 * is those in front have no more than the own FP. Rewards of the other places: place 1 / 2 / 3 / 4 / 5 = factor 2, 3, 4, 5, from the
	 * best known place of the same building and level (dev/docs/datascience.md).
	 */
	ClimbScan: () => {
		let climb = Investment.GetClimb(), first = new Map(), found = new Map(), blue = new Map(),
			// looked up once per building
			special = gb => blue.has(gb) ? blue.get(gb) : (blue.set(gb, Investment.IsSpecialGB(gb)), blue.get(gb)),
			rows = $('#InvestmentTable tbody tr[data-status]').toArray().map(el => {
				let d = el.dataset, num = s => Number(el.querySelector(s)?.dataset.number) || 0,
					r = { key: d.key, id: d.gb + '|' + d.level, status: d.status, level: Number(d.level) || 0, own: Number(d.fp) || 0, p: Number(d.progress) || 0, max: Number(d.maxProgress) || 0, rank: num('td.gbrank'), back: num('td.gbback'), bp: num('td.gbblueprints'), special: special(d.gb) };
				if (r.back > 0 && r.rank >= 1 && r.rank <= 5 && !(first.get(r.id)?.rank <= r.rank)) first.set(r.id, r);
				return r;
			});
		for (let r of rows) {
			let w = climb[r.key], known = Investment.IsWorked(w, r.level, r.p, r.own) && !!w.w === r.special; // ◆ changed: check again
			if (known && w.h && !w.x && r.own <= w.o) {
				found.set(r.key, { done: false, hit: w });
				continue;
			}
			if (known) {
				if (w.s) found.set(r.key, { done: true });
				continue;
			}
			if (r.status !== 'unsafe' || r.rank < 1 || r.rank > Investment.ClimbRank) continue;
			let rest = r.max - r.p, from = first.get(r.id);
			for (let q = 1; q <= r.rank; q++) {
				let back = q === r.rank ? r.back : 0;
				if (!back && from) {
					back = from.back;
					for (let i = from.rank; i > q; i--) back *= i;
					for (let i = from.rank; i < q; i++) back /= i + 1;
				}
				let v = back - r.own - (q === r.rank ? Investment.SecureCost(r.own, rest) : Math.max(1, Math.ceil(rest / 2)));
				if (r.special) v += r.bp * Investment.ClimbShare[q] / Investment.ClimbShare[r.rank] * Investment.ClimbBP;
				if (v >= Investment.ClimbMin) {
					found.set(r.key, { done: false });
					break;
				}
			}
		}
		return found;
	},


	// tick and result of a row while ▲ is on. The result replaces the FP in the bar, all of it is in the tooltip
	ShowsClimb: (row, found) => {
		let r = found.get(row.dataset.key), cell = row.querySelector('td.progress'), h = r?.hit?.h;
		row.dataset.work = r?.done ? '1' : '0';
		if (h && cell) {
			let short = n => n >= 10000 ? (n / 1000).toFixed(1) + 'K' : n;
			// with blueprints where they count, there the FP can be a loss
			cell.dataset.climb = `▲${h.q}  −${short(h.c)}  ${h.v < 0 ? '−' : '+'}${short(Math.abs(h.v))}` + (r.hit.w ? `  ${h.b}BP` : '');
			cell.title = FH.helper.str.Replacer(FH.t('Boxes.Investment.Climb.Tip'), { place: h.q, cost: h.c, profit: h.v, bp: h.b, now: row.dataset.progress + ' / ' + row.dataset.maxProgress, time: moment(r.hit.t).format(FH.t('DateTime')) })
				+ (h.n > 0 ? ' ' + FH.helper.str.Replacer(FH.t('Boxes.Investment.Climb.Now'), { profit: h.n }) : '');
		}
		else if (cell?.dataset.climb) Investment.ClearClimb(cell);
		return !!r;
	},
	ClearClimb: (cell) => {
		delete cell.dataset.climb;
		cell.removeAttribute('title');
	},


	// ticked by hand or hotkey, like Work
	TickClimb: (list) => {
		let climb = Investment.GetClimb(), gbs = new Map($('#InvestmentTable tbody tr[data-key]').toArray().map(el => [el.dataset.key, el.dataset.gb]));
		for (let g of list) {
			let old = climb[g.key], known = Investment.IsWorked(old, g.level, g.p, g.own);
			climb[g.key] = Object.assign(known ? old : { l: g.level, p: g.p, o: g.own, t: Date.now() }, { x: 1, s: 1, w: Investment.IsSpecialGB(gbs.get(g.key)) ? 1 : undefined });
		}
		FH.Storage.setItem(Investment.ClimbKey, JSON.stringify(climb));
	},
	EndClimb: () => {
		if (!FH.Storage.getItem(Investment.ClimbKey)) return;
		let cur = Investment.PeekLook()?.cur, climb = Investment.GetClimb();
		for (let key in climb) {
			if (cur && (Number(cur[key]?.level) || 0) !== climb[key].l) delete climb[key];
			else delete climb[key].s;
		}
		FH.Storage.setItem(Investment.ClimbKey, JSON.stringify(climb));
	},
	// ✓ and hotkeys tick in the list that is on ($ or ▲)
	TickPick: (list) => {
		let pick = Investment.GetFilter().pick;
		if (pick === 'secure') Investment.Work(list);
		if (pick === 'climb') Investment.TickClimb(list);
	},


	/**
	 * $, ▲ or ▼ on and on the screen: keys of its rows (open = only those not ticked yet), else null. The head of ✓ and the
	 * hotkeys tick only these: what is not shown must not count as seen.
	 */
	PickKeys: (open) => {
		let pick = Investment.GetFilter().pick;
		if (!pick || !$('#InvestmentTable').is(':visible')) return null;
		return new Set($('#InvestmentTable tbody tr[data-grown]:not(.filtered-out)').toArray()
			.filter(el => !open || (pick !== 'passed' ? el.dataset.work === '0' : Number(el.dataset.grown) > 0)).map(el => el.dataset.key));
	},


	/**
	 * Shows only rows matching the saved filter. Display only, nothing is sent to the game.
	 */
	ApplyFilter: () => {
		let f = Investment.GetFilter();
		let text = f.text.trim().toLowerCase();
		let $rows = $('#InvestmentTable tbody tr[data-status]'), look = f.pick === 'passed' ? Investment.PeekLook() : null, work = f.pick === 'secure' ? Investment.GetWork() : null,
			climb = f.pick === 'climb' ? Investment.ClimbScan() : null;

		$('#InvestmentTable tbody tr.markview').remove();
		$rows.each(function () {
			let $row = $(this);
			let fp = Number($row.attr('data-fp'));
			let rowMark = $row.attr('data-mark');
			let match = (f.status === 'all' || (f.status === 'loss' ? $row.attr('data-loss') === '1' : $row.attr('data-status') === f.status))
				&& (f.mark === 'all' || rowMark !== '')
				&& (!f.pick || (climb ? Investment.ShowsClimb(this, climb) : f.pick === 'secure' ? Investment.ShowsWork(this, work, f.secure) : Investment.IsPicked(f.pick, this, look)))
				&& (f.fpMin === '' || fp >= Number(f.fpMin))
				&& (f.fpMax === '' || fp <= Number(f.fpMax))
				&& (text === '' || $row.attr('data-search').includes(text))
				&& (!Investment.OnlyChanged || Number($row.attr('data-grown')) > 0 || Number($row.attr('data-seen')) > 0);
			$row.toggleClass('filtered-out', !match);
		});

		if (!work && !climb) $rows.removeAttr('data-work');
		if (!climb) $('#InvestmentTable td.progress[data-climb]').each((i, el) => Investment.ClearClimb(el));

		// ✕ only while there is something to reset
		let range = f.fpMin !== '' || f.fpMax !== '';
		$('#invest-filter-mark').toggleClass('btn-active', f.mark !== 'all');
		$('#invest-filter .invest-pick').each((i, el) => { el.classList.toggle('btn-active', el.dataset.pick === f.pick); });
		$('#invest-filter .invest-secure').toggleClass('hide', f.pick !== 'secure').children().each((i, el) => { el.classList.toggle('btn-active', el.dataset.secure === f.secure); });
		$('#invest-filter-reset').toggleClass('hide', !(range || text !== '' || f.status !== 'all' || f.mark !== 'all' || f.pick || Investment.OnlyChanged));

		// without a filter only the first rows are shown (CSS), all of them on request until the town hall is closed
		let filtered = range || text !== '' || f.status !== 'all' || f.mark !== 'all' || !!f.pick || Investment.OnlyChanged,
			shown = $rows.not('.filtered-out').length,
			capped = !filtered && !Investment.ShowAll && shown > Investment.Cap;
		$('#InvestmentTable').toggleClass('uncapped', !capped);
		// a new filter gives the order without a sorted column again: with a filter the state first (NeutralCmp)
		let sig = JSON.stringify([f, Investment.OnlyChanged]);
		if (Investment.FilterSig !== null && sig !== Investment.FilterSig && !Investment.OnlyChanged && !Investment.GetSortChain().length) Investment.SortBy($('#InvestmentTable tr.sorter-header th').first());
		Investment.FilterSig = sig;
		$('#invest-filter-count').toggleClass('capped', capped)
			.text(capped ? `${Investment.Cap} / ${$rows.length} ▾` : `${shown} / ${$rows.length}`)
			.attr('title', capped ? FH.t('Boxes.Investment.ShowAll') : '');
	},


	FilterSig: null,


	/**
	 * Order without a sorted column: the ones marked by hand on top, not the special buildings (blue, 19.12.2026, wish
	 * of the user), then the order of the list. With a filter or search the state comes first (wish of the user,
	 * 21.12.2026): unsafe, then safe (green), then out (grey), each by # (page/row in the game). With $ and ▲ the special buildings
	 * (blue) first, then by # like every other filter (wish of the user, 29.12.2026).
	 */
	IsFiltered: () => {
		let f = Investment.GetFilter();
		// $: looked up once per building and sort, not for every comparison (speed: 25,000 reads of the storage for 1,400 rows)
		if (f.pick === 'secure' || f.pick === 'climb') return { special: new Map() };
		return f.text.trim() !== '' || f.status !== 'all' || f.mark !== 'all' || !!f.pick || f.fpMin !== '' || f.fpMax !== '';
	},


	// filtered: Investment.IsFiltered(), read once per sort (the filter is parsed from the storage)
	NeutralCmp: (a, b, filtered) => {
		let state = el => filtered ? ({ safe: 1, out: 2 })[el.dataset.status] || 0 : 0,
			byHand = el => Investment.MarkColors.includes(el.dataset.mark) ? 1 : 0,
			order = el => Number(el.id.replace('invhist', '')),
			// # = page/row in the game's list (first cell), – last
			place = el => Number(el.children[0]?.dataset.number ?? 9999),
			special = el => {
				let gb = el.dataset.gb, known = filtered.special;
				if (!known.has(gb)) known.set(gb, Investment.IsSpecialGB(gb) ? 0 : 1);
				return known.get(gb);
			};
		if (filtered?.special) return special(a) - special(b) || place(a) - place(b) || order(a) - order(b);
		return state(a) - state(b) || byHand(b) - byHand(a) || (filtered ? place(a) - place(b) : 0) || order(a) - order(b);
	},


	// rows shown without a filter (21.12.2026, speed: 960 rows cost 250–350 ms layout on every new list)
	Cap: 50,
	ShowAll: false,
	UnCap: () => {
		if (Investment.ShowAll) return;
		Investment.ShowAll = true;
		Investment.ApplyFilter();
	},


	/**
	 * Page compass: mini map of the in-game list (10 rows per page), unsafe rows as dots.
	 * Display only: helps to find the rows in the game window, nothing touches the game.
	 */
	RenderCompass: () => {
		// only while it is shown: it walks every row of the table (21.12.2026, speed), drawn when switched on
		if (!Investment.ShowCompass) return;
		let total = Object.keys(JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}')).length;
		let slots = {};
		$('#InvestmentTable tbody tr[data-status]').each(function () {
			let index = Number($(this).children('td.gbposition').attr('data-number'));
			if (index < 9999) slots[index] = $(this);
		});

		let h = [];
		for (let page = 0; page * 10 < total; page++) {
			h.push(`<div class="compass-page"><span class="compass-label">${page + 1}</span>`);
			for (let row = 0; row < 10; row++) h.push(Investment.BuildCompassDot(page * 10 + row, total, slots));
			h.push('</div>');
		}

		$('#invest-compass').html(h.length ? h.join('') : `<span class="compass-empty">${FH.t('Boxes.Investment.Compass.Empty')}</span>`);
		$('#invest-compass .compass-dot.unsafe').on('click', function () {
			let $row = $('#InvestmentTable tbody tr#' + $(this).attr('data-row'));
			if (!$row.length || $row.hasClass('filtered-out')) return;
			Investment.JumpTo($row);
		});
	},


	BuildCompassDot: (index, total, slots) => {
		if (index >= total) return '<span class="compass-dot empty"></span>';
		let $row = slots[index];
		let label = `${Math.floor(index / 10) + 1}/${index % 10 + 1}`;
		if (!$row || $row.attr('data-status') !== 'unsafe') return `<span class="compass-dot" title="${label}"></span>`;

		let player = $row.children('td').eq(1).attr('data-text') || '';
		let gb = $row.children('td.gbname-cell').attr('data-text') || '';
		let title = FH.HTML.escapeHtml(`${label} · ${player} · ${gb}`);
		return `<span class="compass-dot unsafe" data-row="${$row.attr('id')}" title="${title}"></span>`;
	},


	/**
	 * Game's own activity value (only for friends and guild members): 2 = active,
	 * 1 = less active, 0 = inactive (missing when offline for 8+ days).
	 * Returns null when the game provides no value (players outside friends and guild).
	 */
	/**
	 * Activity cell: game value (● / !) for friends and guild members, else the own estimate (hollow ring, fork module PlayerTrace).
	 */
	BuildActivityCell: (activity, playerId) => {
		if (activity) {
			return `<td class="is-number text-center activity-cell" data-number="${activity.value}" title="${activity.title}"><span class="activity-mark activity-${activity.value}">${activity.value >= 2 ? '●' : '!'}</span></td>`;
		}
		let est = typeof PlayerTrace !== 'undefined' ? PlayerTrace.Estimate(playerId) : null;
		if (!est) return `<td class="is-number text-center activity-cell" data-number="3"></td>`;
		// guild members: the game shows their activity only with guild rights, so a see-through dot from the own estimate,
		// green = probably active, red = not (wish of the user, 20.12.2026)
		let d = FH.Players.Dict?.[playerId];
		if (d?.IsGuildMember && !d.IsFriend) {
			let on = est.level >= 2;
			return `<td class="is-number text-center activity-cell" data-number="${est.level + 0.5}" title="${FH.HTML.escapeHtml(est.title)}"><span class="activity-mark activity-guild ${on ? 'on' : 'off'}">●</span></td>`;
		}
		return `<td class="is-number text-center activity-cell" data-number="${est.level + 0.5}" title="${FH.HTML.escapeHtml(est.title)}"><span class="activity-mark activity-est activity-${est.level}">○</span></td>`;
	},


	GetActivity: (player) => {
		if (!player || !(player.IsFriend || player.IsGuildMember)) return null;
		let activity = player.Activity;
		if (activity === undefined || activity === null) return null;
		activity = Math.max(0, Math.min(2, Number(activity)));
		return {
			value: activity,
			title: FH.t('Boxes.Investment.Activity.' + activity)
		};
	},


	/**
	 * Player name truncates with "…", the link icon stays visible behind it.
	 */
	BuildPlayerCell: (playerId, playerName, avatar) => {
		let name = FH.HTML.escapeHtml(playerName);
		let nameHtml = `<span class="pname">${name}</span>`;
		let url = FH.Main.GetPlayerLinkURL(playerId);
		let inner = url === '#' ? nameHtml : `<a class="external-link game-cursor player-link" href="${url}" target="_blank">${nameHtml}<span class="picon">${FH.Links.Icon}</span></a>`;
		return `<div class="player-ellipsis" title="${name}"><img src="${srcLinks.GetPortrait(avatar)}" alt="${name}">${inner}</div>`;
	},


	/**
	 * Sort by the column heads: numbers start with the highest, text with A; again = reverse, third time = order of the list.
	 * Instead of the shared sorter, which knows no third state. Kept when the table is rebuilt (e.g. GB overview opened again).
	 */
	KeepSort: () => {
		let $heads = $('#InvestmentTable tr.sorter-header th');

		$heads.on('click', function (e) {
			e.stopPropagation();
			let $th = $(this);
			if ($th.hasClass('no-sort')) return;
			let steps = $th.hasClass('is-number') ? ['descending', 'ascending'] : ['ascending', 'descending'],
				dir = steps[steps.findIndex(s => $th.hasClass(s)) + 1];
			// a chain: each sort keeps the order before it for equal values (wish of the user, 19.12.2026), so it is
			// stored as a whole and played again on every new list. Neutral takes the column out of the chain.
			let index = $heads.index($th),
				chain = Investment.GetSortChain().filter(c => c.index !== index);
			if (dir) chain.push({ index: index, text: $th.text().trim(), dir: dir });
			if (chain.length) FH.Storage.setItem('InvestmentSort', JSON.stringify(chain));
			else FH.Storage.removeItem('InvestmentSort');
			Investment.PlaySort($heads, chain);
		});

		$('#invest-special').toggleClass('btn-active', Investment.GetSpecial().length > 0);
		Investment.PlaySort($heads, Investment.GetSortChain());
	},


	// sorts clicked since the town hall was opened, oldest first; an older single sort is a chain of one
	GetSortChain: () => [].concat(JSON.parse(FH.Storage.getItem('InvestmentSort') || 'null') || []),


	/**
	 * Order of the list (the marked ones on top), then every sort of the chain on top of the one before.
	 */
	PlaySort: ($heads, chain) => {
		if (!$heads.length) return;
		Investment.SortBy($heads.first());
		// columns can move (settings, updates): only if it is still the same head, else the one with the same name
		for (let saved of chain) {
			let same = th => th && !th.classList.contains('no-sort') && th.textContent.trim() === saved.text,
				th = same($heads[saved.index]) ? $heads[saved.index] : saved.text ? $heads.toArray().find(same) : null;
			if (th) Investment.SortBy($(th), saved.dir);
		}
		// "New" keeps its groups, the sort only orders inside them
		if (Investment.OnlyChanged) Investment.GroupNew();
	},


	/**
	 * dir = 'ascending', 'descending' or undefined = order the table was built in
	 */
	SortBy: ($th, dir) => {
		let $heads = $th.parent().children(),
			column = $heads.index($th),
			isNumber = $th.hasClass('is-number'),
			sign = dir === 'ascending' ? 1 : -1,
			$tbody = $('#InvestmentTable tbody');
		$heads.removeClass('ascending descending');
		if (dir) $th.addClass(dir);

		$tbody.children('tr.markview').remove();
		let filtered = !dir && Investment.IsFiltered();
		// equal values keep the order they had (stable), so an earlier sort stays below this one
		let rows = $tbody.children('tr').toArray().map((el, i) => {
			let td = el.children[column];
			return { el: el, now: i, order: Number(el.id.replace('invhist', '')), safe: el.dataset.status === 'safe', profit: td.classList.contains('gbprofit'),
				value: isNumber ? Number(td.dataset.number) || 0 : td.dataset.text || '' };
		});
		rows.sort((a, b) => {
			if (!dir) return Investment.NeutralCmp(a.el, b.el, filtered);
			// profit: only a safe one can be counted on, so those come first in both directions
			if (a.profit && a.safe !== b.safe) return a.safe ? -1 : 1;
			return sign * (isNumber ? a.value - b.value : a.value.localeCompare(b.value)) || a.now - b.now;
		});
		$tbody.append(rows.map(x => x.el));
	},


	// blue is the colour of the special buildings, green is gone (19.12.2026)
	MarkColors: ['red', 'yellow'],
	GetMarks: () => JSON.parse(FH.Storage.getItem('InvestmentMarks') || '{}'),


	/**
	 * The colour belongs to one level: when the GB comes back with another level it is gone, the note stays.
	 * Marks from before 19.12.2026 have no level, they get the current one.
	 */
	MarkOf: (marks, key, level, gb) => {
		let mark = Object.assign({}, marks[key]);
		if (mark.color && !Investment.MarkColors.includes(mark.color)) mark.color = '';
		if (mark.color && mark.level !== undefined && mark.level !== level) mark.color = '';
		if (mark.color) mark.level = level;
		if (JSON.stringify(mark) !== JSON.stringify(marks[key] || {})) Investment.SaveMark(key, mark);
		// a special building counts as marked blue, only for the view: never saved, a colour set by hand wins
		return Object.assign({}, mark, { color: Investment.ShownColor(mark.color, gb) });
	},


	ShownColor: (color, gb) => color || (gb && Investment.GetSpecial().includes(gb) ? 'blue' : ''),


	// special buildings: marked blue like a mark by hand (open and "New", filter "marked only"), but not on top, the Arc by default
	GetSpecial: () => JSON.parse(FH.Storage.getItem('InvestmentSpecial') || 'null') || ['X_FutureEra_Landmark1'],


	// after the choice changed: rows, filter and finished GBs at once
	ShowSpecial: () => {
		$('#InvestmentTable tbody tr[data-gb]').each((i, el) => Investment.UpdateMark($(el), {}));
		$('#invest-special').toggleClass('btn-active', Investment.GetSpecial().length > 0);
	},


	/**
	 * List of the GBs in the table to choose the special ones, closes with a click elsewhere.
	 */
	/**
	 * Choice of the special buildings: all GBs of the game with picture and name, a search on top, right below ◆.
	 * Typing filters, arrows move, Enter or space ticks, Tab or Escape leaves.
	 */
	// $button/host: also opened from ◆ in the head of the friends compass (column BP of the special GBs, 21.12.2026), there
	// floating at the button
	ToggleSpecialList: ($button = $('#invest-special')) => {
		if ($('#invest-special-list').length) return Investment.CloseSpecialList();
		let own = $button.is('#invest-special');
		let special = Investment.GetSpecial(), gbs = {}, esc = FH.HTML.escapeHtml;
		for (let e of Object.values(FH.Main.CityEntities || {})) {
			if (e?.type === 'greatbuilding' || e?.strategy_points_for_upgrade) gbs[e.id] = { name: e.name || e.id, asset: e.asset_id || e.id };
		}
		for (let id of special) gbs[id] ||= { name: id === 'X_FutureEra_Landmark1' ? FH.t('Boxes.Investment.Special.Arc') : id, asset: id };
		let picture = gb => { try { return srcLinks.getBuilding(gb.asset); } catch (e) { return ''; } },
			items = Object.keys(gbs).sort((a, b) => (special.includes(b) - special.includes(a)) || gbs[a].name.localeCompare(gbs[b].name))
				.map(id => `<label data-search="${esc(gbs[id].name.toLowerCase())}"><input type="checkbox" value="${esc(id)}"${special.includes(id) ? ' checked' : ''}><img src="${esc(picture(gbs[id]))}" alt="" loading="lazy"><span>${esc(gbs[id].name)}</span></label>`);
		let rect = $button[0].getBoundingClientRect(),
			$list = $(`<div id="invest-special-list"${own ? '' : ' class="floating"'}><input type="text" class="special-search" placeholder="${esc(FH.t('Boxes.Investment.Special.Search'))}"><div class="special-items">${items.join('')}</div></div>`)
				.css(own ? { left: $button.position().left } : { left: Math.max(4, rect.right - 230), top: rect.bottom + 2 }).appendTo(own ? '#invest-filter' : 'body'),
			$search = $list.find('.special-search'),
			visible = () => $list.find('label:not(.hide)'),
			focus = i => visible().removeClass('active').eq(Math.max(0, i)).addClass('active')[0]?.scrollIntoView({ block: 'nearest' });
		$list.on('click mousedown', e => e.stopPropagation());
		$list.on('change', 'input[type=checkbox]', () => {
			FH.Storage.setItem('InvestmentSpecial', JSON.stringify($list.find('input:checked').toArray().map(el => el.value)));
			Investment.ShowSpecial();
			if (!Investment.GetSortChain().length) Investment.PlaySort($('#InvestmentTable tr.sorter-header th'), []);
			Investment.ApplyFilter();
			Investment.ShowNews?.();
			// the same choice in the sign of the open GBs (fork, opengbs)
			if (typeof OpenGBs !== 'undefined') OpenGBs.Sign();
			// and in the BP of the special GBs per friend (friends compass)
			if (typeof ProfitTracker !== 'undefined') ProfitTracker.LoadDone();
		});
		$search.on('input', () => {
			let q = $search.val().trim().toLowerCase();
			// braces: toggle returns false and that would end each() after the first one
			$list.find('label').each((i, el) => { el.classList.toggle('hide', !!q && !el.dataset.search.includes(q)); });
			focus(0);
		}).on('keydown', e => {
			let $v = visible(), i = $v.index($v.filter('.active'));
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				focus(Math.min($v.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1))));
			}
			else if (e.key === 'Enter' || (e.key === ' ' && !$search.val())) {
				e.preventDefault();
				$v.eq(Math.max(0, i)).find('input').trigger('click');
			}
			else if (e.key === 'Escape' || e.key === 'Tab') {
				e.preventDefault();
				e.stopPropagation();
				Investment.CloseSpecialList();
			}
		});
		$search.trigger('focus');
		focus(0);
		// a click on ◆ itself toggles
		$(document).on('mousedown.investspecial', e => { if (!$(e.target).closest($button).length) Investment.CloseSpecialList(); });
	},


	CloseSpecialList: () => {
		$(document).off('mousedown.investspecial');
		$('#invest-special-list').remove();
	},


	/**
	 * Stores colour + note per player and GB (key survives level-ups). Local only.
	 */
	SaveMark: (key, mark) => {
		let marks = Investment.GetMarks();
		if (mark.color || mark.note) marks[key] = mark;
		else delete marks[key];
		FH.Storage.setItem('InvestmentMarks', JSON.stringify(marks));
	},


	BuildMarkIcon: (mark) => {
		let colorClass = mark.color ? ' mark-' + mark.color : '';
		let title = mark.note ? FH.HTML.escapeHtml(mark.note) : FH.t('Boxes.Investment.Mark.Desc');
		return `<span class="invest-mark${colorClass}" title="${title}">${mark.note ? '✎' : '●'}</span>`;
	},


	ToggleMarkEditor: ($row) => {
		if ($row.next('tr.markview').length) $row.next('tr.markview').remove();
		else Investment.OpenMarkEditor($row);
	},


	/**
	 * Only one editor is open at a time.
	 */
	OpenMarkEditor: ($row) => {
		$('#InvestmentTable tr.markview').remove();
		let mark = Investment.GetMarks()[$row.attr('data-key')] || {};
		let swatches = ['', ...Investment.MarkColors].map(c =>
			`<span class="mark-swatch${c ? ' mark-' + c : ''}${(mark.color || '') === c ? ' active' : ''}" data-color="${c}" title="${FH.t('Boxes.Investment.Mark.' + (c || 'none'))}">${c ? '' : '×'}</span>`
		).join('');

		let $editor = $(`<tr class="markview dark-bg"><td colspan="${$row.find('td').length}">
			${swatches}
			<input type="text" class="mark-note" placeholder="${FH.t('Boxes.Investment.Mark.Note')}" value="${FH.HTML.escapeHtml(mark.note || '')}">
		</td></tr>`).insertAfter($row);

		$editor.on('click', e => e.stopPropagation());
		$editor.on('click', '.mark-swatch', function () {
			// "×" removes colour and note together and closes the editor
			if (!$(this).attr('data-color')) {
				Investment.UpdateMark($row, { color: '', note: '' });
				$editor.remove();
				return;
			}
			$editor.find('.mark-swatch').removeClass('active');
			Investment.UpdateMark($row, { color: $(this).addClass('active').attr('data-color') });
			$editor.find('.mark-note').trigger('focus');
		});
		$editor.on('change', '.mark-note', function () {
			Investment.UpdateMark($row, { note: $(this).val().trim() });
		});
		// Enter saves and closes, Escape closes, ← and → go through × (no colour, the note stays) and the colours. They only
		// move the cursor again after typing or clicking in the text, → at its end goes back to the colours
		let picking = true;
		$editor.on('input mousedown', '.mark-note', () => { picking = false; });
		$editor.on('keydown', '.mark-note', function (e) {
			let step = e.metaKey || e.ctrlKey || e.altKey || e.shiftKey ? 0 : { ArrowLeft: -1, ArrowRight: 1 }[e.key] || 0;
			if (step > 0 && this.selectionStart === this.value.length || !this.value) picking = true;
			if (step && picking) {
				e.preventDefault();
				e.stopPropagation();
				let colors = ['', ...Investment.MarkColors],
					next = colors[(colors.indexOf($editor.find('.mark-swatch.active').attr('data-color')) + step + colors.length) % colors.length];
				$editor.find('.mark-swatch').removeClass('active').filter(`[data-color="${next}"]`).addClass('active');
				Investment.UpdateMark($row, { color: next });
				return;
			}
			if (e.key === 'Enter' || e.key === 'Escape') e.stopPropagation();
			if (e.key === 'Enter') {
				Investment.UpdateMark($row, { note: $(this).val().trim() });
				$editor.remove();
			}
			else if (e.key === 'Escape') $editor.remove();
		});
		let note = $editor.find('.mark-note').trigger('focus')[0];
		note.setSelectionRange(note.value.length, note.value.length);
	},


	/**
	 * Saves a partial change and updates the row in place (no full re-render).
	 */
	UpdateMark: ($row, change) => {
		let key = $row.attr('data-key');
		let mark = Object.assign({}, Investment.GetMarks()[key], change);
		// the colour is for this level only (MarkOf)
		if (mark.color) mark.level = Number($row.attr('data-level')) || 0;
		Investment.SaveMark(key, mark);

		let shown = Object.assign({}, mark, { color: Investment.ShownColor(mark.color, $row.attr('data-gb')) });
		[...Investment.MarkColors, 'blue'].forEach(c => $row.removeClass('mark-' + c));
		if (shown.color) $row.addClass('mark-' + shown.color);
		$row.attr('data-mark', shown.color || '');
		$row.find('td.gbmark').html(Investment.BuildMarkIcon(shown));

		$row.attr('data-search', $row.attr('data-search-base') + ' ' + (mark.note || '').toLowerCase());
	}

});


// every visit of the town hall starts with the whole list, like the other tabs (gblevels, investstats)
// leaving a tab of the box does the same for that tab. mousedown: before tabslet has moved the active one
$(document).on('mousedown', '#InvestmentBody .investment-tabs > ul.horizontal > li:not(.active) > a', () => {
	let left = $('#InvestmentBody .investment-tabs > ul.horizontal > li.active > a').attr('href');
	if (left === '#invest-contributions' && Investment.ResetFilter()) {
		Investment.ShowLook();
		Investment.ApplyFilter();
	}
	if (left === '#invest-stats' && typeof InvestStats !== 'undefined') InvestStats.Reset();
	if (left === '#invest-mygbs' && typeof GBLevels !== 'undefined') GBLevels.ResetView();
});

// unfolding the box by hand counts like entering the town hall: the visit before ends, a new one starts (filters,
// "all 960", sort back, "New" decides again). Folding changes nothing. Autofold clicks by trigger() and has no
// originalEvent, so it is not counted (wish of the user, 20.12.2026)
$(document).on('click', '#Investment .window-minimize', (e) => {
	if (!e.originalEvent) return;
	setTimeout(() => {
		if (!$('#Investment').hasClass('open')) return;
		Investment.LeaveList();
		Investment.StartVisit?.();
		// no new list comes with the click: the table is built again from what is stored
		Investment.Dirty = true;
		Investment.Show();
	}, 0);
});

{
	let leave = Investment.LeaveList;
	Investment.LeaveList = (...args) => {
		if (Investment.ResetFilter(true) && $('#InvestmentTable').length) {
			Investment.ShowLook(true);
			Investment.ApplyFilter();
		}
		return leave?.(...args);
	};
}


// hiding single GBs (eye column) is gone since 19.12.2026: those hidden before are shown again (wish of the user)
FH.proxy.addHandler('StartupService', 'getData', async () => {
	try {
		await (await IndexDB.getDB()).investhistory.filter(g => !!g.ishidden).modify({ ishidden: 0 });
	} catch (e) { console.warn('Investment: unhide', e); }
});


/**
 * Speed (21.12.2026, rule "collect always, show on demand"): the table is built only while it can be seen, a second
 * request while one runs becomes one more run, and a list in the same view only replaces the rows that changed.
 */
Object.assign(Investment, {
	// table out of date: drawn as soon as it can be seen again
	Dirty: false,
	ShowRun: null,
	ShowAgain: false,
	// key → row html without its id, of the rows on the screen
	RowSig: new Map(),


	/**
	 * Folded box, or another tab while no new visit wants to jump to the contributions (ShowLook).
	 */
	Hidden: () => {
		let $box = $('#Investment');
		if (!$box.length) return false;
		if ($box.hasClass('closed')) return true;
		return !Investment.JumpPending && !$box.find('.investment-tabs > ul.horizontal > li.tab-contributions').hasClass('active');
	},


	/**
	 * Draws an out-of-date table when the box is unfolded or the tab "Contributions" is opened.
	 */
	/**
	 * The box was folded (by hand or automatically): it opens again on Contributions and every tab starts with its
	 * standard (wish of the user, 21.12.2026: after My GBs the list of the next GB opened on My GBs). Only views, nothing
	 * stored is lost; the filters of the contributions keep their rules (new visit, LeaveList).
	 */
	FoldReset: () => {
		if (typeof InvestStats !== 'undefined') {
			InvestStats.Reset(false);
			InvestStats.Dirty = true;
		}
		if (typeof GBLevels !== 'undefined') {
			GBLevels.ResetView();
			GBLevels.Reset();
			GBLevels.Dirty = true;
		}
		if (typeof InvestDepth !== 'undefined') InvestDepth.Reset();
		$('#InvestmentBody .investment-tabs > ul.horizontal > li.tab-contributions:not(.active) > a').trigger('click');
	},


	WatchFold: () => {
		let box = document.getElementById('Investment');
		if (!box || box.dataset.lazy) return;
		box.dataset.lazy = '1';
		let wasClosed = box.classList.contains('closed'),
			check = () => {
				let closed = box.classList.contains('closed');
				if (closed && !wasClosed) Investment.FoldReset();
				wasClosed = closed;
				if (Investment.Dirty && !Investment.Hidden()) Investment.Show();
			};
		new MutationObserver(check).observe(box, { attributes: true, attributeFilter: ['class'] });
		$(box).on('_before.investlazy', '.investment-tabs > ul.horizontal > li.tab-contributions', () => setTimeout(check, 0));
	},


	RowSigs: (html) => new Map(Investment.SplitRows(html).map(r => [r.key, r.norm])),


	SplitRows: (html) => html.split(/(?=<tr id="invhist)/).filter(s => s.startsWith('<tr id="invhist')).map(s => ({
		html: s,
		id: s.match(/^<tr id="([^"]+)"/)[1],
		key: (s.match(/ data-key="([^"]*)"/) || [])[1],
		norm: s.replace(/^<tr id="[^"]+"/, '<tr')
	})),


	/**
	 * Same view: rows that did not change stay as they are (only their number in the list is set), changed ones are
	 * replaced in place, new ones go behind the row before them in the list, gone ones are removed. No new sort:
	 * "New" keeps its groups (GroupNew in ShowLook), everything else stays where it is until the next full build.
	 */
	PlaceRow: (tbody, el) => {
		let filtered = Investment.IsFiltered();
		for (let r of tbody.querySelectorAll(':scope > tr[data-key]')) {
			if (r === el) continue;
			if (Investment.NeutralCmp(el, r, filtered) < 0) {
				if (r.previousElementSibling !== el) r.before(el);
				return;
			}
		}
		if (tbody.lastElementChild !== el) tbody.append(el);
	},


	PatchRows: (html) => {
		let tbody = document.querySelector('#InvestmentTable tbody');
		if (!tbody) return;
		let rows = Investment.SplitRows(html),
			old = new Map(),
			seen = new Set(),
			added = [],
			prev = null;
		for (let el of tbody.querySelectorAll(':scope > tr[data-key]')) old.set(el.dataset.key, el);
		// all changed rows parsed at once (21.12.2026, speed: one template per row was slow when many places moved)
		let changed = rows.filter(r => !old.has(r.key) || Investment.RowSig.get(r.key) !== r.norm),
			tpl = document.createElement('template'),
			parsed = new Map();
		if (changed.length) {
			tpl.innerHTML = `<table><tbody>${changed.map(r => r.html).join('')}</tbody></table>`;
			for (let tr of tpl.content.querySelectorAll('tbody > tr[data-key]')) parsed.set(tr.dataset.key, tr);
		}
		for (let r of rows) {
			let el = old.get(r.key);
			if (el && Investment.RowSig.get(r.key) === r.norm) {
				if (el.id !== r.id) el.id = r.id;
			}
			else {
				let fresh = parsed.get(r.key);
				if (!fresh) continue;
				if (el) el.replaceWith(fresh);
				else if (prev) prev.after(fresh);
				else tbody.prepend(fresh);
				added.push(fresh);
				el = fresh;
			}
			seen.add(r.key);
			prev = el;
		}
		for (let [key, el] of old) if (!seen.has(key)) el.remove();
		Investment.RowSig = new Map(rows.map(r => [r.key, r.norm]));
		if (added.length) Investment.BindRows($(added));
		// changed rows to their place, the others stay (wish of the user, 21.12.2026: a row paid into moves up). "New" places
		// its rows itself (GroupNew in ShowLook); with a sorted column the sort is played again, only the visible rows cost.
		if (added.length && !Investment.OnlyChanged) {
			if (Investment.GetSortChain().length) Investment.PlaySort($('#InvestmentTable tr.sorter-header th'), Investment.GetSortChain());
			// many rows moved (a GB finished or a new one came, the places shift): one sort is cheaper than placing each
			else if (added.length > 20) Investment.SortBy($('#InvestmentTable tr.sorter-header th').first());
			else for (let el of added) Investment.PlaceRow(tbody, el);
		}
		Investment.ShowLook();
		Investment.ApplyFilter();
		Investment.RenderCompass();
		Investment.CalcFPs();
	}
});


// the totals in the tab bar without counting up (wish of the user, 21.12.2026, speed): upstream counted every total from 0
// even when it had not changed, 750 ms of frames each, also with the box folded. The end value is written at once,
// formatted like the plugin (jquery.easy_number_animate, only used here)
{
	let overview = Investment.showFPOverview;
	Investment.showFPOverview = (start) => {
		$.fn.easy_number_animate = function (o = {}) {
			let end = o.end_value ?? 100, from = o.start_value ?? 0, v = o.round === false ? end : Math.round(end), dot = o.delimiter ?? '.';
			if (typeof o.before === 'function') o.before(this);
			// the plugin writes nothing then
			if (from === end) return;
			if (dot && v >= 1000) {
				let text = String(v), a = text.length % 3 || 3, out = text.slice(0, a);
				for (; a < text.length; a += 3) out += dot + text.slice(a, a + 3);
				v = out;
			}
			this.text(v);
			if (typeof o.after === 'function') o.after(this, end);
		};
		return overview(start);
	};
}


(() => {
	const show = Investment.Show;
	Investment.Show = () => {
		Investment.WatchFold();
		if (Investment.Hidden()) {
			Investment.Dirty = true;
			// the totals sit in the tab bar, seen on every tab
			if ($('#InvestmentBody .invest-totals').length) Investment.CalcFPs();
			return Promise.resolve();
		}
		if (Investment.ShowRun) {
			Investment.ShowAgain = true;
			return Investment.ShowRun;
		}
		Investment.Dirty = false;
		// new visit (StartVisit): full build instead of PatchRows, once
		if (Investment.FreshVisit) {
			Investment.FreshVisit = false;
			Investment.ShownCols = null;
		}
		Investment.ShowRun = (async () => {
			try { await show(); }
			catch (e) { console.error(e); }
			finally { Investment.ShowRun = null; }
			if (Investment.ShowAgain) {
				Investment.ShowAgain = false;
				await Investment.Show();
			}
		})();
		return Investment.ShowRun;
	};
})();

// guild: own one and who is in it, also when it changes while playing (29.12.2026)
FH.proxy.addHandler('ClanService', 'getOwnClanData', (data) => {
	let clan = data.responseData;
	if (typeof clan?.id !== 'number') return;
	FH.Guild.ID = clan.id;
	Investment.SeeGuildList(clan.members);
});
FH.proxy.addHandler('OtherPlayerService', 'getClanMemberList', (data) => Investment.SeeGuildList(data.responseData));
FH.proxy.addHandler('OtherPlayerService', 'getSocialList', (data) => Investment.SeeGuildList(data.responseData?.guildMembers));
