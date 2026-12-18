/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: backup of the hand-made data (friends compass categories and notes, investment marks and ticks,
 * activity observations, layouts, hotkeys) and of the arrangement of the interface (menu, language, box positions
 * and sizes). Three layers:
 *  - mirror: copy in the extension's own storage, restored automatically when the site data is gone
 *  - file: Downloads/ForgeHammer-Backup/<world>-<date>.json, one per day, updated hourly when something changed
 *  - manual: save / restore a file (buttons in the friends compass settings)
 * If most categories and notes or most booked investments of the profit tracker are suddenly gone, mirror and file
 * keep the good state until the user decides. After a fresh start (reinstalled, site data gone) the daily file gets
 * a new name, so it never replaces the file of the earlier data.
 * Page side; the extension side is js/fork/backup-content.js and js/fork/backup-background.js.
 */

let Backup = {

	Keys: [
		'FriendsCompass', 'FriendsCompassSettings', 'FriendsCompassOrigin', 'FriendsCompassGuilds',
		'InvestmentMarks', 'InvestmentChecks', 'InvestmentSettings', 'InvestmentSort', 'InvestmentFilter', 'InvestmentCompass',
		'PlayerTrace', 'ProfitTracker', 'BoxLayoutDefaults', 'BoxLayoutOpeners', 'HotkeysConfig',
		'MenuSort', 'MenuHiddenItems', 'MenuLength', 'MenuBtnSize', 'SelectedMenu', 'user-language'
	],
	// last position and size of every box: <box id>Cords, <box id>Size
	BoxKeys: /^[\w-]+(Cords|Size)$/,
	StoragePrefix: 'Hammer.',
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

		$(document).on('click', '#backup-guard-restore', Backup.RestoreDamaged);
		$(document).on('click', '#backup-guard-keep', Backup.KeepCurrent);
	},


	Post: (msg) => window.postMessage(Object.assign({ source: 'fh-backup' }, msg), location.origin),


	Today: () => moment().format('YYYY-MM-DD'),


	IsBackupKey: (key) => Backup.Keys.includes(key) || Backup.BoxKeys.test(key),


	/**
	 * Fixed keys plus the box positions and sizes that exist right now (sorted, so the order never looks like a change).
	 */
	AllKeys: () => {
		let boxes = Object.keys(localStorage)
			.filter(k => k.startsWith(Backup.StoragePrefix))
			.map(k => k.slice(Backup.StoragePrefix.length))
			.filter(k => Backup.BoxKeys.test(k) && !Backup.Keys.includes(k))
			.sort();
		return Backup.Keys.concat(boxes);
	},


	Collect: () => {
		let data = {};
		for (let k of Backup.AllKeys()) {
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
	 * Investments booked by the profit tracker. They only grow, apart from a single booking that is taken back.
	 */
	CountBooked: (json) => {
		try { return Object.values(JSON.parse(json || '{}')?.players || {}).reduce((sum, p) => sum + (p.n || 0), 0); }
		catch (e) { return 0; }
	},


	/**
	 * Data that cannot be collected again: what is counted, which keys come back on restore, text of the warning.
	 */
	Guards: [
		{ key: 'FriendsCompass', keys: ['FriendsCompass', 'FriendsCompassSettings', 'FriendsCompassOrigin', 'FriendsCompassGuilds'], count: (json) => Backup.CountSorted(json), text: 'Boxes.Backup.Damaged' },
		{ key: 'ProfitTracker', keys: ['ProfitTracker'], count: (json) => Backup.CountBooked(json), text: 'Boxes.Backup.DamagedTracker' }
	],


	/**
	 * Guards with more than half of their entries gone compared to the mirror: [ { guard, now, good } ].
	 */
	Damaged: () => {
		if (!Backup.Mirrored) return [];
		return Backup.Guards
			.map(g => ({ guard: g, now: g.count(FH.Storage.getItem(g.key)), good: g.count(Backup.Mirrored.data[g.key]) }))
			.filter(d => d.good >= 5 && d.now < d.good / 2);
	},


	IsDamaged: () => Backup.Damaged().length > 0,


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
		let damaged = Backup.Damaged();
		if (!damaged.length) return '';
		return `<div class="fc-backup-warning dark-bg">${damaged.map(d => FH.helper.str.Replacer(FH.t(d.guard.text), {
			now: d.now,
			good: d.good,
			date: moment(Backup.Mirrored.time).format('DD.MM.YYYY HH:mm')
		})).join('<br>')}
			<button class="btn btn-mid" id="backup-guard-restore">${FH.t('Boxes.Backup.Confirm')}</button>
			<button class="btn btn-mid" id="backup-guard-keep">${FH.t('Boxes.Backup.KeepCurrent')}</button></div>`;
	},


	/**
	 * Only the damaged part comes back, everything else is still fine and may be newer than the mirror.
	 */
	RestoreDamaged: () => {
		let data = {};
		for (let d of Backup.Damaged()) {
			for (let k of d.guard.keys) data[k] = Backup.Mirrored.data[k];
		}
		if (!Object.keys(data).length) return;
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
		Backup.Post({ type: 'download', json: JSON.stringify(b, null, 1), world: b.world, date: Backup.FileDate(last) });
	},


	/**
	 * Date part of the file name. Without any earlier file in this site data the day may already have a file of the
	 * lost data: the time is added for the rest of the day, so that file is not overwritten.
	 */
	FileDate: (last) => {
		let name = FH.Storage.getItem('BackupFileName') || '';
		if (!last && !name.startsWith(Backup.Today())) {
			name = moment().format('YYYY-MM-DD-HHmm');
			FH.Storage.setItem('BackupFileName', name);
		}
		return name.startsWith(Backup.Today()) ? name : Backup.Today();
	},


	Write: (data) => {
		for (let k of Object.keys(data)) {
			if (Backup.IsBackupKey(k) && typeof data[k] === 'string') FH.Storage.setItem(k, data[k]);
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
