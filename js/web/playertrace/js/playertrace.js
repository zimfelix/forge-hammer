/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: own observations of other players' activity, for players the game sends no activity
 * value for (everyone outside friends and guild). Two passive sources, nothing is requested:
 *  - points: every player list the game sends anyway (visits, GB lists, rankings …) -> score + date;
 *    a changed score means "active between the two sightings"
 *  - events: the own event list (motivations, GB contributions, visits …) -> exact time of an action
 * The result is an estimate, shown as a hollow ring next to the game's own values.
 */

let PlayerTrace = {

	StorageKey: 'PlayerTrace',
	MaxPlayers: 3000,
	Day: 24 * 3600 * 1000,
	Data: null,
	SaveTimer: null,


	Init: () => {
		// every player list of the game passes this function (source independent), so wrap it once
		let core = FH.Main.UpdatePlayerDictCore;
		FH.Main.UpdatePlayerDictCore = (Player) => {
			core(Player);
			if (Player && typeof Player.player_id === 'number' && typeof Player.score === 'number' && !Player.is_self) {
				PlayerTrace.SeeScore(Player.player_id, Player.score);
			}
		};

		FH.proxy.addHandler('OtherPlayerService', 'getEventsPaginated', (data) => {
			let events = data.responseData?.events;
			if (Array.isArray(events)) PlayerTrace.SeeEvents(events);
		});
	},


	/**
	 * Per player: sc score, scs first seen with this score, scl last seen, chg last seen score change,
	 * ev time of the latest event, evt its type.
	 */
	Load: () => {
		if (!PlayerTrace.Data) PlayerTrace.Data = JSON.parse(FH.Storage.getItem(PlayerTrace.StorageKey) || '{}') || {};
		return PlayerTrace.Data;
	},


	// many players arrive at once (lists), so write once a moment later
	Save: () => {
		clearTimeout(PlayerTrace.SaveTimer);
		PlayerTrace.SaveTimer = setTimeout(() => {
			let data = PlayerTrace.Load(),
				ids = Object.keys(data);
			if (ids.length > PlayerTrace.MaxPlayers) {
				ids.sort((a, b) => PlayerTrace.LastTouch(data[a]) - PlayerTrace.LastTouch(data[b]));
				for (let id of ids.slice(0, ids.length - PlayerTrace.MaxPlayers)) delete data[id];
			}
			FH.Storage.setItem(PlayerTrace.StorageKey, JSON.stringify(data));
		}, 2000);
	},


	LastTouch: (e) => Math.max(e.scl || 0, e.ev || 0),


	SeeScore: (id, score) => {
		let data = PlayerTrace.Load(),
			now = Date.now(),
			e = data[id] || (data[id] = {});

		if (e.sc === undefined) {
			e.sc = score;
			e.scs = now;
		}
		else if (e.sc !== score) {
			e.chg = now;
			e.sc = score;
			e.scs = now;
		}
		e.scl = now;
		PlayerTrace.Save();
	},


	SeeEvents: (events) => {
		if (typeof EventHandler === 'undefined' || !EventHandler.ParseDate) return;
		let data = PlayerTrace.Load();

		for (let ev of events) {
			let id = ev.other_player?.player_id;
			if (typeof id !== 'number' || !ev.date) continue;

			let date;
			try { date = EventHandler.ParseDate(ev.date); } catch (err) { date = null; }
			let time = date ? new Date(date).getTime() : NaN;
			if (!time || isNaN(time) || time > Date.now() + 60000) continue;

			let e = data[id] || (data[id] = {});
			if (!e.ev || time > e.ev) {
				e.ev = time;
				e.evt = ev.interaction_type || ev.type || '';
			}
		}
		PlayerTrace.Save();
	},


	/**
	 * Estimate for one player: { level 2|1|0, title } or null without enough observations.
	 * Latest sign of activity (event or score change) -> days since then;
	 * without any sign: score unchanged for at least 2 days -> less active / inactive.
	 */
	Estimate: (id) => {
		let e = PlayerTrace.Load()[id];
		if (!e) return null;

		let now = Date.now(),
			fmt = (t) => moment(t).format('DD.MM. HH:mm'),
			lines = [FH.t('Boxes.PlayerTrace.Estimate')],
			last = Math.max(e.chg || 0, e.ev || 0),
			level = null;

		if (last) {
			let days = (now - last) / PlayerTrace.Day;
			level = days < 2 ? 2 : days < 7 ? 1 : 0;
			let how = last === e.ev ? FH.t('Boxes.PlayerTrace.ByEvent') + (e.evt ? ` (${e.evt})` : '') : FH.t('Boxes.PlayerTrace.ByScore');
			lines.push(FH.helper.str.Replacer(FH.t('Boxes.PlayerTrace.LastActive'), { date: fmt(last), how: how }));
		}

		if (e.scs && e.scl) {
			let span = (e.scl - e.scs) / PlayerTrace.Day;
			if (span >= 1) {
				lines.push(FH.helper.str.Replacer(FH.t('Boxes.PlayerTrace.Unchanged'), { since: fmt(e.scs), seen: fmt(e.scl), days: Math.floor(span) }));
				if (level === null && span >= 2) level = span >= 7 ? 0 : 1;
			}
		}

		if (level === null) return null;
		return { level: level, title: lines.join('\n') };
	}
};


PlayerTrace.Init();
