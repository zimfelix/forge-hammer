/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: unfolds the investments and the GB calculator while the player looks at great buildings and folds them
 * afterwards. Can be switched off per box in its settings. Works on the boxes from outside and only reacts to what the
 * player does, nothing is clicked or requested in the game.
 *
 * Opening is certain (the game asks the server). The town hall is its list of great buildings or its event list. Closing a window is not reported anywhere: a click beside it or Escape
 * closes the top one, so the open windows are kept as a stack (town hall list > list of a player > great building).
 * The lists are asked for again with every great building opened from them, which corrects the stack. Requests of
 * another part of the game mean that all of them are closed.
 */

let AutoFold = {

	StorageKey: 'AutoFold',
	Seen: [],
	Boxes: {
		Investment: { active: false, create: () => Investment.BuildBox(true) },
		OwnPartBox: { active: false, create: () => {
			Parts.View = FH.Main.CurrentGB.Entity?.player_id === FH.Player.ID ? '' : 'calculator';
			Parts.Show();
		} }
	},
	// half size of the area in the middle that belongs to the window on top, measured with real clicks (18.12.2026):
	// the list in the town hall closes with a click 254 px above the middle, its lowest button is 224 px below it
	Window: { town: { x: 430, y: 240 }, player: { x: 430, y: 350 }, gb: { x: 430, y: 350 } },
	// open windows, the last one is on top: 'town', 'player', 'gb'
	Stack: [],
	LastGB: 0,
	// owner of the great building opened last: only his list can be a refresh behind it
	GBPlayer: null,
	TownOpen: false,
	// the lists follow a great building within this time (ms)
	Refresh: 800,
	// a window was closed since: lists that arrive up to this time after the great building are a late refresh, not opened
	Closed: false,
	LateRefresh: 1500,
	// requests that are only possible when no window with great buildings is open, true = all of the service
	Elsewhere: {
		CityMapService: ['getCityMap', 'getEntities', 'moveEntity', 'moveEntities', 'placeBuilding', 'removeBuilding'],
		CityProductionService: ['pickupProduction', 'startProduction', 'pickupAll'],
		OtherPlayerService: ['visitPlayer'],
		ConversationService: true,
		TradeService: true,
		FriendsTavernService: ['getOtherTavernState', 'getOwnTavern'],
		QuestService: ['abortQuest', 'advanceQuest'],
		GuildBattlegroundService: ['getBattleground'],
		GuildExpeditionService: ['getOverview'],
		CampaignService: ['start'],
		ResearchService: ['getProgress']
	},


	// on unless switched off
	IsOn: (id) => JSON.parse(FH.Storage.getItem(AutoFold.StorageKey) || '{}')?.[id] !== false,


	Set: (id, on) => {
		let all = JSON.parse(FH.Storage.getItem(AutoFold.StorageKey) || '{}') || {};
		all[id] = on;
		FH.Storage.setItem(AutoFold.StorageKey, JSON.stringify(all));
		AutoFold.Boxes[id].active = false;
	},


	Toggle: (id, open) => {
		let $box = $('#' + id);
		if ($box.length && $box.hasClass('open') !== open) $box.find('.window-minimize').first().trigger('click');
	},


	/**
	 * Great buildings are on the screen. A box the player folds by hand meanwhile stays folded until the next visit.
	 */
	Enter: (id) => {
		let box = AutoFold.Boxes[id];
		if (!AutoFold.IsOn(id)) return;
		// hidden by "close all" (hotkeys) counts as closed, it comes back like a closed one
		let $hidden = $('#' + id + '.hk-hidden');
		if ($hidden.length && typeof Hotkeys !== 'undefined') {
			Hotkeys.Unhide($hidden);
			box.active = false;
		}
		if (!$('#' + id).length) box.create();
		else if (!box.active) AutoFold.Toggle(id, true);
		box.active = true;
	},


	Fold: (id) => {
		if (!AutoFold.Boxes[id].active) return;
		AutoFold.Boxes[id].active = false;
		if (AutoFold.IsOn(id)) AutoFold.Toggle(id, false);
	},


	/**
	 * The investments belong to the list in the town hall. The calculator stays until the last window is closed, it
	 * would fold between two great buildings of a list otherwise.
	 */
	Update: () => {
		let town = AutoFold.Stack.includes('town');
		if (AutoFold.TownOpen && !town) Investment.LeaveList();
		if (!AutoFold.TownOpen && town) Investment.StartVisit?.();
		AutoFold.TownOpen = town;
		// the sign of the open GBs follows the list of a player (opengbs, 20.12.2026)
		if (typeof OpenGBs !== 'undefined') OpenGBs.Sign();
		// the list of a friend or guild member keeps the box open outside the town hall as well (wish of the user, 20.12.2026)
		if (!town && !AutoFold.Stack.includes('player')) AutoFold.Fold('Investment');
		if (!AutoFold.Stack.length) AutoFold.Fold('OwnPartBox');
	},


	/**
	 * Friend, guild member or neighbour (neighbours since 20.12.2026, wish of the user): as the game says it, else the
	 * friends compass (not removed, not pending).
	 */
	IsMate: (pid, player) => {
		let d = FH.Players.Dict?.[pid], p = typeof FriendsCompass !== 'undefined' ? FriendsCompass.PeekPlayers()[pid] : null;
		return !!(player?.is_friend || player?.is_guild_member || player?.is_neighbor || d?.IsFriend || d?.IsGuildMember || d?.IsNeighbor || (p && !p.removed && !p.pending));
	},


	OpenGB: (post) => {
		let opened = AutoFold.LastGB = Date.now();
		AutoFold.GBPlayer = post?.requestData?.[1] ?? null;
		AutoFold.Closed = false;
		AutoFold.Stack = AutoFold.Stack.filter(w => w !== 'gb').concat('gb');
		AutoFold.Seen = [];
		// lists that were not asked for again are closed
		setTimeout(() => {
			if (AutoFold.LastGB !== opened || AutoFold.Closed) return;
			AutoFold.Stack = AutoFold.Stack.filter(w => w === 'gb' || AutoFold.Seen.includes(w));
			AutoFold.Update();
		}, AutoFold.Refresh);
	},


	OpenList: (list, pid) => {
		let stack = AutoFold.Stack,
			// the list of another player is never a refresh: it was opened right after closing a great building (22.12.2026,
			// the numbers of the open GBs stayed away when going through the friends quickly)
			other = pid != null && AutoFold.GBPlayer != null && String(pid) !== String(AutoFold.GBPlayer),
			since = other ? Infinity : Date.now() - AutoFold.LastGB;
		// the check that is still to come after the great building must keep it
		if (other) AutoFold.Seen.push(list);
		if (AutoFold.Closed && since < AutoFold.LateRefresh) return;
		// a box that is open anyway (by hand, from before) folds with the list as well: nothing must stay open outside the
		// town hall after leaving it (wish of the user, 20.12.2026; probe: it stayed open as it was not opened by autofold)
		if ($('#Investment').hasClass('open')) AutoFold.Boxes.Investment.active = true;
		// refreshed behind the great building
		if (since < AutoFold.Refresh) {
			AutoFold.Seen.push(list);
			if (!stack.includes(list)) stack.splice(list === 'town' ? 0 : stack.filter(w => w === 'town').length, 0, list);
		}
		else AutoFold.Stack = stack.filter(w => w === 'town' && list !== 'town').concat(list);
		AutoFold.Update();
	},


	CloseTop: () => {
		AutoFold.Stack.pop();
		// a refresh that is still to come must not bring it back
		AutoFold.Closed = true;
		AutoFold.Update();
	},


	Leave: () => {
		AutoFold.Stack = [];
		AutoFold.Closed = true;
		AutoFold.Update();
	},


	/**
	 * Adds the switch to the settings of the box, it works at once.
	 */
	Attach: (id) => {
		let box = document.getElementById(id + 'SettingsBox');
		if (!box || !AutoFold.Boxes[id]) return;
		let add = () => {
			if (!box.childElementCount || box.querySelector('.autofold')) return;
			$(`<p class="autofold"><label title="${FH.HTML.Tooltip(FH.t('Boxes.AutoFold.Desc'))}"><input type="checkbox" class="game-cursor"${AutoFold.IsOn(id) ? ' checked' : ''}> ${FH.t('Boxes.AutoFold.Title')}</label></p>`)
				.prependTo(box).find('input').on('change', function () { AutoFold.Set(id, this.checked); });
		};
		new MutationObserver(add).observe(box, { childList: true });
		add();
	},


	Init: () => {
		let settings = FH.HTML.SettingsBox;
		FH.HTML.SettingsBox = (id) => {
			settings(id);
			AutoFold.Attach(id);
		};

		// list of the own investments in the town hall
		FH.proxy.addHandler('GreatBuildingsService', 'getContributions', () => { if (AutoFold.Stack.includes('town')) AutoFold.Enter('Investment'); });
		// event list in the town hall (wish of the user, 19.12.2026: finished GBs are looked at there): no new list comes,
		// so a box that was folded is brought up to date, a new visit then starts with "New" as well
		FH.proxy.addHandler('OtherPlayerService', 'getEventsPaginated', () => setTimeout(() => {
			if (!AutoFold.Stack.includes('town')) return;
			let refresh = $('#Investment').length && !AutoFold.Boxes.Investment.active;
			AutoFold.Enter('Investment');
			if (refresh && AutoFold.Boxes.Investment.active) Investment.BuildBox(true);
		}, 150));
		// GB list of a friend or guild member, also outside the town hall (map, friends bar; wish of the user, 20.12.2026):
		// the box unfolds with the sign of its open GBs (opengbs), closing the list folds it again (Update). Next tick: after opengbs kept the list
		FH.proxy.addHandler('GreatBuildingsService', 'getOtherPlayerOverview', (data) => setTimeout(() => {
			let player = Array.isArray(data.responseData) ? data.responseData[0]?.player : null;
			if (!player || player.player_id === FH.Player.ID || !AutoFold.Stack.includes('player') || !AutoFold.IsMate(player.player_id, player)) return;
			AutoFold.Enter('Investment');
			// the calculator as well, for the sign of the open GBs at its bottom (wish of the user, 20.12.2026); it folds again
			// with the last window. Without any GB seen yet it has nothing to show and stays shut
			if (FH.Main.CurrentGB) AutoFold.Enter('OwnPartBox');
			if (typeof OpenGBs !== 'undefined') OpenGBs.Sign();
		}, 0));
		// one great building, own or not: the calculator opens as soon as its data is there (after the handler of upstream,
		// next tick), even if the window was closed meanwhile. Wish of the user (20.12.2026): opening a GB only for a moment
		// and clicking away must still load it, as before; it was waiting 150 ms and needed the window to be still open
		FH.proxy.addHandler('GreatBuildingsService', 'getConstruction', () => setTimeout(() => {
			AutoFold.Enter('OwnPartBox');
			// sign of the open GBs of the player at the bottom of the calculator (opengbs, 20.12.2026)
			if (typeof OpenGBs !== 'undefined') OpenGBs.Sign();
		}, 0));

		let on = (service, method, callback) => FH.proxy.addRequestHandler(service, method, callback);
		on('GreatBuildingsService', 'getConstruction', AutoFold.OpenGB);
		// FP paid or another level shown: the lists behind are refreshed as well
		for (let method of ['contributeForgePoints', 'getConstructionRanking']) {
			on('GreatBuildingsService', method, () => {
				if (!AutoFold.Stack.includes('gb')) return;
				AutoFold.LastGB = Date.now();
				AutoFold.Closed = false;
			});
		}
		on('GreatBuildingsService', 'getContributions', () => AutoFold.OpenList('town'));
		// events are another tab of the same window
		on('OtherPlayerService', 'getEventsPaginated', () => AutoFold.OpenList('town'));
		on('GreatBuildingsService', 'getOtherPlayerOverview', (post) => AutoFold.OpenList('player', post?.requestData?.[0]));
		for (let service in AutoFold.Elsewhere) {
			let methods = AutoFold.Elsewhere[service];
			for (let method of methods === true ? ['all'] : methods) on(service, method, AutoFold.Leave);
		}
		window.addEventListener('keydown', (e) => {
			if (e.key === 'Escape' && e.isTrusted && !$(e.target).closest('.window-box').length) AutoFold.CloseTop();
		}, true);
		document.addEventListener('mousedown', (e) => {
			if (!e.isTrusted || !e.target.closest?.('#openfl-content')) return;
			let top = AutoFold.Window[AutoFold.Stack.at(-1)];
			if (!top) return;
			let x = Math.abs(e.clientX - window.innerWidth / 2),
				y = Math.abs(e.clientY - window.innerHeight / 2);
			if (x > top.x || y > top.y) AutoFold.CloseTop();
		}, true);
	}
};

AutoFold.Init();
