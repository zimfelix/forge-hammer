/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: what is new in the contributions list since the player last looked: new FP per GB, finished GBs above the
 * table, the check mark that marks them as seen. Never reset by time.
 * Extends the Investment object (investment module), so everything is called as Investment.X and the upstream file stays
 * close to the original.
 */

Object.assign(Investment, {

	// GB opened last { key, time }: the game asks for the list again right after that
	LastOpened: null,


	// the list comes within this time (ms)
	OpenedRefresh: 3000,


	OnlyChanged: false,


	// the next list starts "New" and shows the contributions (ShowLook). True from the start: the first visit after the
	// game start had none (20.12.2026)
	LookPending: true,
	JumpPending: true,


	/**
	 * Town hall opened (autofold module): a new visit, also when the end of the last one was not noticed. If the list is
	 * already there, "New" starts at once.
	 */
	StartVisit: () => {
		Investment.LookPending = Investment.JumpPending = true;
		// a new visit builds the whole table once more (sort, "New"), not only the changed rows (fix 20.12.2026)
		Investment.FreshVisit = true;
		if (!$('#InvestmentTable').length) return;
		Investment.ShowLook();
		Investment.ApplyFilter();
	},


	// order of the rows in "New" { key: # when the row showed up first }, until the town hall is closed
	NewOrder: null,


	/**
	 * Changes the player has not seen yet, remembered per GB: { base, cur, seen }, keys are player_entity.
	 * base = state when the GB was seen last (t = time), everything on top of it is orange. cur = latest state.
	 * A GB is seen when it is opened in the game or ticked off (column ✓, its header ticks all), never by time: what was not looked at stays.
	 * Safe places of players who are neither friends nor in the guild are ticked off as soon as the list comes (AutoSeen).
	 * seen = { all, own, from, t }: FP that were seen since the town hall was opened, shown pale until it is closed.
	 */
	SeeList: async (list) => {
		let look = Investment.GetLook(),
			now = Date.now(),
			cur = {};
		for (let c of list) {
			if (c.player.player_id === FH.Player.ID || c.forge_points === undefined) continue;
			cur[c.player.player_id + '_' + c.entity_id] = { level: c.level, p: c.current_progress, own: c.forge_points, r: c.rank, player: c.player.name, gb: c.name,
				safe: c.forge_points >= c.max_progress - (c.current_progress || 0) };
		}
		// an empty answer while a lot is running is more likely an error than everything levelled at once
		if (!Object.keys(cur).length && Object.keys(look?.cur || {}).length >= 5) return;

		Investment.AddNews(look, cur, now);
		if (!look) {
			// first time: what the box knew until now
			let base = {}, settings = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');
			for (let g of await IndexDB.db.investhistory.toArray()) base[g.playerId + '_' + g.entity_id] = { level: g.level, p: g.current_progress, own: g.currentFp, player: g.playerName, gb: g.gbname };
			look = { base: base, baseAt: settings.lastupdate ? +new Date(settings.lastupdate) : now };
		}

		let base = {}, seen = {}, opened = Investment.LastOpened;
		for (let k in cur) {
			let old = look.base[k],
				justOpened = opened?.key === k && now - opened.time < Investment.OpenedRefresh;
			// new investments and new levels have no earlier state
			base[k] = old && (old.level || 0) === (cur[k].level || 0) && !justOpened ? Object.assign({ t: look.baseAt || now, r: cur[k].r }, old) : Object.assign({ t: now }, cur[k]);
			if (look.seen?.[k] && old && (old.level || 0) === (cur[k].level || 0)) seen[k] = look.seen[k];
		}
		look = { base: base, cur: cur, seen: seen };
		// ticked off by itself only where the player is neither friend nor guild and the place is safe, pale until the town hall is closed
		// (AutoSeen, wish of the user, 21.12.2026; before also safe ones of friends, out and all of strangers)
		let out = Investment.GetOut(), keep = {};
		Investment.CompassPlayers = null;
		for (let c of list) {
			let key = c.player.player_id + '_' + c.entity_id;
			if (!cur[key]) continue;
			if (out[key] === (Number(cur[key].level) || 0)) keep[key] = out[key];
			if (Investment.AutoSeen(c.player.player_id, cur[key].safe)) Investment.SetSeen(look, key);
		}
		Investment.SaveLook(look);
		// out only lasts for its level
		if (Object.keys(keep).length !== Object.keys(out).length) FH.Storage.setItem('InvestmentOut', JSON.stringify(keep));
	},


	SaveLook: (look) => FH.Storage.setItem('InvestmentLook', JSON.stringify(look)),


	/**
	 * GB on the screen: its changes are seen. FP paid there by the player are not news either.
	 */
	SeeGB: (gb) => {
		let entity = gb?.Entity, list = gb?.Rankings;
		if (!entity || !Array.isArray(list) || gb.isPreviousLevel || !entity.player_id || entity.player_id === FH.Player.ID) return;
		Investment.CheckOut(gb);

		let look = Investment.GetLook(),
			key = entity.player_id + '_' + entity.id,
			cur = look?.cur?.[key];
		Investment.LastOpened = { key: key, time: Date.now() };
		if (!cur || (Number(entity.level) || 0) !== (Number(cur.level) || 0)) return;
		// the place as the GB shows it, newer than the one of the list
		cur.r = list.find(r => r.player?.player_id === FH.Player.ID)?.rank || cur.r;

		let paid = list.reduce((sum, r) => sum + (r.forge_points || 0), 0), own = list.find(r => r.player?.player_id === FH.Player.ID)?.forge_points || 0;
		Investment.SetSeen(look, key, paid, own);
		Investment.SeeClimb(gb, key, Number(entity.level) || 0, paid, own);
		Investment.SaveLook(look);
		Investment.RefreshLook();
	},


	SetSeen: (look, key, progress = 0, own = 0, shown) => {
		let cur = look.cur[key],
			now = Date.now(),
			old = look.base[key],
			same = s => s && (Number(s.level) || 0) === (Number(cur.level) || 0),
			row = same(shown?.[key]) ? shown[key] : null,
			// the table can be ahead of the list (overview of a player opened, 20.12.2026: ticked rows stayed orange), and
			// a GB seen in the game must not fall back to the older list
			state = Object.assign({}, cur, { p: Math.max(cur.p, progress, row?.p || 0, same(old) ? old.p || 0 : 0), own: Math.max(cur.own, own, row?.own || 0), t: now }),
			grown = Investment.GetGrowth(look, key, state.level, state.p, state.own),
			before = look.seen?.[key];
		if (grown.all > 0) {
			look.seen = look.seen || {};
			look.seen[key] = { all: grown.all + (before?.all || 0), own: grown.own + (before?.own || 0), from: before?.from || look.base[key].t || look.baseAt, t: now };
		}
		look.base[key] = state;
	},


	/**
	 * State of the rows as the table shows it { key: { level, p, own } }
	 */
	ShownStates: () => Object.fromEntries($('#InvestmentTable tbody tr[data-grown]').toArray().map(el => [el.dataset.key, { level: Number(el.dataset.level) || 0, p: Number(el.dataset.progress) || 0, own: Number(el.dataset.fp) || 0 }])),


	SeeOne: (key) => {
		let look = Investment.GetLook();
		if (!look?.cur?.[key]) return;
		let shown = Investment.ShownStates();
		Investment.SetSeen(look, key, 0, 0, shown);
		Investment.SaveLook(look);
		if (shown[key]) Investment.TickPick([Object.assign({ key: key }, shown[key])]);
		Investment.RefreshLook();
	},


	/**
	 * Changes at players who do not want to be sniped are ticked off by themselves (wish of the user, 31.12.2026), pale until
	 * the town hall is closed. states = { key: { level, p, own } } as in ShownStates: the table can be ahead of the list
	 * (GB list of a player opened), so it is done before every drawing and as soon as the sign is set.
	 */
	TickNoSnipe: (states) => {
		let look = null, peek = Investment.PeekLook();
		for (let key in states) {
			let s = states[key];
			if (!peek?.cur?.[key] || !NoSnipe.Has(key.split('_')[0]) || !Investment.GetGrowth(peek, key, s.level, s.p, s.own).all) continue;
			look ||= Investment.GetLook();
			Investment.SetSeen(look, key, 0, 0, states);
		}
		if (look) Investment.SaveLook(look);
		return !!look;
	},


	SeeAll: () => {
		let look = Investment.GetLook();
		if (!look?.cur) return;
		let shown = Investment.ShownStates(), only = Investment.PickKeys();
		for (let key in look.cur) if (!only || only.has(key)) Investment.SetSeen(look, key, 0, 0, shown);
		Investment.SaveLook(look);
		if (only) Investment.TickPick([...only].map(key => Object.assign({ key: key }, shown[key])));
		Investment.RefreshLook();
	},


	/**
	 * Hotkey (⌥↩), one step at a time, finished GBs before the news (wish of the user, 30.12.2026):
	 * 1. finished GBs ticked off, 2. the ticked ones out of the list, 3. every row like the head of ✓, 4. "New" off like its
	 * button, back to the whole list. A step with nothing to do is left out.
	 */
	// rows with new FP in the table; table not on screen (folded, other tab, closed: built only when shown, so maybe old):
	// counts as 1, SeeAll then works on the stored data (hotkey always, wish of the user, 20.12.2026)
	GrownRows: () => !$('#InvestmentTable').is(':visible') ? 1
		: $('#InvestmentTable tbody tr[data-grown]').filter((i, el) => Number(el.dataset.grown) > 0).length,


	SeeEverything: () => {
		// ▲ on: only its rows, then the filter off. The other news stay (29.12.2026)
		let picked = Investment.PickKeys(true);
		if (picked) {
			if (picked.size) Investment.SeeAll();
			else $('#invest-filter .invest-pick.btn-active').trigger('click');
			return;
		}
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {},
			keys = Object.keys(news).filter(k => !Investment.NewsSeen(news, k)),
			// already ticked off (by hand, by opening the player or without relation)
			done = Object.keys(news).filter(k => Investment.NewsSeen(news, k));
		if (!keys.length && !done.length) {
			if (Investment.GrownRows()) Investment.SeeAll();
			else if (Investment.OnlyChanged) $('#invest-look').trigger('click');
			return;
		}
		if (keys.length) for (let k of keys) news[k].seen = Date.now();
		else for (let k of done) delete news[k];
		FH.Storage.setItem('InvestmentNews', JSON.stringify(news));
		Investment.ShowNews();
	},


	/**
	 * Hotkey ⌃↩ (wish of the user, 20.12.2026): ticks off every row like ⌥↩ and takes all finished GBs out of the list at
	 * once, instead of keeping them pale until the town hall is closed.
	 */
	ClearDone: () => {
		if (Investment.PickKeys()) return Investment.SeeEverything();
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {};
		if (Investment.GrownRows()) Investment.SeeAll();
		if (Object.keys(news).length) Investment.CheckNews(Object.keys(news));
	},


	/**
	 * The player deals with the GBs of this player: finished ones are ticked off, pale until the town hall is closed.
	 * Only those noticed so far, one that finishes meanwhile is still news.
	 */
	SeePlayer: (playerId) => {
		if (!playerId || playerId === FH.Player.ID) return;
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {},
			keys = Object.keys(news).filter(k => k.startsWith(playerId + '_') && !news[k].seen);
		if (!keys.length) return;
		for (let k of keys) news[k].seen = Date.now();
		FH.Storage.setItem('InvestmentNews', JSON.stringify(news));
		Investment.ShowNews();
	},


	/**
	 * Event list in the town hall: a GB of the list that reached its next level is finished news at once, without
	 * waiting for the next list. Taken out of cur, so the next list does not bring it back after it was ticked off.
	 * The event names the level reached, cur the level the own FP are in.
	 */
	SeeEvents: (events) => {
		let look = Investment.GetLook();
		if (!Array.isArray(events) || !look?.cur) return;
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {},
			found = 0;
		for (let e of events) {
			let id = e?.type === 'great_building_contribution' && e.other_player?.player_id;
			if (!id || id === FH.Player.ID) continue;
			for (let k in look.cur) {
				let c = look.cur[k];
				if (!k.startsWith(id + '_') || c.gb !== e.great_building_name || (Number(c.level) || 0) + 1 !== Number(e.level)) continue;
				let time = +(typeof EventHandler !== 'undefined' && EventHandler.ParseDate?.(e.date) || 0) || Date.now();
				news[k + '_' + (Number(c.level) || 0)] ||= { player: c.player, gb: c.gb, level: Number(c.level) || 0, own: c.own, safe: !!c.safe, t: time };
				delete look.cur[k];
				found++;
			}
		}
		if (!found) return;
		FH.Storage.setItem('InvestmentNews', JSON.stringify(Object.fromEntries(Object.entries(news).slice(-200))));
		Investment.SaveLook(look);
		Investment.ShowNews();
	},


	/**
	 * Town hall closed (recognised by the autofold module): the pale ones are done.
	 */
	LeaveList: () => {
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {},
			done = Object.keys(news).filter(k => Investment.NewsSeen(news, k));
		if (done.length) Investment.CheckNews(done);
		Investment.NewOrder = null;

		let look = Investment.GetLook();
		if (!look?.seen || !Object.keys(look.seen).length) return;
		look.seen = {};
		Investment.SaveLook(look);
		Investment.RefreshLook();
	},


	/**
	 * GBs that left the list or reached the next level since the list was seen last. They stay as news until the player
	 * checks them off: { player_entity_level: { player, gb, level, own, t, seen } }, t = when it was noticed, seen = see SeePlayer.
	 */
	AddNews: (look, cur, now) => {
		if (!look?.cur) return;
		let saved = FH.Storage.getItem('InvestmentNews'),
			news = JSON.parse(saved || '{}') || {},
			// first time: also those the list has shown as gone so far
			before = saved ? [look.cur] : [look.base, look.cur];
		for (let list of before) {
			for (let k in list) {
				let old = list[k];
				if (cur[k]?.level === old.level) continue;
				news[k + '_' + (old.level || 0)] ||= { player: old.player, gb: old.gb, level: Number(old.level) || 0, own: old.own, safe: !!old.safe, t: now };
			}
		}
		// still running after all
		for (let k in cur) delete news[k + '_' + (cur[k].level || 0)];
		FH.Storage.setItem('InvestmentNews', JSON.stringify(Object.fromEntries(Object.entries(news).slice(-200))));
	},


	/**
	 * First of the other GBs of a player the own FP are running in: page/row as in the table, a click shows the row.
	 * The tooltip names all of them.
	 */
	BuildNewsLink: (playerId, positions, look) => {
		let esc = FH.HTML.escapeHtml,
			place = key => `${Math.floor(positions[key] / 10) + 1}/${positions[key] % 10 + 1}`,
			keys = Investment.PlayerKeys(look, playerId).filter(k => positions[k] !== undefined).sort((a, b) => positions[a] - positions[b]);
		if (!keys.length) return `<span class="news-none" title="${esc(FH.t('Boxes.Investment.News.NoOther'))}">–</span>`;
		return `<span class="news-link" data-key="${esc(keys[0])}" title="${esc(keys.map(k => `${place(k)} ${look.cur[k].gb} (${look.cur[k].level || 0})`).join('\n'))}">${place(keys[0])}</span>`;
	},


	/**
	 * Position of the first other GB of a player the own FP are running in, 9999 = none.
	 */
	GetNewsPlace: (playerId, positions, look) => Math.min(9999, ...Investment.PlayerKeys(look, playerId).filter(k => positions[k] !== undefined).map(k => positions[k])),


	// keys of look.cur per player, built once per look (21.12.2026, speed: every finished GB walked all 960 keys twice)
	PlayerKeysMemo: new WeakMap(),
	PlayerKeys: (look, playerId) => {
		if (!look?.cur) return [];
		let index = Investment.PlayerKeysMemo.get(look);
		if (!index) {
			index = new Map();
			for (let k of Object.keys(look.cur)) {
				let id = k.split('_')[0];
				if (!index.has(id)) index.set(id, []);
				index.get(id).push(k);
			}
			Investment.PlayerKeysMemo.set(look, index);
		}
		return index.get(String(playerId)) || [];
	},


	/**
	 * Final place of a finished GB as the same picture as in the table (wish of the user, 30.12.2026). Never guessed: not
	 * booked or not known "?", torn down "–". Tooltip = reward of this place as in the table (BuildRewardTip), from the
	 * booking; medals only since 30.12.2026 (md), what is not known is left out.
	 */
	BuildNewsRank: (b, tracked) => {
		let tip = text => `title="${FH.HTML.escapeHtml(text)}"`, place = b && !b.gone ? GBHistory.Place(b, tracked) : 0;
		if (b?.gone) return `<span ${tip(FH.t('Boxes.GBHistory.GoneDesc'))}>–</span>`;
		if (!place) return `<span ${tip(FH.t('Boxes.Investment.News.' + (b ? 'RankUnknown' : 'OpenDesc')))}>?</span>`;
		// no FP and blueprints not known: not "no reward"
		if (!b.rw && typeof b.bp !== 'number') return `<img class="rank" src="${FH.extUrl}js/web/x_img/gb_p${Math.min(place, 6)}.png" alt="${place}" ${tip(FH.t('Boxes.Investment.Rank') + ' ' + place + ' · ' + FH.t('Boxes.Investment.News.BpUnknown'))}>`;
		let html = Investment.BuildRewardTip({ rank: place, profit: b.rw, medals: b.md, blueprints: b.bp }, !!b.g).replace('invest-reward', 'invest-reward news-reward-tip');
		return `<img class="rank invest-tooltip" data-placement="left" src="${FH.extUrl}js/web/x_img/gb_p${Math.min(place, 6)}.png" alt="${place}" title="${FH.HTML.Tooltip(html)}">`;
	},


	/**
	 * One line per finished GB above the table, by # (page/row of the other GB) or newest first (InvestmentNewsSort).
	 * Special buildings (Arc) first, players without any relation at the very bottom, ticked off if safe (AutoSeen, only shown,
	 * not saved, so an accepted request counts at once; wish of the user, 21.12.2026).
	 * With the result as soon as the profit tracker has booked it.
	 */
	ShowNews: () => {
		let top = $('.invest-news-list').scrollTop() || 0;
		// an open tooltip lies outside of the list and would stay
		$('#invest-news .invest-tooltip').tooltip('destroy');
		$('#invest-news').remove();
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {},
			tracked = typeof ProfitTracker !== 'undefined' ? ProfitTracker.Peek() : null,
			booked = Object.fromEntries((tracked ? ProfitTracker.Finished(tracked).concat(tracked.done || []) : []).map(o => [o.k, o])),
			positions = JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}') || {},
			look = Investment.PeekLook(),
			byPlace = FH.Storage.getItem('InvestmentNewsSort') !== 'time',
			list = Object.entries(news).map(([k, n]) => {
				let id = k.split('_')[0], r = Investment.IsReachable(id);
				return { k: k, n: n.seen || !Investment.NewsSeen(news, k) ? n : Object.assign({}, n, { seen: true }), b: booked[k], t: booked[k]?.d || n.t, p: Investment.GetNewsPlace(id, positions, look), w: Investment.IsWatched(id), r: r,
					s: r && Investment.IsSpecialGB(booked[k]?.e, n.gb) };
			}).sort((a, b) => b.r - a.r || b.s - a.s || b.w - a.w || (byPlace ? a.p - b.p : 0) || b.t - a.t),
			esc = FH.HTML.escapeHtml,
			t = key => FH.t('Boxes.Investment.News.' + key);
		if (!list.length) return;

		// special buildings blue like in the table; the news only know the name, the booking also the building
		let ids = Investment.GetSpecial(),
			special = { ids: ids, names: ids.map(id => FH.Main.CityEntities?.[id]?.name).filter(Boolean) };

		// friends who do not snipe: pale and at the bottom, ticked off by hand like the others (wish of the user, 20.12.2026)
		let rows = list.map(({ k, n, b, t: time, w }) => {
			let own = b ? b.fp : n.own,
				profit = b ? b.rw - b.fp : 0,
				link = Investment.BuildNewsLink(k.split('_')[0], positions, look),
				tip = text => `title="${esc(text)}"`,
				reward = b ? `<span>${b.rw ? FH.HTML.Format(b.rw) : 0}</span>` : `<span ${tip(t('OpenDesc'))}>?</span>`,
				// blueprints of the own place with boost, only booked where the final place is the one they were read for
				bp = !b ? '' : b.bp !== undefined ? FH.HTML.Format(b.bp) : `<span ${tip(t('BpUnknown'))}>–</span>`,
				gain = b ? `<b class="${profit < 0 ? 'error' : 'success'}">${profit > 0 ? '+' : ''}${profit ? FH.HTML.Format(profit) : 0}</b>` : '';
			// same order as the columns of the table: # player | ✓ | category | building | final place | invested | date | rest, × | ↩ | profit
			let blue = special.ids.includes(b?.e) || special.names.includes(n.gb) ? ' mark-blue' : '';
			return `<div class="invest-news-row${n.seen ? ' seen' : ''}${w ? '' : ' quiet'}${blue}" data-key="${esc(k)}">
				<span class="news-player"><span class="news-place">${link}</span><span class="news-name">${Investment.BuildPlayerCell(k.split('_')[0], n.player, FH.Players.Dict[k.split('_')[0]]?.Avatar)}</span></span>
				<span class="news-check" ${tip(t(n.seen ? 'Seen' : 'Check'))}><i class="invest-check"></i></span>
				<span class="news-cat">${Investment.BuildCatChip(k.split('_')[0])}${NoSnipe.Mark(k.split('_')[0])}</span>
				<span class="news-gb" ${tip(n.gb)}><span>${esc(n.gb)}</span><small>(${n.level + 1})</small></span>
				<span class="news-rank">${Investment.BuildNewsRank(b, tracked)}</span>
				<span class="news-num">${FH.HTML.Format(own || 0)}</span>
				<span class="news-time">${moment(time).format('DD.MM. HH:mm')}</span>
				<span></span>
				<span class="news-num news-reward">${reward}</span>
				<span class="news-num">${gain}</span>
				<span class="news-num news-bp">${bp}</span>
			</div>`;
		});
		$('#history-wrapper').prepend(`<div id="invest-news"><div class="invest-news-head">
			<span class="news-player"><span class="news-place news-sort${byPlace ? ' sorted' : ''}" data-sort="place" title="${esc(t('SortPlace'))}">#</span><span>${t('Title')} (${list.filter(e => !e.n.seen).length})</span></span>
			<span class="news-all" title="${esc(t('All'))}">✓</span>
			<span class="news-cat"></span>
			<span class="news-gb"></span>
			<span class="news-num news-rank" title="${esc(t('RankDesc'))}">${FH.t('Boxes.Investment.Overview.RankShort')}</span>
			<span class="news-num">${FH.t('Boxes.Investment.Short.Invested').replace(/:$/, '')}</span>
			<span class="news-num news-sort${byPlace ? '' : ' sorted'}" data-sort="time" title="${esc(t('SortTime'))}">${t('Time')}</span>
			<span></span>
			<span class="news-num">${t('Reward')}</span>
			<span class="news-num">${FH.t('Boxes.Investment.Overview.Profit')}</span>
			<span class="news-num"><span class="blueprints" title="${esc(FH.t('Boxes.Investment.Overview.Blueprints'))}"></span></span>
		</div><div class="invest-news-list">${rows.join('')}</div></div>`);

		$('#invest-news').on('click', '.news-check', function () {
			Investment.CheckNews([$(this).closest('.invest-news-row').attr('data-key')]);
		}).on('click', '.news-sort', function () {
			if ($(this).attr('data-sort') === 'time') FH.Storage.setItem('InvestmentNewsSort', 'time');
			else FH.Storage.removeItem('InvestmentNewsSort');
			$('.invest-news-list').scrollTop(0);
			Investment.ShowNews();
		}).on('click', '.news-all', () => Investment.CheckNews(list.map(e => e.k))).on('click', '.news-link', function () {
			let key = $(this).attr('data-key');
			Investment.JumpTo($('#InvestmentTable tbody tr[data-key]').filter(function () { return $(this).attr('data-key') === key; }));
		});
		$('#invest-news .invest-tooltip').tooltip({ html: true, container: '#history-wrapper' });
		$('.invest-news-list').scrollTop(top);
		Investment.AlignNews();
	},


	/**
	 * The news use the column positions of the table below, whose widths depend on content, settings and box size.
	 */
	AlignNews: () => {
		Investment.NewsObserver?.disconnect();
		let table = document.getElementById('InvestmentTable'),
			news = document.getElementById('invest-news');
		if (!table || !news) return;

		Investment.NewsObserver = new ResizeObserver(() => {
			let ths = [...table.querySelectorAll('thead th')],
				check = ths.findIndex(th => th.classList.contains('check-col')),
				inv = ths.findIndex(th => th.classList.contains('inv-head')),
				rank = ths.findIndex(th => th.classList.contains('rank-col')),
				zero = news.getBoundingClientRect().left,
				left = i => ths[i].getBoundingClientRect().left - zero;
			// tab not visible, no widths yet
			if (!table.offsetWidth || check < 0 || inv < 0 || rank < 0) return;

			// #, player | ✓ | category | building | rank | invested | dates, progress, gold, rest | × | ↩ = reward | profit | BP
			// (column "Left" gone since 20.12.2026, BP since 20.12.2026; rank and invested left of the progress, gold right
			// of it, activity at the very right since 20.12.2026; category with the column "no sniping", so building = check + 3)
			let ratio = ths.findIndex(th => th.classList.contains('gbratio'));
			if (ratio < 0) return;
			let edges = [0, left(check), left(check + 1), left(check + 3), left(rank), left(inv), left(inv + 1), left(ratio), left(ratio + 1), left(ratio + 2), left(ratio + 3), left(ratio + 4)];
			news.style.setProperty('--news-cols', edges.slice(1).map((x, i) => Math.max(x - edges[i], 0).toFixed(1) + 'px').join(' '));
			news.style.setProperty('--news-place', (left(1)).toFixed(1) + 'px');
		});
		Investment.NewsObserver.observe(table);
	},


	/**
	 * Finished GB counts as ticked off: by hand, by opening the player, or safe at the last look and the player is
	 * neither a friend nor in the guild, or does not want to be sniped (AutoSeen; read anew each time, wish of the user, 21.12.2026).
	 */
	NewsSeen: (news, k) => !!news[k]?.seen || Investment.AutoSeen(k.split('_')[0], news[k]?.safe),


	CheckNews: (keys) => {
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {};
		for (let k of keys) delete news[k];
		FH.Storage.setItem('InvestmentNews', JSON.stringify(news));
		Investment.ShowNews();
	},


	/**
	 * Scrolls to a row of the table, a row hidden by the filter is shown for it.
	 */
	JumpTo: ($row) => {
		if (!$row.length) return;
		// a row behind the first 50 (speed cap): show all, else it cannot be reached
		if (!$('#InvestmentTable').hasClass('uncapped')) Investment.UnCap();
		$row.removeClass('filtered-out hide');
		$row[0].scrollIntoView({ block: 'center' });
		$row.addClass('compass-flash');
		setTimeout(() => $row.removeClass('compass-flash'), 1200);
	},


	GetLook: () => JSON.parse(FH.Storage.getItem('InvestmentLook') || 'null'),
	// read only, cached and frozen (ForkPeek, speed 20.12.2026)
	PeekLook: () => ForkPeek('InvestmentLook'),


	/**
	 * FP added since the GB was seen last, all = by everyone, own = by the player. New investments have no earlier state.
	 */
	GetGrowth: (look, key, level, progress, own) => {
		let old = look?.base?.[key];
		if (!old || (Number(old.level) || 0) !== (Number(level) || 0)) return { all: 0, own: 0 };
		return { all: Math.max(progress - old.p, 0), own: Math.max(own - old.own, 0) };
	},


	/**
	 * Content of the progress cell: orange = not seen yet, pale with ✓ = seen since the town hall was opened.
	 */
	BuildProgress: (look, key, level, progress, max, own) => {
		let grown = Investment.GetGrowth(look, key, level, progress, own),
			seen = grown.all ? null : look?.seen?.[key],
			part = Math.min(grown.all || seen?.all || 0, progress),
			date = time => moment(time).format(FH.t('DateTime')),
			width = progress / max * 100,
			partWidth = part / max * 100,
			html = `<div class="progbar" style="width: ${width - partWidth}%"></div>`;
		if (part) {
			let title = seen ? FH.helper.str.Replacer(FH.t('Boxes.Investment.Look.Seen'), { time: moment(seen.t).format('HH:mm'), date: date(seen.from), all: seen.all, own: seen.own })
				: FH.helper.str.Replacer(FH.t('Boxes.Investment.Look.Diff'), { date: date(look.base[key].t || look.baseAt), all: grown.all, own: grown.own });
			// no extra number or tick beside the bar (confused more than it helped, 19.12.2026): the details are on the orange part
			html = `<div class="progbar-title" title="${FH.HTML.escapeHtml(title)}">${html}<div class="progbar progbar-new${seen ? ' seen' : ''}" style="left: ${width - partWidth}%; width: ${partWidth}%"></div> ${progress} / ${max}</div>`;
		}
		else html += ` ${progress} / ${max}`;
		return { grown: grown.all, seen: seen ? seen.all : 0, html: html };
	},


	/**
	 * Toggle for the changed ones and the news about finished GBs.
	 * keep: the list is left, the start of the next visit decides about "New".
	 */
	ShowLook: (keep) => {
		let $rows = $('#InvestmentTable tbody tr[data-grown]'),
			count = $rows.filter((i, el) => Number($(el).attr('data-grown')) > 0).length;

		// a visit starts "New" as soon as there is something new, also when it shows up with a later list of the same
		// visit (the game sends the list again after every GB). Once: switched off by hand it stays off (LookPending).
		// Back to the contributions only with the first list, when the box was left on another tab.
		if (Investment.LookPending && !keep && $rows.length) {
			if (Investment.JumpPending) {
				Investment.JumpPending = false;
				$('#InvestmentBody .investment-tabs > ul.horizontal > li.tab-contributions:not(.active) > a').trigger('click');
			}
			let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {};
			if (count > 0 || Object.keys(news).some(k => !Investment.NewsSeen(news, k))) {
				Investment.LookPending = false;
				Investment.OnlyChanged = true;
			}
		}

		$('#invest-look').toggleClass('btn-active', Investment.OnlyChanged).toggleClass('has-new', count > 0)
			.text(`${FH.t('Boxes.Investment.Look.Changed')} ${count}`).attr('title', FH.t('Boxes.Investment.Look.Desc'));

		// unsafe snipes and strangers first, then unsafe friends, safe and out, each by # as it was when the row showed up first.
		// Opening or investing does not move a row, only a new state does, so the list can be worked through from top to
		// bottom. Fresh order after the town hall is closed.
		$('#InvestmentTable').toggleClass('only-changed', Investment.OnlyChanged);
		if (Investment.OnlyChanged) {
			Investment.GroupNew();
		}
		else Investment.NewOrder = null;

		Investment.ShowNews();
	},


	/**
	 * Rows of "New" in their groups. Inside a group by # as it was when the row showed up first, or, with a sorted column,
	 * in that order (20.12.2026: a sort put friends between the snipes).
	 */
	GroupNew: () => {
		let order = Investment.NewOrder ||= {},
			positions = JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}') || {},
			sorted = Investment.GetSortChain().length > 0,
			rows = $('#InvestmentTable tbody tr[data-grown]').toArray().filter(el => Number(el.dataset.grown) || Number(el.dataset.seen)),
			now = new Map(rows.map((el, i) => [el, i]));
		for (let el of rows) order[el.dataset.key] ??= positions[el.dataset.key] ?? 9999;
		// special buildings (Arc) first, before the status; players without any relation at the very bottom (21.12.2026),
		// their special buildings with an unsafe place right behind the other special ones
		let reach = el => Investment.IsReachable(el.dataset.player),
			first = el => (reach(el) || !['safe', 'out'].includes(el.dataset.status)) && Investment.IsSpecialGB(el.dataset.gb) ? 0 : 1,
			group = el => !reach(el) ? 4 : ({ safe: 2, out: 3 })[el.dataset.status] || (el.dataset.watch === '0' ? 1 : 0);
		$('#InvestmentTable tbody').prepend(rows.sort((a, b) => first(a) - first(b) || group(a) - group(b) || (sorted ? now.get(a) - now.get(b) : order[a.dataset.key] - order[b.dataset.key])));
	},


	/**
	 * Brings the open table up to date without building it again, so scroll position and order stay.
	 */
	RefreshLook: () => {
		if (!$('#InvestmentTable').length) return;
		let look = Investment.PeekLook(),
			positions = JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}') || {},
			count = 0;
		$('#InvestmentTable tbody tr[data-grown]').each(function () {
			let $row = $(this),
				key = $row.attr('data-key'),
				num = name => Number($row.attr('data-' + name)) || 0,
				progress = Investment.BuildProgress(look, key, num('level'), num('progress'), num('max-progress'), num('fp'));
			if (progress.grown) count++;
			if (progress.grown !== num('grown') || progress.seen !== num('seen')) {
				$row.attr({ 'data-grown': progress.grown, 'data-seen': progress.seen }).children('td.progress').html(progress.html);
			}
			// only a moved row: replacing every cell made the browser lay out all rows (21.12.2026, speed)
			let $pos = $row.children('td.gbposition');
			if ($pos.attr('data-number') !== String(positions[key] ?? 9999)) $pos.replaceWith(Investment.BuildPositionCell(positions[key]));
		});

		$('#invest-look').toggleClass('has-new', count > 0).text(`${FH.t('Boxes.Investment.Look.Changed')} ${count}`);
		if (Investment.OnlyChanged || Investment.GetFilter().pick) Investment.ApplyFilter();
		Investment.ShowNews();
	}

});


// event list in the town hall: finished GBs show up as news at once (the autofold module unfolds the box for it)
FH.proxy.addHandler('OtherPlayerService', 'getEventsPaginated', (data) => Investment.SeeEvents(data.responseData?.events));
// the same live while playing elsewhere (21.12.2026: finished GBs were missing when the box was unfolded without the town hall)
FH.proxy.addWsHandler('OtherPlayerService', 'newEvent', (data) => { if (data.responseData?.type === 'great_building_contribution') Investment.SeeEvents([data.responseData]); });
