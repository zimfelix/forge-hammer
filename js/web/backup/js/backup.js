/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: backup of the hand-made data (friends compass categories and notes, investment marks and ticks,
 * activity observations, layouts, hotkeys). Three layers:
 *  - mirror: copy in the extension's own storage, restored automatically when the site data is gone
 *  - file: Downloads/ForgeHammer-Backup/<world>-<date>.json, one per day, updated hourly when something changed
 *  - manual: save / restore a file (buttons in the friends compass settings)
 * If most categories and notes are suddenly gone, mirror and file keep the good state until the user decides.
 * Page side; the extension side is js/fork/backup-content.js and js/fork/backup-background.js.
 */

let Backup = {

	Keys: [
		'FriendsCompass', 'FriendsCompassSettings', 'FriendsCompassOrigin', 'FriendsCompassGuilds',
		'InvestmentMarks', 'InvestmentChecks', 'InvestmentSettings', 'InvestmentSort', 'InvestmentFilter', 'InvestmentCompass',
		'PlayerTrace', 'ProfitTracker', 'BoxLayoutDefaults', 'BoxLayoutOpeners', 'HotkeysConfig'
	],
	// without both of these the site data counts as lost
	Essential: ['FriendsCompass', 'InvestmentMarks'],
	LastMirror: null,
	// content of the mirror { data, time }: undefined = not known yet, null = there is none
	Mirrored: undefined,
	LastFile: null,
	FileInterval: 3600000,


	Init: () => {
		window.addEventListener('message', (e) => {
			if (e.source !== window || !e.data || e.data.source !== 'fh-backup-reply') return;
			if (e.data.type === 'mirror') {
				Backup.SetMirrored(e.data.mirror);
				Backup.ShowMirror(e.data.mirror);
				Backup.OnMirror(e.data.mirror);
			}
			if (e.data.type === 'downloaded' && e.data.ok) FH.Storage.setItem('BackupLastFile', moment().format('YYYY-MM-DD HH:mm'));
			if (e.data.type === 'downloaded' && !e.data.ok) Backup.LastFile = null;
			if (e.data.type === 'downloaded' && !e.data.ok) console.log('[Backup] daily file failed:', e.data.error);
		});

		Backup.Post({ type: 'getMirror' });
		setInterval(Backup.Mirror, 20000);
		setTimeout(Backup.DailyFile, 60000);
		setInterval(Backup.DailyFile, 300000);

		$(document).on('click', '#backup-guard-restore', Backup.RestoreFriends);
		$(document).on('click', '#backup-guard-keep', Backup.KeepCurrent);
	},


	Post: (msg) => window.postMessage(Object.assign({ source: 'fh-backup' }, msg), location.origin),


	Today: () => moment().format('YYYY-MM-DD'),


	Collect: () => {
		let data = {};
		for (let k of Backup.Keys) {
			let v = FH.Storage.getItem(k);
			if (v !== null) data[k] = v;
		}
		return { app: 'ForgeHammerFork', version: 1, world: FH.World || location.hostname.split('.')[0], time: Date.now(), data: data };
	},


	HasEssential: () => Backup.Essential.some(k => FH.Storage.getItem(k) !== null),


	SetMirrored: (mirror) => {
		let before = Backup.IsDamaged();
		try { Backup.Mirrored = mirror ? { data: JSON.parse(mirror.json).data || {}, time: mirror.time } : null; }
		catch (e) { Backup.Mirrored = null; }
		if (Backup.IsDamaged() !== before && typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
	},


	/**
	 * Hand-made entries of the friends compass: players with a category or a note. Removed players stay
	 * in the data, so this number hardly ever drops while playing.
	 */
	CountSorted: (json) => {
		try { return Object.values(JSON.parse(json || '{}')?.players || {}).filter(p => p.cat || p.note).length; }
		catch (e) { return 0; }
	},


	/**
	 * More than half of the hand-made entries are gone compared to the mirror.
	 */
	IsDamaged: () => {
		if (!Backup.Mirrored) return false;
		let good = Backup.CountSorted(Backup.Mirrored.data.FriendsCompass);
		return good >= 5 && Backup.CountSorted(FH.Storage.getItem('FriendsCompass')) < good / 2;
	},


	/**
	 * Saving is allowed once the mirror is known and the current data is not damaged.
	 */
	CanSave: () => {
		if (!Backup.HasEssential()) return false;
		if (Backup.Mirrored === undefined) {
			Backup.Post({ type: 'getMirror' });
			return false;
		}
		return !Backup.IsDamaged();
	},


	WarningHtml: () => {
		if (!Backup.IsDamaged()) return '';
		return `<div class="fc-backup-warning dark-bg">${FH.helper.str.Replacer(FH.t('Boxes.Backup.Damaged'), {
			now: Backup.CountSorted(FH.Storage.getItem('FriendsCompass')),
			good: Backup.CountSorted(Backup.Mirrored.data.FriendsCompass),
			date: moment(Backup.Mirrored.time).format('DD.MM.YYYY HH:mm')
		})}
			<button class="btn btn-mid" id="backup-guard-restore">${FH.t('Boxes.Backup.Confirm')}</button>
			<button class="btn btn-mid" id="backup-guard-keep">${FH.t('Boxes.Backup.KeepCurrent')}</button></div>`;
	},


	/**
	 * Only the friends compass comes back, everything else is still fine and may be newer than the mirror.
	 */
	RestoreFriends: () => {
		if (!Backup.Mirrored) return;
		let data = {};
		for (let k of Backup.Keys) if (k.startsWith('FriendsCompass')) data[k] = Backup.Mirrored.data[k];
		Backup.Write(data);
		location.reload();
	},


	/**
	 * The user really wanted the smaller state: it becomes the new mirror.
	 */
	KeepCurrent: () => {
		Backup.Mirrored = null;
		Backup.LastMirror = null;
		Backup.Mirror();
		if (typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
	},


	/**
	 * Copy into the extension storage when something changed (and only if there is something worth keeping,
	 * so an emptied site never overwrites a good mirror).
	 */
	Mirror: () => {
		if (!Backup.CanSave()) return;
		let b = Backup.Collect(),
			json = JSON.stringify(b.data);
		if (json === Backup.LastMirror) return;
		Backup.LastMirror = json;
		Backup.Mirrored = { data: b.data, time: b.time };
		Backup.Post({ type: 'mirror', json: JSON.stringify(b) });
	},


	OnMirror: (mirror) => {
		if (!mirror || Backup.HasEssential()) return;
		let backup;
		try { backup = JSON.parse(mirror.json); } catch (e) { return; }
		if (!backup?.data || !Backup.Essential.some(k => backup.data[k] !== undefined)) return;

		Backup.Write(backup.data);
		console.log('[Backup] site data was missing, restored from the mirror of ' + moment(mirror.time).format('DD.MM.YYYY HH:mm'));
		location.reload();
	},


	/**
	 * Current friends in a backup (without removed players and open requests, which the compass keeps as well).
	 */
	CountFriends: (data) => Object.values(JSON.parse(data.FriendsCompass || '{}').players || {}).filter(p => !p.removed && !p.pending).length,


	/**
	 * State of the mirror in the settings section, so it can be checked without the console.
	 */
	ShowMirror: (mirror) => {
		let $el = $('#backup-mirror');
		if (!$el.length) return;
		if (!mirror) return $el.text(FH.t('Boxes.Backup.NoMirror'));
		let friends = 0;
		try { friends = Backup.CountFriends(JSON.parse(mirror.json).data); } catch (e) {}
		$el.text(FH.helper.str.Replacer(FH.t('Boxes.Backup.Mirror'), { date: moment(mirror.time).format('DD.MM.YYYY HH:mm'), friends: friends }));
	},


	/**
	 * One file per day, overwritten at most once an hour and only if something changed.
	 */
	DailyFile: () => {
		let last = FH.Storage.getItem('BackupLastFile') || '';
		if (last.startsWith(Backup.Today()) && Date.now() - moment(last).valueOf() < Backup.FileInterval) return;
		if (!Backup.CanSave()) return;
		let b = Backup.Collect(),
			json = JSON.stringify(b.data);
		if (last.startsWith(Backup.Today()) && json === Backup.LastFile) return;
		Backup.LastFile = json;
		Backup.Post({ type: 'download', json: JSON.stringify(b, null, 1), world: b.world, date: Backup.Today() });
	},


	Write: (data) => {
		for (let k of Backup.Keys) {
			if (typeof data[k] === 'string') FH.Storage.setItem(k, data[k]);
		}
	},


	/**
	 * Manual backup: file download started by a click.
	 */
	Export: () => {
		let b = Backup.Collect(),
			blob = new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }),
			a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = `ForgeHammer-${b.world}-${moment().format('YYYY-MM-DD_HHmm')}.json`;
		document.body.appendChild(a);
		a.click();
		setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
	},


	/**
	 * Manual restore: pick a file, show what it contains, write it after a second click, reload the game.
	 */
	Import: ($status) => {
		let input = $('<input type="file" accept=".json,application/json" style="display:none">');
		$('body').append(input);
		input.on('change', function () {
			let file = this.files[0];
			input.remove();
			if (!file) return;
			file.text().then(text => {
				let b;
				try { b = JSON.parse(text); } catch (e) { b = null; }
				if (!b || b.app !== 'ForgeHammerFork' || !b.data) {
					$status.text(FH.t('Boxes.Backup.Invalid'));
					return;
				}
				let friends = 0;
				try { friends = Backup.CountFriends(b.data); } catch (e) {}
				$status.html(`${FH.helper.str.Replacer(FH.t('Boxes.Backup.Preview'), { world: b.world, date: moment(b.time).format('DD.MM.YYYY HH:mm'), friends: friends })}
					<button class="btn btn-mid" id="backup-confirm">${FH.t('Boxes.Backup.Confirm')}</button>`);
				$('#backup-confirm').on('click', () => {
					Backup.Write(b.data);
					location.reload();
				});
			});
		});
		input.trigger('click');
	},


	/**
	 * Section for a settings box.
	 */
	SettingsHtml: () => {
		let last = FH.Storage.getItem('BackupLastFile');
		return `<p class="backup-section"><strong>${FH.t('Boxes.Backup.Title')}</strong><br>
			<button class="btn btn-mid" id="backup-export">${FH.t('Boxes.Backup.Export')}</button>
			<button class="btn btn-mid" id="backup-import">${FH.t('Boxes.Backup.Import')}</button><br>
			<small><span id="backup-mirror"></span> ${FH.t('Boxes.Backup.Info')}${last ? ' ' + FH.helper.str.Replacer(FH.t('Boxes.Backup.LastFile'), { date: last }) : ''}</small><br>
			<span id="backup-status"></span></p>`;
	},


	BindSettings: () => {
		$('#backup-export').on('click', Backup.Export);
		Backup.Post({ type: 'getMirror' });
		$('#backup-import').on('click', () => Backup.Import($('#backup-status')));
	}
};


Backup.Init();
