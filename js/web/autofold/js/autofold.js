/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: unfolds the investments and the GB calculator while the player looks at great buildings and folds them
 * afterwards. Can be switched off per box in its settings. Works on the boxes from outside and only reacts to what the
 * player does, nothing is clicked or requested in the game.
 *
 * Opening is certain (the game asks the server). Closing a window is not reported anywhere, so it is recognised by
 * Escape, a click beside the window in the middle of the screen or a request that belongs to another part of the game.
 */

let AutoFold = {

	StorageKey: 'AutoFold',
	Boxes: {
		Investment: { active: false, create: () => Investment.BuildBox(true) },
		OwnPartBox: { active: false, create: () => {
			Parts.View = FH.Main.CurrentGB.Entity?.player_id === FH.Player.ID ? '' : 'calculator';
			Parts.Show();
		} }
	},
	// half size of the area in the middle that belongs to the windows of the game
	Window: { x: 480, y: 350 },
	// requests that are only possible when no window with great buildings is open
	Elsewhere: {
		CityMapService: ['getCityMap', 'getEntities', 'moveEntity', 'moveEntities', 'placeBuilding', 'removeBuilding'],
		CityProductionService: ['pickupProduction', 'startProduction', 'pickupAll'],
		OtherPlayerService: ['visitPlayer'],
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
		if (!$('#' + id).length) box.create();
		else if (!box.active) AutoFold.Toggle(id, true);
		box.active = true;
	},


	Leave: () => {
		for (let id in AutoFold.Boxes) {
			if (!AutoFold.Boxes[id].active) continue;
			AutoFold.Boxes[id].active = false;
			if (AutoFold.IsOn(id)) AutoFold.Toggle(id, false);
		}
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
		FH.proxy.addHandler('GreatBuildingsService', 'getContributions', () => AutoFold.Enter('Investment'));
		// one great building, own or not: the calculator needs its data first
		FH.proxy.addHandler('GreatBuildingsService', 'getConstruction', () => setTimeout(() => AutoFold.Enter('OwnPartBox'), 150));

		for (let service in AutoFold.Elsewhere) {
			for (let method of AutoFold.Elsewhere[service]) FH.proxy.addRequestHandler(service, method, AutoFold.Leave);
		}
		window.addEventListener('keydown', (e) => {
			if (e.key === 'Escape' && e.isTrusted && !$(e.target).closest('.window-box').length) AutoFold.Leave();
		}, true);
		document.addEventListener('mousedown', (e) => {
			if (!e.isTrusted || !e.target.closest?.('#openfl-content')) return;
			let x = Math.abs(e.clientX - window.innerWidth / 2),
				y = Math.abs(e.clientY - window.innerHeight / 2);
			if (x > AutoFold.Window.x || y > AutoFold.Window.y) AutoFold.Leave();
		}, true);
	}
};

AutoFold.Init();
