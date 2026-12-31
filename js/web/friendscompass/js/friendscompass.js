/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: friends compass. Shows the own friends list as page dots (5 per page, ordered by
 * score like the in-game social bar) and lets the user sort friends into categories
 * (friend / group / snipe). Display only: reads the friends list the game sends anyway, nothing is
 * requested and nothing in the game is triggered.
 */

// full friends list (friends tab / social list): new and removed friends can be detected
FH.proxy.addHandler('OtherPlayerService', 'all', (data, postData) => {
	if (data.requestMethod === 'getFriendsList' && Array.isArray(data.responseData)) {
		FriendsCompass.UpdateFromList(data.responseData, true);
	}
	else if (data.requestMethod === 'getSocialList' && Array.isArray(data.responseData?.friends)) {
		FriendsCompass.UpdateFromList(data.responseData.friends, true);
	}
});

// game start: the social bar list may hold another tab, so only add / update, never remove
FH.proxy.addHandler('StartupService', 'getData', (data, postData) => {
	let list = data.responseData?.socialbar_list;
	if (!Array.isArray(list)) return;
	FriendsCompass.UpdateFromList(list.filter(p => p.is_friend || p.is_self), false);
});

// sending / cancelling a friend request: the exact request name is not known yet, so any friend request whose
// method sounds like "invite / request / add" (or "cancel / withdraw") and carries a player id counts
FH.proxy.addHandler('all', 'all', (data, postData) => {
	let cls = data.requestClass || '', method = data.requestMethod || '';
	if (!/friend/i.test(cls + method)) return;
	let isAdd = /invit|request|add|send/i.test(method) && !/accept|delete|remove|get|reject|decline|cancel|withdraw|revoke/i.test(method),
		isCancel = /cancel|withdraw|revoke/i.test(method);
	if (!isAdd && !isCancel) return;
	// a sent request is answered with the invited player; anything else (e.g. an error at the limit) is no open request
	if (isAdd && data.responseData?.isInvitedFriend !== true) return;

	let req = (postData || []).find(p => p && p.requestClass === cls && p.requestMethod === method),
		arg = req?.requestData?.[0],
		id = typeof arg === 'number' ? arg : (typeof arg?.player_id === 'number' ? arg.player_id : null);
	if (id === null) return;

	if (isAdd) FriendsCompass.AddPending(id, data.responseData);
	else FriendsCompass.MarkRemoved([id]);
});

// town hall events: "accepted / declined your friend request" tell who was invited by the user
FH.proxy.addHandler('OtherPlayerService', 'getEventsPaginated', (data) => {
	let events = data.responseData?.events;
	if (Array.isArray(events)) FriendsCompass.Origin.See(events);
});

// live push while playing: someone just accepted / declined the user's request
FH.proxy.addWsHandler('OtherPlayerService', 'newEvent', (data) => {
	let ev = data.responseData;
	if (ev?.type !== 'friend_accepted' && ev?.type !== 'friend_revoked') return;
	FriendsCompass.Origin.See([ev]);
	let id = ev.other_player?.player_id;
	if (typeof id === 'number') FriendsCompass.LiveAnswer(id, ev.type === 'friend_accepted');
});

// friend removed in the game
FH.proxy.addHandler('FriendService', 'deleteFriend', (data, postData) => {
	let req = (postData || []).find(p => p && p.requestClass === 'FriendService' && p.requestMethod === 'deleteFriend');
	let id = req?.requestData?.[0];
	if (typeof id === 'number') FriendsCompass.MarkRemoved([id]);
});

// the user accepted a request in the game: the answer is the new friend (accepted: true, incoming: true, no score)
// the score is the one the game sent last for this player, with the time it was seen (not now)
FH.proxy.addHandler('FriendService', 'acceptInvitation', (data) => {
	let p = data.responseData;
	if (typeof p?.player_id !== 'number' || p.accepted !== true) return;
	let t = typeof PlayerTrace !== 'undefined' ? PlayerTrace.Load()[p.player_id] : null;
	FriendsCompass.UpdateFromList([Object.assign(t?.sc !== undefined ? { score: t.sc, scoreAt: t.scl } : { score: FH.Players.Dict?.[p.player_id]?.Score, scoreAt: 0 }, p)], false);
});

// guild profile opened in the game (own or other guild): ranking place and member roles of that guild
FH.proxy.addHandler('ClanService', 'getClanData', (data) => FriendsCompass.Guilds.SeeClan(data.responseData));
FH.proxy.addHandler('ClanService', 'getOwnClanData', (data) => FriendsCompass.Guilds.SeeClan(data.responseData));

// guild ranking opened or searched in the game (50 guilds per answer)
FH.proxy.addHandler('RankingService', 'getRanking', (data) => FriendsCompass.Guilds.SeeRanking(data.responseData));
FH.proxy.addHandler('RankingService', 'searchRanking', (data) => FriendsCompass.Guilds.SeeRanking(data.responseData));


let FriendsCompass = {

	PageSize: 5,
	Categories: { friend: 'Friend', group: 'Group', snipe: 'Snipe', unknown: 'Unknown' },
	// all, pending, removed or one or more categories: 'snipe', 'group+snipe'
	Filter: 'all',
	ShowLog: false,
	Search: '',
	SortCol: null,
	SortDir: 1,

	/**
	 * Stored state: { since, selfId, players: { id: { name, score, cat, note, firstSeen, lastSeen, removed } }, log: [] }
	 */
	Load: () => {
		let data = JSON.parse(FH.Storage.getItem('FriendsCompass') || 'null');
		if (!data || typeof data !== 'object') data = { since: null, selfId: null, players: {}, log: [] };
		data.players = data.players || {};
		data.log = data.log || [];
		// old direction attempt (17.12.2026), replaced by FriendsCompassOrigin
		delete data.dirs; delete data.eventsFrom; delete data.eventsAt; delete data.dirsFix1;
		for (let id in data.players) delete data.players[id].invited;
		// old category 'normal' (chat friends) is now 'friend'
		for (let id in data.players) {
			if (data.players[id].cat === 'normal') data.players[id].cat = 'friend';
		}
		return data;
	},


	// players, read only, cached and frozen (ForkPeek, speed 20.12.2026)
	PeekPlayers: () => ForkPeek('FriendsCompass')?.players || {},


	Save: (data) => {
		// shortened by the tracking module, once the old entries are in its database
		FH.Storage.setItem('FriendsCompass', JSON.stringify(data));
	},


	/**
	 * @param list players from a game response (player_id, name, score, is_friend, is_self)
	 * @param complete true if the list is the full friends list (missing friends were removed)
	 */
	UpdateFromList: (list, complete) => {
		let data = FriendsCompass.Load(),
			now = Date.now(),
			first = data.since === null,
			seen = {},
			// only then can a missing value mean "8+ days offline"
			listHasActivity = list.some(p => p.activity !== undefined),
			listHasInteraction = list.some(p => !p.is_self && p.next_interaction_in !== undefined);

		for (let p of list) {
			let id = p.player_id;
			if (typeof id !== 'number') continue;

			if (p.is_self) {
				data.selfId = id;
				data.selfScore = p.score;
				if (p.score !== undefined) data.selfScoreAt = now;
				data.selfName = p.name;
				continue;
			}
			if (p.is_friend === false) continue;

			// open friend request: kept in the list, but without rank (the game's social bar does not show it)
			// (in the friends list is_friend is missing, e.g. Darth Marv 17.12.2026)
			// also: sent requests come with is_friend true but without next_interaction_in, which every real friend has
			// (social bar 17.12.2026: Eusebeia "ausstehend", was counted as friend; likely also VfL1900-Mitglied earlier)
			// social list 17.12.2026: open requests (sent and received alike) carry isInvitedFriend: true, real friends accepted: true
			// (accepted friends may lack next_interaction_in, e.g. NeverHere, flohri6: that guess only applies without both flags)
			// lists without both flags (e.g. the social bar at start) must not turn a confirmed friend back into a request
			let entry = data.players[id],
				flagged = p.isInvitedFriend !== undefined || p.accepted !== undefined,
				pending = p.isInvitedFriend === true || p.accepted === false
					|| (!flagged && !entry?.confirmed && (p.is_friend === undefined || (listHasInteraction && p.next_interaction_in === undefined)));

			// request received, not answered yet (incoming: true, 18.12.2026): not shown or counted until the user accepts it
			if (pending && p.incoming === true) {
				if (entry && !entry.removed) {
					entry.pending = entry.incoming = true;
					seen[id] = true;
				}
				continue;
			}

			seen[id] = true;

			if (!entry) {
				entry = data.players[id] = { name: p.name, score: p.score, cat: '', note: '', firstSeen: now };
				if (pending) entry.pending = true;
				if (!first) data.log.push({ date: now, type: pending ? 'pending' : 'new', id: id, name: p.name });
			}
			else if (entry.removed) {
				delete entry.removed;
				if (pending) entry.pending = true;
				else delete entry.pending;
				data.log.push({ date: now, type: pending ? 'pending' : 'back', id: id, name: p.name || entry.name });
			}
			else if (entry.pending && !pending) {
				delete entry.pending;
				data.log.push({ date: now, type: 'accepted', id: id, name: p.name || entry.name });
			}
			else if (!entry.pending && pending) {
				entry.pending = true;
			}

			if (p.accepted === true) entry.confirmed = true;
			// who asked: the game marks received requests, also after they were accepted
			if (p.incoming === true) entry.incoming = true;
			else if (flagged) delete entry.incoming;
			if (p.name !== undefined) entry.name = p.name;
			// scoreAt = when the game sent this score; lastSeen also moves without a new score (7-day change, 20.12.2026)
			if (p.score !== undefined) {
				entry.score = p.score;
				entry.scoreAt = 'scoreAt' in p ? p.scoreAt : now;
			}
			if (p.clan_id !== undefined) {
				entry.clanId = p.clan_id || null;
				entry.clanName = p.clan?.name || '';
			}
			if (p.is_guild_member !== undefined) entry.guildMember = !!p.is_guild_member;

			// activity from the game (2 active, 1 less active, 0 inactive); a full list without the value means 8+ days offline
			let act = p.activity !== undefined ? Number(p.activity) : (complete && !pending && listHasActivity ? 0 : undefined);
			if (act !== undefined) {
				if (entry.activity !== act) entry.activitySince = now;
				entry.activity = act;
			}

			entry.lastSeen = now;
		}

		// recording starts with the first full friends list, earlier partial lists add silently
		if (first && complete) {
			data.since = now;
			data.log.push({ date: now, type: 'start', count: Object.keys(seen).length });
		}

		if (complete && Object.keys(seen).length > 0) {
			for (let id in data.players) {
				let entry = data.players[id];
				// received request that is gone again: was never shown, so no log entry
				if (entry.pending && entry.incoming && !entry.removed && !seen[id]) {
					delete data.players[id];
					continue;
				}
				if (!entry.removed && !seen[id]) {
					entry.removed = now;
					data.log.push({ date: now, type: entry.pending ? 'declined' : 'removed', id: Number(id), name: entry.name });
				}
			}
		}

		FriendsCompass.Save(data);
		if (typeof Tracking !== 'undefined') Tracking.ScoresSoon();
		FriendsCompass.RefreshIfOpen();
	},


	/**
	 * Own friend request just sent: add the player as open request right away (name / points / guild from the game's answer,
	 * else from what the game sent before: players invited from e.g. a message group are not known yet).
	 */
	AddPending: (id, answer = {}) => {
		let data = FriendsCompass.Load(),
			now = Date.now(),
			p = FH.Players.Dict?.[id] || {},
			entry = data.players[id];

		if (entry && !entry.removed) return;
		if (!entry) entry = data.players[id] = { cat: '', note: '', firstSeen: now };
		delete entry.removed;
		delete entry.incoming;
		entry.pending = true;
		if (p.PlayerName) entry.name = p.PlayerName;
		if (p.Score !== undefined) {
			let t = typeof PlayerTrace !== 'undefined' ? PlayerTrace.Load()[id] : null;
			entry.score = p.Score;
			entry.scoreAt = t?.sc === p.Score ? t.scl : 0;
		}
		if (p.ClanId !== undefined) { entry.clanId = p.ClanId || null; entry.clanName = p.ClanName || ''; }
		if (answer.name) entry.name = answer.name;
		if (answer.score !== undefined) { entry.score = answer.score; entry.scoreAt = now; }
		if (answer.clan_id !== undefined) { entry.clanId = answer.clan_id || null; entry.clanName = answer.clan?.name || ''; }
		entry.lastSeen = now;
		data.log.push({ date: now, type: 'pending', id: id, name: entry.name || ('#' + id) });

		FriendsCompass.Save(data);
		if (typeof Tracking !== 'undefined') Tracking.ScoresSoon();
		FriendsCompass.RefreshIfOpen();
	},


	/**
	 * Live answer to an open request: accepted turns it into a friend right away, declined removes it.
	 */
	LiveAnswer: (id, accepted) => {
		if (!accepted) return FriendsCompass.MarkRemoved([id]);

		let data = FriendsCompass.Load(),
			entry = data.players[id];
		if (!entry || !entry.pending || entry.removed) return;

		delete entry.pending;
		entry.confirmed = true;
		entry.lastSeen = Date.now();
		data.log.push({ date: Date.now(), type: 'accepted', id: id, name: entry.name });
		FriendsCompass.Save(data);
		FriendsCompass.RefreshIfOpen();
	},


	MarkRemoved: (ids) => {
		let data = FriendsCompass.Load(),
			now = Date.now();

		for (let id of ids) {
			let entry = data.players[id];
			if (!entry || entry.removed) continue;
			entry.removed = now;
			data.log.push({ date: now, type: entry.pending ? 'declined' : 'removed', id: id, name: entry.name });
		}

		FriendsCompass.Save(data);
		FriendsCompass.RefreshIfOpen();
	},


	/**
	 * Who sent the request, own store (FriendsCompassOrigin): { acc: { id: time }, rev: { id: time }, from, at }.
	 * acc = "accepted your friend request", rev = "declined your friend request" (town hall events or live push).
	 * The game marks received requests (incoming: true, also after accepting), so a confirmed friend without the mark was
	 * asked by the user (→). Matches the events for all 34 friends on de1, 18.12.2026. A missing event alone proves
	 * nothing: answers that came while the extension was not running leave a gap.
	 */
	Origin: {
		Key: 'FriendsCompassOrigin',

		Load: () => {
			let o = JSON.parse(FH.Storage.getItem(FriendsCompass.Origin.Key) || 'null') || {};
			o.acc = o.acc || {};
			o.rev = o.rev || {};
			return o;
		},

		See: (events) => {
			if (typeof EventHandler === 'undefined' || !EventHandler.ParseDate) return;
			let o = FriendsCompass.Origin.Load();
			for (let ev of events) {
				let time = +(EventHandler.ParseDate(ev.date) || 0) || null,
					id = ev.other_player?.player_id;
				if (!time) continue;
				if (!o.from || time < o.from) o.from = time;
				if (typeof id !== 'number') continue;
				if (ev.type === 'friend_accepted') o.acc[id] = time;
				else if (ev.type === 'friend_revoked') o.rev[id] = time;
			}
			o.at = Date.now();
			FH.Storage.setItem(FriendsCompass.Origin.Key, JSON.stringify(o));
			FriendsCompass.RefreshIfOpen();
		},

		// 'out', 'in' or null (open request, self, or not known yet)
		Get: (o, p) => {
			if (p.pending || p.self) return null;
			// marked by the game; also right when an old "accepted" event of an earlier friendship exists
			if (p.incoming) return 'in';
			return p.confirmed || o.acc[p.id] ? 'out' : null;
		}
	},


	/**
	 * Guild details, own store (FriendsCompassGuilds):
	 * { clans: { clanId: { name, ranks: { category: { rank, at } }, rolesAt } }, players: { playerId: { clanId, perm, title } } }.
	 * Filled only from game windows the user opens (guild profile, guild ranking), never requested.
	 * ranks: one entry per ranking the user opened (category value of the game), 'profile' = number in the guild profile.
	 * Load() adds rank / rankAt of the ranking shown (Category) to every guild.
	 * perm = guild rights bitmask (1 founder, 2 leader, 4 inviter, 8 moderator, 16 trusted, 64 battlegrounds officer);
	 * the game leaves the field out for members without rights.
	 */
	Guilds: {
		Key: 'FriendsCompassGuilds',
		// guild ranking by points (clan_battle_clan_global); the guild battlegrounds one is battlegrounds_clan_global
		Category: 'clan_battle_clan_global',
		// ranking whose place the guild profile shows too: the battlegrounds one (own guild 164 there, about 300 by points)
		ProfileCategory: 'battlegrounds_clan_global',
		StaleDays: 30,

		Load: () => {
			let g = JSON.parse(FH.Storage.getItem(FriendsCompass.Guilds.Key) || 'null') || {};
			g.clans = g.clans || {};
			g.players = g.players || {};
			let cat = FriendsCompass.Guilds.Category;
			for (let c of Object.values(g.clans)) {
				// first version stored one rank (battlegrounds ranking)
				if (!c.ranks) c.ranks = c.rank ? { battlegrounds_clan_global: { rank: c.rank, at: c.rankAt } } : {};
				let r = c.ranks[cat] || (FriendsCompass.Guilds.ProfileCategory === cat ? c.ranks.profile : null);
				c.rank = r?.rank;
				c.rankAt = r?.at;
			}
			return g;
		},

		// read only, cached per ranking choice and frozen (ForkPeek, speed 20.12.2026)
		Peek: () => ForkPeek(FriendsCompass.Guilds.Key, () => FriendsCompass.Guilds.Load(), FriendsCompass.Guilds.Category),

		Save: (g) => {
			for (let c of Object.values(g.clans)) { delete c.rank; delete c.rankAt; }
			FH.Storage.setItem(FriendsCompass.Guilds.Key, JSON.stringify(g));
			FriendsCompass.RefreshIfOpen();
		},

		SeeClan: (c) => {
			if (!c || typeof c.id !== 'number' || !Array.isArray(c.members)) return;
			let g = FriendsCompass.Guilds.Load(),
				now = Date.now(),
				old = g.clans[c.id] || {};
			g.clans[c.id] = Object.assign(old, { name: c.name || old.name || '', rolesAt: now });
			g.clans[c.id].ranks = g.clans[c.id].ranks || {};
			if (c.rank > 0) g.clans[c.id].ranks.profile = { rank: c.rank, at: now };
			// members who left: drop the old entries of this guild first
			for (let id in g.players) if (g.players[id].clanId === c.id) delete g.players[id];
			for (let m of c.members) {
				if (typeof m.player_id !== 'number') continue;
				g.players[m.player_id] = { clanId: c.id, perm: m.permissions || 0, title: m.title || '' };
			}
			FriendsCompass.Guilds.Save(g);
		},

		SeeRanking: (r) => {
			let cat = r?.category?.value;
			if (!cat || !Array.isArray(r.rankings) || !r.rankings.some(e => e?.clan?.id)) return;
			let g = FriendsCompass.Guilds.Load(),
				now = Date.now();
			for (let e of r.rankings) {
				let id = e?.clan?.id;
				if (typeof id !== 'number' || !(e.rank > 0)) continue;
				let c = g.clans[id] = g.clans[id] || { ranks: {} };
				c.name = e.clan.name || c.name || '';
				c.ranks[cat] = { rank: e.rank, at: now };
			}
			FriendsCompass.Guilds.Save(g);
		},

		// roles only matter in the top guilds of the global ranking
		Top: 30,
		// top guilds get a gold name and rank
		Highlight: 20,

		// guilds of friends and open requests in the top guilds whose member roles are not known yet, most players first;
		// noRank = guilds whose ranking place was never seen
		Missing: (members) => {
			let clans = FriendsCompass.Guilds.Load().clans,
				all = {};
			for (let p of members) {
				if (!p.clanId) continue;
				let c = all[p.clanId] = all[p.clanId] || { id: p.clanId, name: p.clanName || '', players: [] };
				c.players.push(p.name || '');
			}
			let list = Object.values(all);
			let top = list.filter(c => clans[c.id]?.rank && clans[c.id].rank <= FriendsCompass.Guilds.Top);
			return {
				total: top.length,
				noRank: list.filter(c => !clans[c.id]?.rank).length,
				missing: top.filter(c => !clans[c.id]?.rolesAt).sort((a, b) => b.players.length - a.players.length || a.name.localeCompare(b.name))
			};
		},

		IsStale: (time) => !time || Date.now() - time > FriendsCompass.Guilds.StaleDays * 864e5,

		// founder or leader (crown in the game)
		IsLeader: (perm) => (perm & 3) > 0,

		// crown only in the gold top guilds (setting); an unknown rank counts as not in the top
		ShowCrown: (perm, clan) => FriendsCompass.Guilds.IsLeader(perm)
			&& (!FriendsCompass.GetSetting('crownTopOnly') || (clan?.rank > 0 && clan.rank <= FriendsCompass.Guilds.Highlight))
	},


	/**
	 * Role, guild and guild rank cells: 👑 for a leader (own column next to the player), the guild name,
	 * the guild's ranking place (own column); grey when older than StaleDays.
	 */
	BuildGuildCells: (p, guilds) => {
		let esc = FH.HTML.escapeHtml,
			clan = p.clanId ? guilds.clans[p.clanId] : null,
			member = guilds.players[p.id],
			role = member && member.clanId === p.clanId ? member : null,
			date = (key, time) => FH.helper.str.Replacer(FH.t(key), { rank: clan?.rank, date: moment(time).format('DD.MM.YY') }),
			leader = role && FriendsCompass.Guilds.IsLeader(role.perm),
			crown = role && FriendsCompass.Guilds.ShowCrown(role.perm, clan),
			top = clan?.rank && clan.rank <= FriendsCompass.Guilds.Highlight ? ' fc-top-guild' : '',
			roleTip = [leader ? FH.t('Boxes.FriendsCompass.RoleLeader') : '', role?.title ? '„' + role.title + '“' : '', clan?.rolesAt ? date('Boxes.FriendsCompass.RolesAt', clan.rolesAt) : ''].filter(Boolean).join('\n');

		return {
			role: `<td class="text-center fc-role" title="${esc(roleTip)}">${crown ? `<span class="${FriendsCompass.Guilds.IsStale(clan?.rolesAt) ? 'fc-stale' : ''}">👑</span>` : ''}</td>`,
			guild: `<td class="fc-guild${FriendsCompass.IsOwnGuild(p) ? ' fc-own-guild' : ''}${top}" title="${esc(p.clanName || '')}">${esc(p.clanName || '')}</td>`,
			rank: `<td class="text-center fc-grank${top}${clan?.rank && FriendsCompass.Guilds.IsStale(clan.rankAt) ? ' fc-stale' : ''}" title="${clan?.rank ? esc(date('Boxes.FriendsCompass.GuildRank', clan.rankAt)) : ''}">${clan?.rank || ''}</td>`
		};
	},


	BuildGuilds: (members) => {
		let esc = FH.HTML.escapeHtml,
			m = FriendsCompass.Guilds.Missing(members),
			h = [`<div id="fc-guilds" class="dark-bg">`];

		h.push(`<div class="fc-guilds-head">${FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.GuildsMissing'), { count: m.missing.length, total: m.total, top: FriendsCompass.Guilds.Top })}</div>`);
		if (m.noRank) h.push(`<div class="fc-guilds-head">${FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.GuildsNoRank'), { count: m.noRank })}</div>`);
		if (m.missing.length) {
			h.push(`<div class="fc-guilds-list">`);
			for (let c of m.missing) {
				h.push(`<span class="fc-guild-item" title="${esc(c.players.join(', '))}">${esc(c.name || '#' + c.id)} <b>${c.players.length}</b></span>`);
			}
			h.push(`</div>`);
		}
		h.push(`</div>`);
		return h.join('');
	},


	// no limit of own requests: 140 of 140 is what counts, sent or received alike (confirmed by the user, 20.12.2026)
	// InnoGames support (de, 17.12.2026), confirmed by the user on 19.12.2026
	MaxFriends: 140,


	/**
	 * "→28 · ←4 · ⧗46 · Σ78/140": own accepted requests, received ones, open ones, all together / maximum. Only parts
	 * divided by dots, no sum of the sent ones (wish of the user, 21.12.2026: the line has to fit in one row; it is in the tooltip).
	 * While the direction of a friend is unknown: "32 · ⧗46 · Σ78/140 · hint".
	 */
	BuildCapacity: (friends, open, members, since) => {
		let r = FH.helper.str.Replacer,
			o = FriendsCompass.Origin.Load(),
			dir = { out: 0, in: 0 },
			known = true;
		for (let p of members) {
			let d = FriendsCompass.Origin.Get(o, p);
			if (d) dir[d]++;
			else if (!p.pending && !p.self) known = false;
		}

		let total = friends + open,
			sent = dir.out + open,
			max = FriendsCompass.MaxFriends,
			dot = '<i>·</i>',
			sum = `Σ${total}/${max}`,
			text = known
				? [`→${dir.out}`, `←${dir.in}`, `⧗${open}`, sum].join(dot)
				: [`${friends}`, `⧗${open}`, sum, FH.t('Boxes.FriendsCompass.DirNoEvents')].join(dot),
			title = [
				known ? r(FH.t('Boxes.FriendsCompass.CapacitySent'), { out: dir.out, open: open, sent: sent }) : '',
				known ? r(FH.t('Boxes.FriendsCompass.CapacityReceived'), { in: dir.in }) : '',
				r(FH.t('Boxes.FriendsCompass.CapacityTotal'), { friends: friends, open: open, sum: total, max: max, count: Math.max(max - total, 0) }),
				o.from ? r(FH.t('Boxes.FriendsCompass.DirCount'), { date: moment(o.from).format('DD.MM.YY HH:mm') }) : '',
				since ? FH.t('Boxes.FriendsCompass.Since') + ' ' + moment(since).format('DD.MM.YYYY') : ''
			].filter(Boolean).join('\n');
		return `<span class="fc-cap" title="${FH.HTML.escapeHtml(title)}">${text}</span>`;
	},


	/**
	 * "● 7 ⧗1  ● 2 ⧗24 …": friends and open requests per category, a click adds the category to the table filter or takes it out.
	 * Players without a category (grey ring) only show up when there are some.
	 */
	BuildCatStats: (members) => {
		let stats = { friend: [0, 0], group: [0, 0], snipe: [0, 0], unknown: [0, 0], open: [0, 0] };
		for (let p of members) stats[p.cat || 'open'][p.pending ? 1 : 0]++;

		return `<span class="fc-stats">` + Object.keys(stats).map(c => {
			let [friends, pending] = stats[c],
				active = FriendsCompass.HasCat(c);
			if (c === 'open' && !friends && !pending && !active) return '';
			let title = FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.CatStats'), {
				cat: FH.t('Boxes.FriendsCompass.Cat.' + (FriendsCompass.Categories[c] || 'Open')), friends: friends, open: pending
			});
			return `<span class="fc-stat fc-stat-${c}${active ? ' active' : ''}" data-cat="${c}" title="${FH.HTML.escapeHtml(title)}"><i></i>${friends}${pending ? `<small>⧗${pending}</small>` : ''}</span>`;
		}).join('') + `</span>`;
	},


	HasCat: (cat) => FriendsCompass.Filter.split('+').includes(cat),


	/**
	 * Switch one category of the filter on or off; none left = all.
	 */
	ToggleCat: (cat) => {
		FriendsCompass.Filter = [...Object.keys(FriendsCompass.Categories), 'open']
			.filter(c => FriendsCompass.HasCat(c) !== (c === cat)).join('+') || 'all';
	},


	SetCategory: (id, cat) => {
		let data = FriendsCompass.Load(),
			entry = data.players[id];
		if (!entry || entry.cat === cat) return;

		entry.cat = cat;
		data.log.push({ date: Date.now(), type: 'cat', id: Number(id), name: entry.name, cat: cat });
		FriendsCompass.Save(data);
	},


	/**
	 * Current friends with rank and page like in the game: ordered by score, the own city counts as well.
	 */
	GetRanked: (data) => {
		let list = Object.keys(data.players)
			.map(id => Object.assign({ id: Number(id) }, data.players[id]))
			.filter(p => !p.removed && !p.pending);

		if (data.selfId !== null && data.selfScore !== undefined) {
			list.push({ id: data.selfId, name: data.selfName, score: data.selfScore, self: true });
		}

		list.sort((a, b) => (b.score || 0) - (a.score || 0));
		list.forEach((p, i) => {
			p.rank = i + 1;
			p.page = Math.ceil(p.rank / FriendsCompass.PageSize);
		});

		return list;
	},


	Show: () => {
		if ($('#FriendsCompass').length === 0) {
			FH.HTML.Box({
				id: 'FriendsCompass',
				title: FH.t('Boxes.FriendsCompass.Title'),
				auto_close: true,
				dragdrop: true,
				minimize: true,
				resize: true,
				minSize: {w: 480, h: 180},
				settings: FriendsCompass.ShowSettings
			});
			FH.HTML.AddCssFile('friendscompass');
		}
		else {
			FH.HTML.CloseOpenBox('FriendsCompass');
			return;
		}

		FriendsCompass.BuildBody();
	},


	/**
	 * Opens the box if needed and shows the row of a friend (filter and search give way). Nothing happens for others.
	 */
	ShowPlayer: async (id) => {
		let p = FriendsCompass.Load().players[id];
		if (!p || p.removed || p.incoming && p.pending) return;
		if ($('#FriendsCompass').length === 0) FriendsCompass.Show();
		else if (!$('#FriendsCompass').hasClass('open')) $('#FriendsCompass .window-minimize').trigger('click');

		FriendsCompass.Filter = 'all';
		FriendsCompass.Search = '';
		FriendsCompass.Adv.On = {};
		await FriendsCompass.BuildBody();
		FriendsCompass.Flash(id);
	},


	Flash: (id) => {
		let $row = $('#fc-row-' + id);
		if (!$row.length) return;
		$row[0].scrollIntoView({ block: 'center' });
		$row.addClass('fc-flash');
		setTimeout(() => $row.removeClass('fc-flash'), 1200);
	},


	// folded: only remembered, drawn once on unfolding (speed, 20.12.2026)
	Dirty: false,
	RefreshIfOpen: () => {
		let box = document.getElementById('FriendsCompass');
		if (!box) return;
		if (box.classList.contains('closed')) {
			FriendsCompass.Dirty = true;
			if (!box.dataset.lazy) {
				box.dataset.lazy = '1';
				new MutationObserver(() => {
					if (FriendsCompass.Dirty && !box.classList.contains('closed')) { FriendsCompass.Dirty = false; FriendsCompass.BuildBody(); }
				}).observe(box, { attributes: true, attributeFilter: ['class'] });
			}
			return;
		}
		FriendsCompass.Dirty = false;
		FriendsCompass.BuildBody();
	},


	BuildBody: async () => {
		let data = FriendsCompass.Load(),
			ranked = FriendsCompass.GetRanked(data),
			invest = await FriendsCompass.GetInvestCounts(),
			esc = FH.HTML.escapeHtml,
			h = [];

		let pendingList = Object.keys(data.players)
			.map(id => Object.assign({ id: Number(id) }, data.players[id]))
			.filter(p => p.pending && !p.removed && !p.incoming)
			.sort((a, b) => (b.score || 0) - (a.score || 0));

		// open requests count like friends for the categories (expected to be accepted), but have no rank yet
		let members = ranked.filter(p => !p.self).concat(pendingList);
		let counts = { all: 0, open: 0, friend: 0, group: 0, snipe: 0, unknown: 0 };
		for (let p of members) {
			counts.all++;
			counts[p.cat || 'open']++;
		}

		// Arcs, profits and durations are needed for the filter "Check" and the columns
		if (FriendsCompass.Points.Start === undefined) await FriendsCompass.Points.Load();
		let arcs = await FriendsCompass.Arcs(), profits = typeof ProfitTracker !== 'undefined' ? ProfitTracker.Stats() : null,
			allAges = await FriendsCompass.Age.Map(data),
			check = FriendsCompass.Check.Judge(ranked, allAges, arcs, profits, profits && ProfitTracker.BP);

		// several categories: only the closed list shows it, its entries stay the same
		let multi = FriendsCompass.Filter.includes('+') ? FriendsCompass.Filter.split('+') : null;
		let option = (value, label) => `<option value="${value}"${FriendsCompass.Filter === value ? ' selected' : ''}>${label}</option>`;

		h.push(`<div class="fc-bar dark-bg">`);
		h.push(`<select id="fc-filter">
			${option('all', FH.t('Boxes.FriendsCompass.Filter.All') + ` (${counts.all})`)}
			${option('open', FH.t('Boxes.FriendsCompass.Cat.Open') + ` (${counts.open})`)}
			${Object.keys(FriendsCompass.Categories).map(c => option(c, FH.t('Boxes.FriendsCompass.Cat.' + FriendsCompass.Categories[c]) + ` (${counts[c]})`)).join('')}
			${multi ? `<option value="${FriendsCompass.Filter}" selected hidden>${FH.t('Boxes.FriendsCompass.Filter.Multi')} (${multi.reduce((sum, c) => sum + counts[c], 0)})</option>` : ''}
			${option('check', FH.t('Boxes.FriendsCompass.Filter.Check') + ` (${check ? check.out.length : '…'})`)}
			${option('pending', FH.t('Boxes.FriendsCompass.Filter.Pending') + ` (${pendingList.length})`)}
			${option('removed', FH.t('Boxes.FriendsCompass.Filter.Removed'))}
		</select>`);
		// only while somebody has no category yet
		h.push(`<button id="fc-log-toggle" class="btn btn-mid${FriendsCompass.ShowLog ? ' btn-active' : ''}">${FH.t('Boxes.FriendsCompass.Log')}</button>`);
		h.push(`<input type="search" id="fc-search" placeholder="${FH.t('Boxes.FriendsCompass.Search')}" value="${esc(FriendsCompass.Search)}" autocomplete="off" />`);
		// special GBs (◆) next to the search: choice and bronze/gold of the ◆ column (wish of the user, 21.12.2026)
		// dots per page (◉) on or off like in the investments, off by default (wish of the user, 21.12.2026)
		h.push(`<button id="fc-compass-toggle" class="btn${FriendsCompass.ShowDots() ? ' btn-active' : ''}" title="${esc(FH.t('Boxes.FriendsCompass.DotsToggle'))}">◉</button>`);
		// more filters for sorting friends out now and then (wish of the user, 21.12.2026)
		h.push(`<button id="fc-adv-toggle" class="btn${FriendsCompass.Adv.Active() || FriendsCompass.Age.Active() ? ' btn-active' : ''}" title="${esc(FH.t('Boxes.FriendsCompass.Adv.Toggle'))}"><i>◉</i>${FriendsCompass.Adv.Icon}</button>`);
		// two ◆ columns instead of the Br/Au switch (21.12.2026), so only the choice is left here
		h.push(`<span class="fc-bp-switch"><span class="fc-bp-special" title="${esc(FH.t('Boxes.ProfitTracker.BP.SpecialPick'))}">◆</span></span>`);
		h.push(`<div class="fc-summary">`);
		h.push(FriendsCompass.BuildCatStats(members));
		h.push(FriendsCompass.BuildCapacity(ranked.filter(p => !p.self).length, pendingList.length, members, data.since));
		h.push(`</div></div>`);
		if (typeof Backup !== 'undefined') h.push(Backup.WarningHtml());

		if (members.length === 0 && FriendsCompass.Filter !== 'removed') {
			h.push(`<div class="fc-empty">${FH.t('Boxes.FriendsCompass.NoData')}</div>`);
			$('#FriendsCompassBody').html(h.join(''));
			return;
		}

		// compass: one dot per friend, 5 per page like the social bar; only drawn when switched on (◉)
		if (FriendsCompass.ShowDots()) {
		h.push(`<div id="fc-compass" class="dark-bg">`);
		let pages = ranked.length ? ranked[ranked.length - 1].page : 0;
		for (let page = 1; page <= pages; page++) {
			h.push(`<div class="fc-page"><span class="fc-label">${page}</span>`);
			for (let p of ranked.filter(x => x.page === page)) {
				let cls = p.self ? 'self' : (p.cat || 'open');
				h.push(`<span class="fc-dot ${cls}" data-id="${p.id}" title="#${p.rank} ${esc(p.name || '')}"></span>`);
			}
			h.push(`</div>`);
		}
		// open requests: not in the social bar yet, own group behind the pages
		if (pendingList.length) {
			h.push(`<div class="fc-page fc-page-pending"><span class="fc-label" title="${FH.t('Boxes.FriendsCompass.Filter.Pending')}">⧗</span>`);
			for (let p of pendingList) {
				h.push(`<span class="fc-dot ${p.cat || 'open'} pending" data-id="${p.id}" title="${FH.t('Boxes.FriendsCompass.Filter.Pending')}: ${esc(p.name || '')}"></span>`);
			}
			h.push(`</div>`);
		}
		h.push(`</div>`);
		}

		if (FriendsCompass.ShowLog) {
			h.push(FriendsCompass.BuildLog(data));
		}

		// table
		let rows = FriendsCompass.Filter === 'removed'
			? Object.keys(data.players).map(id => Object.assign({ id: Number(id) }, data.players[id])).filter(p => p.removed).sort((a, b) => b.removed - a.removed)
			: FriendsCompass.Filter === 'pending'
			? pendingList
			: FriendsCompass.Filter === 'check'
			? check?.out || []
			: members.filter(p => FriendsCompass.Filter === 'all' || FriendsCompass.HasCat(p.cat || 'open'));

		// stake, return and profit per player in every view; the snipe list starts with the best profit
		// all finished investments per player (database), loaded in the background, the column follows (20.12.2026)
		if (typeof ProfitTracker !== 'undefined') ProfitTracker.LoadDone();
		let adv = await FriendsCompass.Adv.Apply(ranked.filter(p => !p.self), arcs, profits),
			sortCol = FriendsCompass.SortCol || (adv ? 'adv' : null) || (profits && FriendsCompass.Filter === 'snipe' ? 'profit' : null),
			sortDir = FriendsCompass.SortCol ? FriendsCompass.SortDir : adv ? 1 : -1;
		if (adv) {
			rows = rows.filter(p => adv[p.id] !== undefined);
			// their columns give way to the rank
			if (['role', 'grank', 'guild'].includes(sortCol)) { sortCol = 'adv'; sortDir = 1; }
		}
		else if (sortCol === 'adv') sortCol = null;
		if (!profits && ['stake', 'return', 'profit', 'run'].includes(sortCol)) sortCol = null;
		let ages = ['removed', 'pending'].includes(FriendsCompass.Filter) ? {} : allAges;
		if (FriendsCompass.Age.Active()) rows = rows.filter(p => FriendsCompass.Age.On.includes(ages[p.id]?.g));
		// the single ◆ column of before (bpp) is gone, a hidden BP column does not sort either
		if (sortCol === 'bpp' || (sortCol?.startsWith('bp') && !ProfitTracker.BPCols?.().some(c => c.sort === sortCol))) sortCol = null;

		let grouped = FriendsCompass.Age.Grouped(sortCol);

		// column sort (click on a header), before working mode so it orders inside the open / sorted blocks
		if (sortCol) {
			let key = sortCol === 'adv' ? p => adv[p.id] : sortCol === 'age' ? p => ages[p.id]?.t || null : FriendsCompass.SortKey(sortCol, invest, profits, arcs),
				dir = sortDir, group = p => ages[p.id]?.g ?? -1;
			rows = rows.slice().sort((a, b) => {
				// what adds up over time only beside friends of the same duration, longest first in both directions
				if (grouped && group(a) !== group(b)) return group(b) - group(a);
				let x = key(a), y = key(b);
				// empty values (no rank, no guild …) always at the end
				if (x === null || y === null) return (x === null) - (y === null);
				return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir;
			});
		}

		// the removed list is about the date, so it always shows it
		let showDate = FriendsCompass.Filter === 'removed' || FriendsCompass.GetSetting('showSinceCol');
		// fork: the column "since" turns into the point change of 7 days (wish of the user, 20.12.2026)
		let pts = FriendsCompass.Filter !== 'removed' && FriendsCompass.Points.Mode() === 'pts';
		if (pts) await FriendsCompass.Points.Load();

		let dateCls = 'fc-date' + (FriendsCompass.Filter === 'removed' ? ' fc-date-keep' : '');

		let th = (col, cls, label, noArrow, title) => {
			let arrow = !noArrow && sortCol === col ? `<span class="fc-arrow">${sortDir === 1 ? ' ▲' : ' ▼'}</span>` : '';
			return `<th class="fc-sortable ${cls}" data-sort="${col}"${title ? ` title="${title}"` : ''}>${label}${arrow}</th>`;
		};

		h.push(`<table class="foe-table fc-table"><thead><tr>
			${th('rank', '', '#')}
			${th('name', 'fc-name', FH.t('Boxes.FriendsCompass.Player'))}
			${th('arc', 'text-center fc-arc', FH.t('Boxes.FriendsCompass.Arc'), false, FH.t('Boxes.FriendsCompass.ArcDesc'))}
			${adv ? th('adv', 'text-right fc-adv', FriendsCompass.Adv.Icon + '%', false, esc(FH.t('Boxes.FriendsCompass.Adv.ColDesc')))
				: th('role', 'text-center fc-role', '👑', false, FH.t('Boxes.FriendsCompass.RoleDesc'))
				+ th('grank', 'text-center fc-grank', FH.t('Boxes.FriendsCompass.GuildRankShort'), false, FH.t('Boxes.FriendsCompass.GuildRankDesc'))
				+ th('guild', 'fc-guild', FH.t('Boxes.FriendsCompass.Guild'))}
			${th('age', 'text-center fc-age-cell', FH.t('Boxes.FriendsCompass.Age.Head'), false, esc(FH.t('Boxes.FriendsCompass.Age.Desc')))}
			${th('score', 'text-right', FH.t('Boxes.FriendsCompass.Score'))}
			${th('cat', 'text-center', '<span class="fc-chip fc-chip-open fc-chip-head"></span>', false, FH.t('Boxes.FriendsCompass.Category'))}
			${th('nosnipe', 'text-center nosnipe-col', '<span class="nosnipe-head"></span>', true, esc(FH.t('Boxes.NoSnipe.Desc').replace('<br>', '\n')))}
			${th('invest', 'text-center fc-inv', FH.t('Boxes.FriendsCompass.Invest'), false, FH.t(profits ? 'Boxes.ProfitTracker.CountDesc' : 'Boxes.FriendsCompass.InvestDesc'))}
			${profits ? th('stake', 'text-right', FH.t('Boxes.ProfitTracker.Stake'), false, FH.t('Boxes.ProfitTracker.StakeDesc')) + th('return', 'text-right', FH.t('Boxes.ProfitTracker.Return'), false, FH.t('Boxes.ProfitTracker.ReturnDesc')) + th('profit', 'fc-gain', FH.t('Boxes.ProfitTracker.Profit'), false, FH.t('Boxes.ProfitTracker.ProfitDesc')) + th('run', 'fc-run', '⧗', false, FH.t('Boxes.ProfitTracker.RunDesc'))
				+ ProfitTracker.BPCols().map(c => th(c.sort, c.cls, c.special ? '◆' : FH.t('Boxes.ProfitTracker.BP.Bronze'), false, FH.t(c.special ? 'Boxes.ProfitTracker.BP.PrioDesc' : 'Boxes.ProfitTracker.BP.Desc'))).join('') : ''}
			${showDate ? th('date', dateCls, (FriendsCompass.Filter === 'removed' ? '' : `<span class="fc-colswap" title="${FH.t('Boxes.FriendsCompass.Points.Swap')}">⇄</span>`) + FH.t(FriendsCompass.Filter === 'removed' ? 'Boxes.FriendsCompass.RemovedAt' : pts ? 'Boxes.FriendsCompass.Points.Head' + (FriendsCompass.Points.Pct() ? 'Pct' : '') : 'Boxes.FriendsCompass.FirstSeen').replace('__days__', FriendsCompass.Points.Days()), false, pts ? FriendsCompass.Points.T(FriendsCompass.Points.Pct() ? 'DescPct' : 'Desc') : '') : ''}
		</tr></thead><tbody>`);

		let origin = FriendsCompass.Origin.Load(),
			guilds = FriendsCompass.Guilds.Peek(), lastGroup;
		for (let p of rows) {
			let ageGroup = ages[p.id]?.g ?? -1, newGroup = grouped && lastGroup !== undefined && ageGroup !== lastGroup;
			lastGroup = ageGroup;
			let cat = p.cat || '';
			let date = FriendsCompass.Filter === 'removed' ? p.removed : p.firstSeen;
			let suggest = FriendsCompass.SuggestSnipe(p, invest);
			let gc = FriendsCompass.BuildGuildCells(p, guilds);

			h.push(`<tr id="fc-row-${p.id}" data-name="${esc(FriendsCompass.Normalize(p.name))}" class="fc-cat-${cat || 'open'}${p.pending ? ' fc-pending' : ''}${newGroup ? ' fc-age-new' : ''}">
				<td class="fc-rank" title="${p.rank ? FH.t('Boxes.FriendsCompass.Page') + ' ' + p.page + '/' + (p.rank - (p.page - 1) * FriendsCompass.PageSize) : ''}">${p.rank || '-'}</td>
				<td class="fc-name">${FriendsCompass.BuildDir(origin, p)}${FriendsCompass.BuildPlayerCell(p.id, p.name || '', p.note)}</td>
				${FriendsCompass.BuildArcCell(p, arcs)}
				${adv ? FriendsCompass.Adv.Cell(p, adv) : gc.role + gc.rank + gc.guild}
				<td class="text-center fc-age-cell">${FriendsCompass.Age.Chip(ages[p.id])}</td>
				<td class="text-right fc-score" title="${FH.HTML.Format(p.score || 0)}"><small>${FriendsCompass.UnitHtml(FriendsCompass.ShortNumber(p.score))}</small></td>
				<td class="text-center fc-cat-cell">${FriendsCompass.BuildChip(cat, p.id)}${suggest ? `<span class="fc-chip fc-suggest" data-id="${p.id}" title="${FH.t('Boxes.FriendsCompass.SuggestDesc')}">S?</span>` : ''}</td>
				${NoSnipe.Cell(p.id)}
				<td class="text-center fc-inv">${(profits ? ProfitTracker.Count(profits[p.id], p.id) : invest[p.id]) || ''}${FriendsCompass.Filter === 'check' && profits?.[p.id]?.openN ? `<small class="fc-check-run">+${profits[p.id].openN}</small>` : ''}</td>
				${profits ? ProfitTracker.Cells(profits[p.id]) + ProfitTracker.BPCells(p.id) : ''}
				${showDate && pts ? FriendsCompass.Points.Cell(p, dateCls) : showDate ? `<td class="${dateCls}" title="${date ? moment(date).format('DD.MM.YYYY HH:mm') : ''}"><small>${date ? moment(date).format(moment(date).isSame(moment(), 'year') ? 'DD.MM.' : 'DD.MM.YY') : ''}</small></td>` : ''}
			</tr>`);
		}

		if (rows.length === 0) {
			h.push(`<tr><td colspan="${(showDate ? 12 : 11) - (adv ? 2 : 0) + (profits ? 4 + ProfitTracker.BPCols().length : 0)}" class="text-center">${FH.t('Boxes.FriendsCompass.NoRows')}</td></tr>`);
		}
		h.push(`</tbody></table>`);
		if (FriendsCompass.Filter === 'check') h.push(FriendsCompass.Check.Note(check));

		// keep typing in the search field when new game data rebuilds the box
		let searchFocus = document.activeElement?.id === 'fc-search' ? document.activeElement.selectionStart : null;

		$('#FriendsCompassBody').html(h.join(''));
		FriendsCompass.FixHead();
		FriendsCompass.Bind();
		FriendsCompass.ApplySearch();

		if (searchFocus !== null) {
			let el = document.getElementById('fc-search');
			el.focus();
			el.setSelectionRange(searchFocus, searchFocus);
		}
	},


	/**
	 * The column heads stick right below the top bar, whose height changes when it wraps.
	 */
	FixHead: () => {
		FriendsCompass.BarObserver?.disconnect();
		let body = document.getElementById('FriendsCompassBody'),
			bar = body?.querySelector('.fc-bar');
		if (!bar) return;
		// 1px overlap, else rows shine through at fractional heights
		FriendsCompass.BarObserver = new ResizeObserver(() => body.style.setProperty('--fc-bar', (bar.offsetHeight - 1) + 'px'));
		FriendsCompass.BarObserver.observe(bar);
	},


	/**
	 * Only received requests get an arrow (←), so they stand out. Sent ones keep an empty place with the tooltip, unknown ones get nothing.
	 */
	BuildDir: (o, p) => {
		let dir = FriendsCompass.Origin.Get(o, p);
		if (!dir) return '';
		let title = FH.t('Boxes.FriendsCompass.Dir.' + dir) + (dir === 'out' && o.acc[p.id] ? ' · ' + moment(o.acc[p.id]).format('DD.MM.YY HH:mm') : '');
		return `<span class="fc-dir fc-dir-${dir}" title="${FH.HTML.escapeHtml(title)}">${dir === 'in' ? '←' : '&nbsp;'}</span>`;
	},


	ChipLetters: { friend: 'F', group: 'B', snipe: 'S', unknown: '?' },


	/**
	 * Category as a small coloured rectangle with a letter (the row colour carries the meaning, the letter keeps it readable).
	 */
	BuildChip: (cat, id) => {
		let label = FH.t('Boxes.FriendsCompass.Cat.' + (FriendsCompass.Categories[cat] || 'Open'));
		return `<span class="fc-chip fc-chip-${cat || 'open'}"${id !== undefined ? ` data-id="${id}"` : ''} data-cat="${cat}" title="${label}">${FriendsCompass.ChipLetters[cat] || ''}</span>`;
	},


	/**
	 * Small palette under a chip: the four categories and × (no category).
	 */
	OpenPicker: ($chip) => {
		let id = $chip.attr('data-id');
		$('.fc-picker').remove();

		let $picker = $(`<div class="fc-picker">
			${Object.keys(FriendsCompass.Categories).map(c => FriendsCompass.BuildChip(c)).join('')}
			<span class="fc-chip fc-chip-clear" data-cat="" title="${FH.t('Boxes.FriendsCompass.Cat.Open')}">×</span>
		</div>`);

		let r = $chip[0].getBoundingClientRect();
		$picker.css({ top: r.bottom + 2, left: r.left });
		$('body').append($picker);

		$picker.on('click', '.fc-chip', function (e) {
			e.stopPropagation();
			FriendsCompass.SetCategory(id, $(this).attr('data-cat'));
			$picker.remove();
			FriendsCompass.BuildBody();
		});
		$(document).one('click', () => $picker.remove());
	},


	/**
	 * Player name truncates with "…", the link icon stays visible (like in the investments box). A saved note is in the tooltip.
	 */
	BuildPlayerCell: (playerId, playerName, note) => {
		let name = FH.HTML.escapeHtml(playerName),
			title = name + (note ? '\n' + FH.t('Boxes.FriendsCompass.Note') + ': ' + FH.HTML.escapeHtml(note) : ''),
			nameHtml = `<span class="pname">${name}</span>`,
			url = FH.Main.GetPlayerLinkURL(playerId),
			inner = url === '#' ? nameHtml : `<a class="external-link game-cursor player-link" href="${url}" target="_blank">${nameHtml}<span class="picon">${FH.Links.Icon}</span></a>`;
		return `<div class="fc-player" title="${title}">${inner}</div>`;
	},


	/**
	 * Filter "Check" (decided by the user, 31.12.2026): snipe friends that could give up their slot: no gold Arc (it always
	 * protects), a friend for at least Days, and per week less than FP profit (booked + safe running ones) and less than BP
	 * blueprints. Growth is no reason any more, it hardly tells the later profit (dev/docs/datascience.md chapter 9). Only shows.
	 */
	Check: {
		Days: 7,
		FP: 500,
		BP: 20,

		/**
		 * list = friends, ages = Age.Map, arcs = Arcs, profits = ProfitTracker.Stats, bps = ProfitTracker.BP
		 * → { out: [candidates, lowest profit per week first], unsure: [the same with unknown Arc], few: number of too new ones },
		 * null as long as profits, blueprints or Arcs are not loaded
		 */
		Judge: (list, ages, arcs, profits, bps, now = Date.now()) => {
			if (!arcs || !profits || !bps) return null;
			let C = FriendsCompass.Check, res = { out: [], unsure: [], few: 0 }, fp = {};
			for (let p of list) {
				if (p.self || p.cat !== 'snipe' || arcs[p.id]?.gold) continue;
				let weeks = ages[p.id] ? (now - ages[p.id].t) / (7 * 864e5) : 0, s = profits[p.id], bp = bps[p.id];
				if (weeks * 7 < C.Days) { res.few++; continue; }
				fp[p.id] = (s ? s.profit + s.openProfit : 0) / weeks;
				if (fp[p.id] >= C.FP || (bp ? bp.b + bp.g : 0) / weeks >= C.BP) continue;
				res[arcs[p.id] ? 'out' : 'unsure'].push(p);
			}
			for (let key of ['out', 'unsure']) res[key].sort((a, b) => fp[a.id] - fp[b.id]);
			return res;
		},

		Note: (check) => {
			let C = FriendsCompass.Check, t = (key, o) => FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Check' + key), o);
			if (!check) return `<div class="fc-check-note">${t('Loading', {})}</div>`;
			return `<div class="fc-check-note">${t('Desc', { days: C.Days, fp: C.FP, bp: C.BP })}`
				+ (check.few ? '<br>' + t('Few', { n: check.few, days: C.Days }) : '')
				+ (check.unsure.length ? '<br>' + t('Unsure', { n: check.unsure.length, names: FH.HTML.escapeHtml(check.unsure.map(p => p.name).join(', ')) }) : '') + '</div>';
		}
	},


	/**
	 * Level of the Arc per player whose GB list was opened { id: { level, gold, time } }, level 0 = no Arc in the list;
	 * null while the database is not open yet (it draws the box again).
	 */
	Arcs: async () => {
		let cache = typeof OpenGBs !== 'undefined' ? await OpenGBs.Load().catch(() => null) : null, res = {};
		if (!cache) return null;
		for (let r of Object.values(cache)) {
			let arc = r.gb === 'X_FutureEra_Landmark1';
			if (arc || !res[r.player]) res[r.player] = { level: arc ? r.level : 0, gold: arc && !!r.gold, time: r.time };
		}
		return res;
	},


	/**
	 * Level of the Arc, gold from level 100 (wish of the user, 21.12.2026, instead of the activity: nearly all friends had
	 * ●). Less active ones still get their coloured "!", the activity and since when it is so are in the tooltip.
	 * (The game has no online status for friends: its own menu only says "last activity: within the last 2 days".)
	 */
	BuildArcCell: (p, arcs) => {
		if (p.self) return `<td></td>`;
		let arc = arcs?.[p.id], act = p.activity === undefined ? null : Math.max(0, Math.min(2, p.activity)),
			title = !arc ? FH.t('Boxes.FriendsCompass.ArcUnknown') : FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.' + (arc.level ? 'ArcTip' : 'ArcNone')), { level: arc.level, date: moment(arc.time).format('DD.MM.YY') });
		if (act !== null) title += '\n' + FH.t('Boxes.Investment.Activity.' + act) + (p.activitySince ? ' · ' + FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.ActivitySince'), { date: moment(p.activitySince).format('DD.MM.YY') }) : '');
		return `<td class="text-center fc-arc" title="${FH.HTML.escapeHtml(title)}"><span class="${arc?.gold ? 'fc-arc-gold' : 'fc-arc-low'}">${!arc ? '?' : arc.level || '–'}</span>${act !== null && act < 2 ? `<span class="fc-act fc-act-${act}">!</span>` : ''}</td>`;
	},


	// the four BP columns can be hidden one by one (wish of the user, 21.12.2026: e.g. bronze no longer relevant)
	// dots per page (◉), off unless switched on (21.12.2026)
	ShowDots: () => FH.Storage.getItem('FriendsCompassDots') === '1',


	SettingsDefaults: { showSinceCol: 1, crownTopOnly: 1, bpBronze: 1, bpGold: 1, bpSpecBronze: 1, bpSpecGold: 1 },


	GetSetting: (key) => {
		let s = JSON.parse(FH.Storage.getItem('FriendsCompassSettings') || '{}') || {};
		return (s[key] !== undefined ? s[key] : FriendsCompass.SettingsDefaults[key]) === 1;
	},


	ShowSettings: () => {
		let c = [],
			box = (key, label) => `<input id="fc-set-${key}" type="checkbox"${FriendsCompass.GetSetting(key) ? ' checked="checked"' : ''} /> <label for="fc-set-${key}">${label}</label><br>`;

		c.push(box('showSinceCol', FH.t('Boxes.FriendsCompass.Settings.SinceCol')));
		c.push(box('crownTopOnly', FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Settings.CrownTopOnly'), { top: FriendsCompass.Guilds.Highlight })));
		c.push(`<hr /><p><strong>${FH.t('Boxes.FriendsCompass.Settings.BPCols')}</strong></p>`);
		for (let k of ['bpBronze', 'bpGold', 'bpSpecBronze', 'bpSpecGold']) c.push(box(k, FH.t('Boxes.FriendsCompass.Settings.' + k)));
		c.push(`<hr /><p><button id="fc-export" class="btn btn-mid" title="${FH.t('Boxes.FriendsCompass.ExportDesc')}">${FH.t('Boxes.FriendsCompass.Export')}</button></p>`);
		let players = Object.values(FriendsCompass.Load().players).filter(p => !p.removed && !(p.pending && p.incoming));
		c.push(`<hr /><p title="${FH.t('Boxes.FriendsCompass.GuildsDesc')}"><strong>${FH.t('Boxes.FriendsCompass.Guilds')}</strong></p>`);
		c.push(FriendsCompass.BuildGuilds(players));
		c.push(`<hr /><p class="fc-legend">${FH.t('Boxes.Investment.Activity.Legend')}<br>${FH.t('Boxes.FriendsCompass.ActivityLegendExtra')}</p>`);
		c.push(`<p><button id="fc-settings-save" class="btn saveSettings">${FH.t('Boxes.Investment.Overview.SettingsSave')}</button></p>`);

		$('#FriendsCompassSettingsBox').html(c.join(''));
		$('#fc-settings-save').on('click', FriendsCompass.SaveSettings);
		$('#fc-export').on('click', function () {
			FriendsCompass.Export($(this));
		});
	},


	SaveSettings: () => {
		let value = {};
		for (let key in FriendsCompass.SettingsDefaults) value[key] = $('#fc-set-' + key).is(':checked') ? 1 : 0;
		FH.Storage.setItem('FriendsCompassSettings', JSON.stringify(value));

		$('#FriendsCompassSettingsBox').fadeToggle('fast', function () {
			$(this).remove();
			FriendsCompass.BuildBody();
		});
	},


	/**
	 * Own guild: flag from the game, else same guild id as the own city.
	 */
	IsOwnGuild: (p) => p.guildMember === true || (!!p.clanId && p.clanId === FH.Guild.ID),


	/**
	 * Snipe suggestion (only a hint, never set on its own): no category yet, running investments, not in the own guild.
	 */
	SuggestSnipe: (p, invest) => !p.cat && !NoSnipe.Has(p.id) && (invest[p.id] || 0) > 0 && !FriendsCompass.IsOwnGuild(p),


	/**
	 * Value to sort a table row by; null = empty, always last.
	 */
	/**
	 * Point change of the last 7 days per friend (wish of the user, 20.12.2026): rolling window, points of the latest
	 * value minus the points 7 days before it (a sum, not a daily average). Start values imported once from ForgeDB
	 * (foestats.com, data/forgedb-start.json, local only, exception in AGENTS.md): points then, 1, 7 and 30 days before.
	 * They only count before the first own value of a player, so after 7 days of own values only the points the game
	 * sends anyway are used (tracking table scores, the list, PlayerTrace). Between two known values straight, nothing
	 * before the first one; a gap of more than 2 days around the start of the window is marked as estimate.
	 */
	Points: {
		Day: 86400000,
		// longer gap between two known values around the start of the window: shown as estimate
		EstGap: 2 * 86400000,
		Start: undefined,
		Rows: {},
		Mode: () => FriendsCompass.Points.Days() ? 'pts' : 'since',
		SetMode: (mode) => FH.Storage.setItem('FriendsCompassDateCol', mode),
		// ⇄ goes 3 T % → 7 T % → 3 T → 7 T → since, percent by default (wish of the user, 21.12.2026: activity in percent,
		// points on demand; 30 days gone from the column, still in the curves). 'pts' of before = 7 days of points
		Cycle: ['pct3', 'pct7', 'pts3', 'pts', 'since'],
		Key: () => {
			let k = FH.Storage.getItem('FriendsCompassDateCol');
			return FriendsCompass.Points.Cycle.includes(k) ? k : 'pct3';
		},
		Days: () => ({ pct3: 3, pct7: 7, pts3: 3, pts: 7 })[FriendsCompass.Points.Key()] || 0,
		Pct: () => FriendsCompass.Points.Key().startsWith('pct'),
		Next: () => {
			let P = FriendsCompass.Points;
			P.SetMode(P.Cycle[(P.Cycle.indexOf(P.Key()) + 1) % P.Cycle.length]);
		},
		// percent short: one decimal below 10, without the sign "%" (the head says it)
		PctText: (v) => {
			let a = Math.abs(v), t = a < 10 ? a.toFixed(1).replace('.', FH.t('Boxes.FriendsCompass.Points.Dec')) : String(Math.round(a));
			return (v > 0 ? '+' : v < 0 ? '−' : '') + t;
		},
		// texts with the days of the column
		T: (key) => FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Points.' + key), { days: FriendsCompass.Points.Days() || 7 }),

		Load: async () => {
			let P = FriendsCompass.Points;
			if (P.Start === undefined) P.Start = await fetch(FH.extUrl + 'js/web/friendscompass/data/forgedb-start.json').then(r => r.ok ? r.json() : null).catch(() => null);
			let rows = [];
			try { rows = typeof Tracking !== 'undefined' && Tracking.db ? await Tracking.db.scores.toArray() : []; }
			catch (e) { console.warn('[FriendsCompass]', e); }
			P.Rows = {};
			for (let r of rows) {
				if (typeof r.score !== 'number' || !r.time) continue;
				let list = P.Rows[r.player] ||= [];
				if (typeof r.first === 'number' && r.firstTime < r.time) list.push({ t: r.firstTime, v: r.first });
				list.push({ t: r.time, v: r.score });
			}
		},

		/**
		 * Latest score the game sent for a player and the time it was sent: { v, t } or null.
		 * scoreAt 0 = time unknown (score taken from an older list), entries without scoreAt are from before 20.12.2026.
		 */
		Seen: (p, id) => {
			let t = typeof PlayerTrace !== 'undefined' ? PlayerTrace.Load()[id ?? p.id] : null,
				at = p.scoreAt === undefined ? p.lastSeen : p.scoreAt,
				own = typeof p.score === 'number' && at ? { v: p.score, t: at } : null;
			if (typeof t?.sc === 'number' && t.scl > (own?.t || 0)) return { v: t.sc, t: t.scl };
			return own;
		},

		Known: (p) => {
			let P = FriendsCompass.Points, s = P.Start?.players?.[p.id], list = (P.Rows[p.id] || []).slice(), seen = P.Seen(p);
			if (seen) list.push(seen);
			// ForgeDB only before the own values: ForgeDB and game can differ a little at the same time (20.12.2026: 128 of 140
			// equal, ForgeDB time about 20-40 min later than the real state), that difference must not count as change
			let first = list.reduce((m, x) => Math.min(m, x.t), Infinity);
			if (s && typeof s.points === 'number') {
				let u = Date.parse(s.upd);
				if (u) list.push(...[{ t: u - 30 * P.Day, v: s.points - s.d30 }, { t: u - 7 * P.Day, v: s.points - s.d7 }, { t: u - P.Day, v: s.points - s.d1 }, { t: u, v: s.points }].filter(x => x.t < first));
			}
			return list.filter(x => typeof x.v === 'number' && !isNaN(x.v)).sort((a, b) => a.t - b.t);
		},

		// value at time t: { v, gap } (gap = time between the two known values used), null before the first one
		At: (list, t) => {
			if (!list.length || t < list[0].t) return null;
			for (let i = list.length - 1; i >= 0; i--) {
				if (list[i].t > t) continue;
				let a = list[i], b = list[i + 1];
				return !b || b.t === a.t || a.t === t ? { v: a.v, gap: 0 } : { v: a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t), gap: b.t - a.t };
			}
			return null;
		},

		// { d7, pct, t, est, since } or null with a single value; d7 = the change over the days asked for (default: those of
		// the column, else 7). since = time of the first value when it is younger than that (new friends, 21.12.2026)
		Change: (p, days) => {
			let P = FriendsCompass.Points, list = P.Known(p), last = list[list.length - 1];
			if (!last) return null;
			let from = P.At(list, last.t - (days || P.Days() || 7) * P.Day), since = from ? 0 : list[0].t;
			if (since === last.t) return null;
			from ||= { v: list[0].v, gap: 0 };
			return { d7: Math.round(last.v - from.v), pct: from.v ? (last.v - from.v) / from.v * 100 : null, t: last.t, est: from.gap > P.EstGap, since: since };
		},

		/**
		 * Points of the last days as a curve: { points, d, pct, est, real } or null with fewer than two values. Before the first
		 * value the game sent only the ForgeDB start values are known (straight between them): est, from real on measured.
		 */
		Series: (p, days) => {
			let P = FriendsCompass.Points, list = P.Known(p), now = Date.now(), from = now - days * P.Day, start = P.At(list, from),
				points = (start ? [{ x: from, y: Math.round(start.v) }] : []).concat(list.filter(x => x.t > from).map(x => ({ x: x.t, y: x.v })));
			if (points.length < 2) return null;
			if (points.at(-1).x < now) points.push({ x: now, y: points.at(-1).y });
			let seen = P.Seen(p), own = (P.Rows[p.id] || []).map(x => x.t).concat(seen ? [seen.t] : []),
				real = own.length ? Math.min(...own) : now, d = points.at(-1).y - points[0].y;
			return { points: points, d: d, since: start ? 0 : points[0].x, pct: points[0].y ? d / points[0].y * 100 : null, est: real > points[0].x, real: real };
		},

		// friends grow the less in percent the more points they have (117 friends, 21.12.2026: median of 30 days 23 % below
		// 100M, 10 % up to 1B, 7 % above; no more drop from there on), so a friend is only compared with his group
		Groups: [1e8, 1e9],
		GroupMin: 5,
		GroupOf: (score) => FriendsCompass.Points.Groups.filter(x => score >= x).length,

		/**
		 * Growth in percent beside the friends of the same size (wish of the user, 21.12.2026: "is 6.1 % good?"):
		 * { days: { med, rank, n, all, allN } }, rank 1 = strongest. Median, because single friends with +100 % pull the
		 * average up. Friends without points at the start of the window do not count.
		 */
		Compare: (p, windows) => {
			let P = FriendsCompass.Points, list = P.KnownAll(p.id), res = {};
			for (let days of windows) {
				let all = P.Growth(list, days), me = all.find(x => x.id === String(p.id)), group = me ? all.filter(x => x.group === me.group) : [];
				if (group.length < P.GroupMin) continue;
				let v = group.map(x => x.pct).sort((a, b) => a - b), m = v.length >> 1, rank = l => 1 + l.filter(x => x.pct > me.pct).length;
				res[days] = { med: v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2, group: me.group, rank: rank(group), n: group.length, all: rank(all), allN: all.length };
			}
			return res;
		},

		// known points of all friends (also = one more who is none any more)
		KnownAll: (also) => Object.entries(FriendsCompass.PeekPlayers()).filter(([id, x]) => String(id) === String(also) || (!x.removed && !x.pending))
			.map(([id, x]) => { let known = FriendsCompass.Points.Known(Object.assign({}, x, { id: Number(id) || id })); return { id: String(id), known: known, last: known.at(-1)?.v }; }).filter(x => x.last),

		Growth: (list, days) => {
			let P = FriendsCompass.Points, from = Date.now() - days * P.Day;
			return list.map(x => { let a = P.At(x.known, from)?.v; return a ? { id: x.id, group: P.GroupOf(x.last), pct: (x.last - a) / a * 100 } : null; }).filter(Boolean);
		},

		Cell: (p, cls) => {
			let c = FriendsCompass.Points.Change(p);
			if (!c) return `<td class="${cls} fc-pts" title="${FriendsCompass.Points.T('None')}"><small>–</small></td>`;
			let sign = c.d7 > 0 ? '+' : c.d7 < 0 ? '−' : '',
				pct = FriendsCompass.Points.Pct(),
				pctTip = c.pct === null ? '' : ' (' + FriendsCompass.Points.PctText(c.pct) + ' %)';
			let tip = FH.helper.str.Replacer(FriendsCompass.Points.T(c.since ? 'TipSince' : 'Tip'), { since: moment(c.since || c.t).format('DD.MM. HH:mm'), n: sign + FH.HTML.Format(Math.abs(c.d7)) + pctTip, date: moment(c.t).format('DD.MM. HH:mm') }) + (c.est ? '\n' + FriendsCompass.Points.T('Est') : '');
			let text = pct ? (c.pct === null ? '–' : FriendsCompass.Points.PctText(c.pct)) : c.d7 ? FriendsCompass.UnitHtml(sign + FriendsCompass.ShortNumber(Math.abs(c.d7))) : '0';
			return `<td class="${cls} fc-pts${c.d7 < 0 ? ' fc-pts-down' : ''}${c.est ? ' fc-pts-est' : ''}${c.since ? ' fc-pts-since' : ''}" title="${FH.HTML.escapeHtml(tip)}"><small>${text}</small></td>`;
		}
	},


	/**
	 * How long somebody is a friend (wish of the user, 30.12.2026): groups of at least 0, 7 and 30 days, as a
	 * coloured number left of the points. Counted from the acceptance, not from the request (firstSeen); friends from before
	 * the recording from its start on, as their investments are not known before either. Sorting by a value that adds up over
	 * time (Cols) stays inside the groups. Filter only in memory.
	 */
	Age: {
		Groups: [0, 7, 30],
		Cols: ['invest', 'stake', 'return', 'profit', 'run', 'bpb', 'bpg', 'bppb', 'bppg'],
		// chosen groups, empty = all
		On: [],
		// { id: time } of the acceptances already moved from the log to the database
		Old: null,

		Active: () => FriendsCompass.Age.On.length > 0 && !['removed', 'pending'].includes(FriendsCompass.Filter),
		Grouped: (col) => FriendsCompass.Age.Cols.includes(col) && !['removed', 'pending'].includes(FriendsCompass.Filter),

		// latest time somebody became a friend, per player
		Latest: (rows, res = {}) => {
			for (let l of rows) if (l.id && ['accepted', 'new', 'back'].includes(l.type)) res[l.id] = Math.max(res[l.id] || 0, l.date);
			return res;
		},

		/**
		 * { id: { t: friend since, g: group } } of all friends, without open requests and removed ones
		 */
		Map: async (data) => {
			let A = FriendsCompass.Age, res = {}, now = Date.now();
			if (!A.Old && typeof Tracking !== 'undefined' && Tracking.db) {
				try { A.Old = A.Latest(await Tracking.db.friends.where('type').anyOf('accepted', 'new', 'back').toArray()); }
				catch (e) { console.warn('[FriendsCompass]', e); }
			}
			let since = A.Latest(data.log, Object.assign({}, A.Old)), acc = FriendsCompass.Origin.Load().acc;
			for (let id in data.players) {
				let p = data.players[id];
				if (p.pending || p.removed) continue;
				let t = Math.max(since[id] || 0, acc[id] || 0, p.firstSeen || 0);
				if (t) res[id] = { t: t, g: A.Groups.findLast(n => now - t >= n * 864e5) ?? 0 };
			}
			return res;
		},

		Chip: (a) => {
			if (!a) return '';
			let tip = FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Age.Tip'), { days: Math.floor((Date.now() - a.t) / 864e5), date: moment(a.t).format('DD.MM.YYYY') });
			return `<span class="fc-age fc-age-${a.g}" data-age="${a.g}" title="${FH.HTML.escapeHtml(tip)}">${a.g}</span>`;
		},

		Toggle: (g) => {
			let A = FriendsCompass.Age;
			A.On = A.On.includes(g) ? A.On.filter(x => x !== g) : A.On.concat(g);
			FriendsCompass.Adv.Mark();
			FriendsCompass.BuildBody();
		}
	},


	/**
	 * More filters (funnel next to ◆; wish of the user, 21.12.2026): the lowest x % of the friends by points, growth, BP,
	 * profit or Arc, several at once (all must fit), on top of category and search. The rank of a value is taken once, when
	 * it is first needed, and stays until the game is loaded again: else others would move up into the lowest 25 % with
	 * every removed friend. Only in memory.
	 */
	Adv: {
		Keys: ['score', 'g7', 'g30', 'bp', 'spec', 'profit', 'arc'],
		Steps: [10, 25, 50],
		// { key: limit in % }
		On: {},
		// { key: { id: { p: share of the friends with less in %, v: value } } }
		Rank: {},
		Info: null,
		// choice of special GBs the rank of ◆ BP belongs to
		Special: undefined,
		Icon: '<svg class="fc-funnel" viewBox="0 0 10 10" width="9" height="9"><path d="M0 1h10L6.2 5.4V9L3.8 7.6V5.4z" fill="currentColor"/></svg>',

		// open requests and removed ones have no values
		Active: () => Object.keys(FriendsCompass.Adv.On).length > 0 && !['removed', 'pending'].includes(FriendsCompass.Filter),

		T: (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Adv.' + key), o),

		/**
		 * { id: { v, group } } of all friends with a known value, null while its data is not loaded yet (then nothing is kept)
		 */
		Values: async (key, friends, arcs, profits) => {
			let res = {}, P = FriendsCompass.Points,
				all = get => { for (let p of friends) { let v = get(p); if (typeof v === 'number') res[p.id] = { v: v, group: 0 }; } return res; };
			if (key === 'score') return all(p => p.score || undefined);
			if (key === 'arc') return arcs ? all(p => arcs[p.id]?.level) : null;
			if (key === 'profit') return profits ? all(p => profits[p.id]?.profit || 0) : null;
			if (key === 'bp' || key === 'spec') {
				let bp = typeof ProfitTracker !== 'undefined' ? ProfitTracker.BP : null;
				return bp ? all(p => { let b = bp[p.id]; return !b ? 0 : key === 'bp' ? b.b + b.g : b.pb + b.pg; }) : null;
			}
			if (typeof Tracking === 'undefined' || !Tracking.db) return null;
			await P.Load();
			// growth only beside friends of the same size, like the rank below a row
			for (let x of P.Growth(P.KnownAll(), Number(key.slice(1)))) res[x.id] = { v: x.pct, group: x.group };
			return res;
		},

		Freeze: async (key, friends, arcs, profits) => {
			let A = FriendsCompass.Adv, values = await A.Values(key, friends, arcs, profits), rank = {};
			if (!values || A.Rank[key]) return;
			for (let id in values) {
				let x = values[id], group = Object.values(values).filter(y => y.group === x.group);
				if (group.length >= FriendsCompass.Points.GroupMin) rank[id] = { p: group.filter(y => y.v < x.v).length / group.length * 100, v: x.v };
			}
			if (Object.keys(rank).length) A.Rank[key] = rank;
		},

		/**
		 * { id: mean share } of the friends that fit all filters, null = none on (or its data still missing)
		 */
		Apply: async (friends, arcs, profits) => {
			let A = FriendsCompass.Adv;
			A.Info = null;
			if (!A.Active()) return A.ShowInfo(), null;
			// another choice of special GBs (◆): its BP are other ones now
			let special = typeof ProfitTracker !== 'undefined' ? ProfitTracker.DoneRaw?.split('|').at(-1) : '';
			if (special !== A.Special) { delete A.Rank.spec; A.Special = special; }
			for (let key of Object.keys(A.On)) if (!A.Rank[key]) await A.Freeze(key, friends, arcs, profits);
			let keys = Object.keys(A.On).filter(key => A.Rank[key]), res = {}, none = 0;
			if (keys.length) {
				for (let p of friends) {
					let r = keys.map(key => A.Rank[key][p.id]);
					if (r.some(x => !x)) none++;
					else if (r.every((x, i) => x.p < A.On[keys[i]])) res[p.id] = r.reduce((n, x) => n + x.p, 0) / r.length;
				}
				A.Info = { n: Object.keys(res).length, all: friends.length, none: none };
			}
			A.ShowInfo();
			return keys.length ? res : null;
		},

		ValueText: (key, v) => key === 'g7' || key === 'g30' ? FriendsCompass.Points.PctText(v) + ' %' : key === 'arc' ? String(v || '–')
			: v ? FriendsCompass.ShortNumber(v) : '0',

		Share: (v) => Math.max(1, Math.round(v)),

		Cell: (p, adv) => {
			let A = FriendsCompass.Adv,
				tip = Object.keys(A.On).filter(key => A.Rank[key]?.[p.id]).map(key => `${A.T(key)}: ${A.Share(A.Rank[key][p.id].p)} % (${A.ValueText(key, A.Rank[key][p.id].v)})`).join('\n');
			return `<td class="text-right fc-adv" title="${FH.HTML.escapeHtml(tip)}">${A.Share(adv[p.id])}</td>`;
		},

		// hits in the open menu
		ShowInfo: () => {
			let A = FriendsCompass.Adv, i = A.Info;
			$('#fc-adv .fc-adv-info').text(i ? A.T('Hits', i) + (i.none ? ' · ' + A.T('None', i) : '') : '');
		},

		Set: (key, limit) => {
			let A = FriendsCompass.Adv;
			if (limit) A.On[key] = limit;
			else delete A.On[key];
			A.Mark();
			FriendsCompass.BuildBody();
		},

		// buttons and fields as chosen; the field in use is left alone
		Mark: () => {
			let A = FriendsCompass.Adv;
			$('#fc-adv .fc-age-row').toggleClass('on', FriendsCompass.Age.On.length > 0)
				.find('button').each((i, el) => { el.classList.toggle('on', FriendsCompass.Age.On.includes(Number(el.dataset.age))); });
			$('#fc-adv .fc-adv-row').each(function () {
				let limit = A.On[this.dataset.key], own = limit && !A.Steps.includes(limit), $input = $(this).find('input');
				$(this).toggleClass('on', !!limit);
				// braces: toggle returns false and that would end each() after the first button
				$(this).find('button').each((i, el) => { el.classList.toggle('on', Number(el.dataset.limit) === limit); });
				$input.toggleClass('on', !!own);
				if ($input[0] !== document.activeElement) $input.val(own ? limit : '');
			});
		},

		Toggle: () => {
			let A = FriendsCompass.Adv, esc = FH.HTML.escapeHtml;
			if ($('#fc-adv').length) return A.Close();
			let rect = $('#fc-adv-toggle')[0].getBoundingClientRect(),
				$menu = $(`<div id="fc-adv"><div class="fc-adv-head"><b>${esc(A.T('Head'))}</b><button data-reset>${esc(A.T('Reset'))}</button></div>`
					+ A.Keys.map(key => `<div class="fc-adv-row" data-key="${key}" title="${esc(A.T(key + 'Desc'))}"><span>${esc(A.T(key))}</span>`
						+ A.Steps.map(n => `<button data-limit="${n}">${n}</button>`).join('') + `<input type="number" min="1" max="99" placeholder="%"></div>`).join('')
					+ `<div class="fc-age-row" title="${esc(FH.t('Boxes.FriendsCompass.Age.FilterDesc'))}"><span>${esc(FH.t('Boxes.FriendsCompass.Age.Filter'))}</span>`
					+ FriendsCompass.Age.Groups.map(g => `<button data-age="${g}">${g}</button>`).join('') + '</div>'
					+ `<div class="fc-adv-info"></div><div class="fc-adv-note">${esc(A.T('Note'))}</div></div>`).appendTo('body');
			$menu.css({ left: Math.max(4, Math.min(rect.left, window.innerWidth - $menu.outerWidth() - 4)), top: Math.max(4, Math.min(rect.bottom + 2, window.innerHeight - $menu.outerHeight() - 4)) });
			$menu.on('click', '[data-reset]', () => {
				A.On = {};
				FriendsCompass.Age.On = [];
				$menu.find('input').val('').trigger('blur');
				A.Mark();
				FriendsCompass.BuildBody();
			}).on('click', '[data-age]', function () {
				FriendsCompass.Age.Toggle(Number(this.dataset.age));
			}).on('click', '[data-limit]', function () {
				// the same one again = off
				let key = $(this).closest('.fc-adv-row')[0].dataset.key, limit = Number(this.dataset.limit);
				A.Set(key, A.On[key] === limit ? 0 : limit);
			}).on('input', 'input', function () {
				A.Set($(this).closest('.fc-adv-row')[0].dataset.key, Math.min(99, Math.max(0, Math.round(Number(this.value) || 0))));
			}).on('keydown', e => {
				e.stopPropagation();
				if (e.key === 'Escape') A.Close();
			});
			// the button itself toggles; a box closed or folded by a hotkey takes the menu along
			$(document).on('mousedown.fcadv', e => { if (!$(e.target).closest('#fc-adv, #fc-adv-toggle').length) A.Close(); })
				.on('keydown.fcadv', e => { if (e.key === 'Escape') A.Close(); else setTimeout(() => { if (!$('#FriendsCompass').not('.closed').length) A.Close(); }, 50); });
			A.Mark();
			A.ShowInfo();
		},

		Close: () => {
			$(document).off('.fcadv');
			$('#fc-adv').remove();
		}
	},


	SortKey: (col, invest, profits, arcs) => {
		let catOrder = { friend: 1, group: 2, snipe: 3, unknown: 4 };
		let date = FriendsCompass.Filter === 'removed' ? 'removed' : 'firstSeen',
			guilds = FriendsCompass.Guilds.Peek(),
			role = p => { let m = guilds.players[p.id]; return m && m.clanId === p.clanId ? m : null; };
		return {
			rank: p => p.rank || null,
			name: p => FriendsCompass.Normalize(p.name) || null,
			guild: p => FriendsCompass.Normalize(p.clanName) || null,
			grank: p => (p.clanId && guilds.clans[p.clanId]?.rank) || null,
			role: p => FriendsCompass.Guilds.ShowCrown(role(p)?.perm || 0, guilds.clans[p.clanId]) ? 1 : null,
			// unknown ones at the end, like a point change over less than the days of the column (date)
			arc: p => arcs?.[p.id]?.level ?? null,
			score: p => p.score || 0,
			cat: p => catOrder[p.cat] || 9,
			nosnipe: p => NoSnipe.Has(p.id) ? 1 : null,
			invest: p => (profits ? ProfitTracker.Count(profits[p.id], p.id) : invest[p.id]) || 0,
			stake: p => ProfitTracker.Stake(profits[p.id]) || null,
			return: p => ProfitTracker.Return(profits[p.id]),
			// booked and safe running profit together
			profit: p => { let s = profits[p.id]; return s && s.n ? s.profit : null; },
			run: p => { let s = profits[p.id]; return s && s.safeFp ? s.openProfit : null; },
			bpb: p => ProfitTracker.BP?.[p.id]?.b || null,
			bpg: p => ProfitTracker.BP?.[p.id]?.g || null,
			bppb: p => ProfitTracker.BP?.[p.id]?.pb || null,
			bppg: p => ProfitTracker.BP?.[p.id]?.pg || null,
			date: p => FriendsCompass.Filter !== 'removed' && FriendsCompass.Points.Mode() === 'pts' ? (c => c && !c.since ? (FriendsCompass.Points.Pct() ? c.pct : c.d7) : null)(FriendsCompass.Points.Change(p)) ?? null : p[date] || null
		}[col];
	},


	/**
	 * Short score with 3 digits: 950, 12,3K, 1,23M, 100M, 4,56B (full number in the tooltip).
	 */
	ShortNumber: (n) => {
		n = Number(n) || 0;
		if (n === 0) return '-';
		let units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
		for (let [size, unit] of units) {
			if (Math.abs(n) >= size) {
				let v = Number((n / size).toPrecision(3));
				// rounding up can reach the next unit (999.6K -> 1000K)
				if (v >= 1000 && unit !== 'B') return FriendsCompass.ShortNumber(Math.sign(n) * size * 1000);
				return v.toLocaleString(FH.t('Local'), { maximumFractionDigits: 2 }) + unit;
			}
		}
		return n.toLocaleString(FH.t('Local'));
	},


	/**
	 * Short points with the unit marked: thousands are grey, millions and billions brighter, number and letter in one color
	 * (wish of the user, 21.12.2026: K and M looked the same at a glance). text = result of ShortNumber, also with a sign.
	 */
	UnitHtml: (text) => {
		let unit = String(text).slice(-1);
		return 'KMB'.includes(unit) ? `<span class="fc-unit-${unit.toLowerCase()}">${text}</span>` : text;
	},


	/**
	 * Lower case without accents, so "eli" finds "Éliane".
	 */
	Normalize: (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),


	/**
	 * Live search: hides table rows whose name does not contain the typed part and dims their compass dots.
	 * Works on the rendered rows only, so typing never rebuilds the box.
	 */
	ApplySearch: () => {
		let q = FriendsCompass.Normalize(FriendsCompass.Search).trim(),
			hits = 0;

		$('#FriendsCompassBody .fc-table tbody tr[data-name]').each(function () {
			let match = q === '' || this.getAttribute('data-name').includes(q);
			this.style.display = match ? '' : 'none';
			if (match) hits++;
			$('#fc-compass .fc-dot[data-id="' + this.id.replace('fc-row-', '') + '"]').toggleClass('fc-dim', !match);
		});

		$('#fc-search').toggleClass('fc-nohit', q !== '' && hits === 0);
	},


	BuildLog: (data) => {
		let esc = FH.HTML.escapeHtml,
			h = [`<div id="fc-log" class="dark-bg">`];

		let entries = data.log.slice(-100).reverse();
		for (let e of entries) {
			let text;
			if (e.type === 'start') text = FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.LogStart'), { count: e.count });
			else if (e.type === 'cat') text = `${esc(e.name || '')} → ${FH.t('Boxes.FriendsCompass.Cat.' + (FriendsCompass.Categories[e.cat === 'normal' ? 'friend' : e.cat] || 'Open'))}`;
			else text = `${esc(e.name || '')}: ${FH.t('Boxes.FriendsCompass.LogType.' + e.type)}`;

			h.push(`<div class="fc-log-entry fc-log-${e.type}"><span>${moment(e.date).format('DD.MM. HH:mm')}</span> ${text}</div>`);
		}

		if (entries.length === 0) h.push(`<div>–</div>`);
		h.push(`</div>`);
		return h.join('');
	},


	Bind: () => {
		$('#fc-filter').on('change', function () {
			FriendsCompass.Filter = $(this).val();
			FriendsCompass.BuildBody();
		});

		$('#FriendsCompassBody .fc-stat').on('click', function () {
			let cat = $(this).attr('data-cat');
			FriendsCompass.ToggleCat(cat);
			FriendsCompass.BuildBody();
		});

		$('#fc-search').on('input', function () {
			FriendsCompass.Search = $(this).val();
			FriendsCompass.ApplySearch();
		}).on('keydown', function (e) {
			if (e.key === 'Escape' && $(this).val() !== '') {
				e.stopPropagation();
				$(this).val('');
				FriendsCompass.Search = '';
				FriendsCompass.ApplySearch();
			}
		});

		// ◆ next to the search: the same choice of special GBs as in the investments (21.12.2026)
		$('#FriendsCompassBody .fc-bp-special').on('click', function (e) {
			e.stopPropagation();
			if (typeof Investment === 'undefined') return;
			FH.HTML.AddCssFile('investment');
			Investment.ToggleSpecialList($(this));
		});

		// ⇄ in the head of the date column: 3 T % → 7 T % → 3 T → 7 T → since, the sorting stays on the column
		$('#FriendsCompassBody .fc-colswap').on('click', function (e) {
			e.stopPropagation();
			FriendsCompass.Points.Next();
			FriendsCompass.BuildBody();
		});

		// header click: sort by this column, numbers start with the highest, text with A; again = reverse, third time = game order
		$('#FriendsCompassBody .fc-sortable').on('click', function () {
			let col = $(this).attr('data-sort');
			if (FriendsCompass.SortCol !== col) {
				FriendsCompass.SortCol = col;
				FriendsCompass.SortDir = ['score', 'invest', 'date', 'age', 'stake', 'return', 'profit', 'run'].includes(col) ? -1 : 1;
			}
			else if (FriendsCompass.SortDir === (['score', 'invest', 'date', 'age', 'stake', 'return', 'profit', 'run'].includes(col) ? -1 : 1)) {
				FriendsCompass.SortDir *= -1;
			}
			else {
				FriendsCompass.SortCol = null;
				FriendsCompass.SortDir = 1;
			}
			FriendsCompass.BuildBody();
		});

		$('#fc-compass-toggle').on('click', function () {
			FH.Storage.setItem('FriendsCompassDots', FriendsCompass.ShowDots() ? '0' : '1');
			FriendsCompass.BuildBody();
		});

		$('#fc-adv-toggle').on('click', () => FriendsCompass.Adv.Toggle());

		$('#fc-log-toggle').on('click', function () {
			FriendsCompass.ShowLog = !FriendsCompass.ShowLog;
			FriendsCompass.BuildBody();
		});

		$('#FriendsCompassBody .fc-suggest').on('click', function () {
			FriendsCompass.SetCategory($(this).attr('data-id'), 'snipe');
			FriendsCompass.BuildBody();
		});

		$('#FriendsCompassBody .fc-chip:not(.fc-suggest):not(.fc-chip-head)').on('click', function (e) {
			e.stopPropagation();
			FriendsCompass.OpenPicker($(this));
		});

		// friends of the same duration only, again = all
		$('#FriendsCompassBody .fc-age').on('click', function (e) {
			e.stopPropagation();
			FriendsCompass.Age.Toggle(Number(this.dataset.age));
		});

		// hover a row: its dot and page light up, to find the player in the social bar
		$('#FriendsCompassBody .fc-table tbody tr[data-name]').on('mouseenter', function () {
			let $dot = $('#fc-compass .fc-dot[data-id="' + this.id.replace('fc-row-', '') + '"]');
			$dot.addClass('fc-hover');
			$dot.closest('.fc-page').addClass('fc-hover');
		}).on('mouseleave', function () {
			$('#fc-compass .fc-hover').removeClass('fc-hover');
		});

		$('#fc-compass .fc-dot').on('click', function () {
			FriendsCompass.Flash($(this).attr('data-id'));
		});

		// a click on a friend opens his points of 3, 7 and 30 days below the row (wish of the user, 20.12.2026; was in 👥)
		$('#FriendsCompassBody .fc-table tbody tr[data-name]').on('click', function (e) {
			if ($(e.target).closest('a, input, button, .fc-chip, .fc-dir').length) return;
			let id = this.id.replace('fc-row-', '');
			FriendsCompass.Detail = FriendsCompass.Detail === id ? null : id;
			FriendsCompass.ShowDetail();
		});
		FriendsCompass.ShowDetail();
	},


	/**
	 * Points of one friend below his row: three curves (3, 7, 30 days) side by side, the change and its percent right of
	 * each, below the line the median of the friends of the same size and the rank there (Compare; orange line in the graph =
	 * where the median would have led). Only values the game sent plus the ForgeDB start values; the estimated part dashed with ≈. Stays open while the
	 * box is drawn again, one friend at a time.
	 */
	Detail: null,
	ShowDetail: async () => {
		$('#FriendsCompassBody tr.fc-detail').remove();
		$('#FriendsCompassBody tr.fc-open').removeClass('fc-open');
		let id = FriendsCompass.Detail, $row = id ? $('#fc-row-' + id) : $();
		if (!$row.length) return;
		let P = FriendsCompass.Points;
		if (P.Start === undefined) await P.Load();
		if (FriendsCompass.Detail !== id || !$('#fc-row-' + id).length) return;
		$('#FriendsCompassBody tr.fc-detail').remove();
		let p = Object.assign({}, FriendsCompass.Load().players[id] || {}, { id: Number(id) || id }),
			esc = FH.HTML.escapeHtml,
			compare = P.Compare(p, [3, 7, 30]),
			first = P.Known(p)[0]?.t,
			cells = [3, 7, 30].map(days => {
				let label = FH.helper.str.Replacer(FH.t('Boxes.Investment.OpenGBs.Graph'), { n: days }), full = first + days * P.Day,
					wait = key => FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Points.' + key), { days: days, date: moment(full).format('DD.MM. HH:mm') });
				// new friend (wish of the user, 21.12.2026): 3 days live from the first value on, 7 and 30 only once they are full
				if (days > 3 && full > Date.now()) return `<div class="fc-graph" title="${esc(wait('WaitDesc'))}"><div class="fc-graph-none">⧗ ${esc(wait('Wait'))}</div></div>`;
				let s = P.Series(p, days);
				if (!s) return `<div class="fc-graph"><div class="fc-graph-none">${label}: ${FH.t('Boxes.Investment.OpenGBs.NoPoints')}</div></div>`;
				let sign = s.d > 0 ? '+' : s.d < 0 ? '−' : '', color = s.d > 0 ? '#2fc84a' : s.d < 0 ? '#e04848' : '#a99f93',
					c = s.pct === null ? null : compare[days], num = (v, n = 1) => Math.abs(v).toFixed(n).replace('.', FH.t('Boxes.FriendsCompass.Points.Dec')),
					t = (key, o) => FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Points.' + key), o),
					tip = `${label}${s.since ? ` (${t('Since', { date: moment(s.since).format('DD.MM. HH:mm') })})` : ''}: ${s.est ? '≈ ' : ''}${sign}${FriendsCompass.ShortNumber(Math.abs(s.d))}\n` + (c ? t('CompareDesc', { group: t('Group' + c.group, {}), n: c.n, med: num(c.med), rank: c.rank, all: c.all, alln: c.allN }) + '\n' : '') + FH.t('Boxes.Investment.OpenGBs.GraphDesc') + (s.est ? '\n' + FH.helper.str.Replacer(FH.t('Boxes.Investment.OpenGBs.GraphEst'), { date: moment(s.real).format('DD.MM. HH:mm') }) : '');
				return `<div class="fc-graph" title="${esc(tip)}">`
					+ `<div class="idp" data-axes="1" data-smooth="1" data-linear="1"${s.est ? ` data-real="${s.real}" data-dash="1"` : ''}${c ? ` data-ref="${s.points[0].y * (1 + c.med / 100)}"` : ''} data-points='${JSON.stringify(s.points)}' data-color="${color}"></div>`
					// three equal numbers (wish of the user, 21.12.2026): own percent, median, rank; the points are in the tooltip.
					+ `<div class="fc-graph-val"><b style="color:${color}">${s.pct === null ? '–' : sign + num(s.pct, s.d && Math.abs(s.pct) < 0.05 ? 2 : 1) + ' %'}</b>`
					+ (c ? `<b class="fc-graph-med">${c.med > 0 ? '+' : c.med < 0 ? '−' : ''}${num(c.med)} %</b><b class="fc-graph-rank">${c.rank} / ${c.n}</b>` : s.since ? `<b class="fc-graph-wait" title="${esc(wait('WaitCompare'))}">⧗</b>` : '') + '</div></div>';
			}).join('');
		$row = $('#fc-row-' + id).addClass('fc-open');
		$row.after(`<tr class="fc-detail"><td colspan="${$row.children().length}"><div class="fc-graphs">${cells}</div></td></tr>`);
		if (typeof InvestDepth !== 'undefined') $('#FriendsCompassBody tr.fc-detail .idp').each((i, el) => InvestDepth.Plot(el));
	},


	/**
	 * Number of running investments per player (from the investments box data).
	 */
	GetInvestCounts: async () => {
		let counts = {};
		try {
			let all = await IndexDB.db.investhistory.toArray();
			for (let gb of all) counts[gb.playerId] = (counts[gb.playerId] || 0) + 1;
		} catch (e) {
			// investments not loaded yet
		}
		return counts;
	},


	/**
	 * Copies the friends without a category as plain text, e.g. to sort them with an AI.
	 */
	Export: async ($btn) => {
		let data = FriendsCompass.Load(),
			invest = await FriendsCompass.GetInvestCounts(),
			rank = {};
		for (let p of FriendsCompass.GetRanked(data)) rank[p.id] = p.rank;

		// exactly the rows shown right now (filter, working order and search applied)
		let list = $('#FriendsCompassBody .fc-table tbody tr[data-name]').toArray()
			.filter(tr => tr.style.display !== 'none')
			.map(tr => Number(tr.id.replace('fc-row-', '')))
			.map(id => Object.assign({ id: id }, data.players[id]));

		let lines = list.map(p => `${rank[p.id] ? '#' + rank[p.id] : (p.pending ? 'request' : '-')}\t${p.name}\t${p.score ?? ''}\t${p.clanName || ''}\t${p.cat || 'open'}\t${invest[p.id] || 0}\t${p.note || ''}`);
		lines.unshift('rank\tname\tscore\tguild\tcategory\trunning_investments\tnote');

		try {
			await navigator.clipboard.writeText(lines.join('\n'));
			$btn.text(FH.helper.str.Replacer(FH.t('Boxes.FriendsCompass.Copied'), { count: list.length }));
		} catch (e) {
			$btn.text('✗');
		}
		setTimeout(() => $btn.text(FH.t('Boxes.FriendsCompass.Export')), 1500);
	}
};
