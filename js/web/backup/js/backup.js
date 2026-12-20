/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: mirror of all settings (every Hammer.* key: compass, marks, menu, box positions ...) in the extension's
 * own storage, updated every 20 seconds and restored automatically when the site data is gone. Databases are only in
 * the ZIP files of the fullbackup module, which are saved every 2 hours and never overwritten.
 * If most categories and notes or most booked investments of the profit tracker are suddenly gone, mirror and files
 * keep the good state until the user decides.
 * Page side; the extension side is js/fork/backup-content.js and js/fork/backup-background.js.
 */

let Backup = {

	// state of this installation, not data of the user: never saved, never restored
	SkipKeys: /^(current_(world|player_name|player_id|guild_id)|ExtBaseData|BackupLastFile|BackupFileName|FullBackup.*|LegacyCopyPending_.*|FCProbe.*|AutoFoldProbe)$/,
	// arrangement of the interface: menu, layout, last position and size of every box (<box id>Cords, <box id>Size)
	LayoutKeys: /^([\w-]+(Cords|Size)|MenuSort|MenuHiddenItems|MenuLength|SelectedMenu|BoxLayout\w+)$/,
	StoragePrefix: 'Hammer.',
	// without both of these the site data counts as lost
	Essential: ['FriendsCompass', 'InvestmentMarks'],
	LastMirror: null,
	// content of the mirror { data, time }: undefined = not known yet, null = there is none
	Mirrored: undefined,
	Restoring: false,


	Init: () => {
		window.addEventListener('message', (e) => {
			if (e.source !== window || !e.data || e.data.source !== 'fh-backup-reply') return;
			if (e.data.type === 'mirror') {
				Backup.SetMirrored(e.data.mirror);
				Backup.ShowMirror(e.data.mirror);
				Backup.OnMirror(e.data.mirror);
			}
		});

		Backup.Post({ type: 'getMirror' });
		setInterval(Backup.Mirror, 20000);

		$(document).on('click', '#backup-guard-restore', Backup.RestoreDamaged);
		$(document).on('click', '#backup-guard-keep', Backup.KeepCurrent);
	},


	Post: (msg) => window.postMessage(Object.assign({ source: 'fh-backup' }, msg), location.origin),


	Today: () => moment().format('YYYY-MM-DD'),


	/**
	 * All settings, sorted, so the order never looks like a change.
	 */
	Settings: () => {
		let data = {};
		for (let k of Object.keys(localStorage).sort()) {
			if (!k.startsWith(Backup.StoragePrefix)) continue;
			let key = k.slice(Backup.StoragePrefix.length);
			if (!Backup.SkipKeys.test(key)) data[key] = localStorage.getItem(k);
		}
		return data;
	},


	Collect: () => ({ app: 'ForgeHammerFork', version: 1, world: FH.World || location.hostname.split('.')[0], time: Date.now(), data: Backup.Settings() }),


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
			.map(g => ({ guard: g, now: Backup.Count(g, FH.Storage.getItem(g.key)), good: Backup.Count(g, Backup.Mirrored.data[g.key]) }))
			.filter(d => d.good >= 5 && d.now < d.good / 2);
	},


	IsDamaged: () => Backup.Damaged().length > 0,


	/**
	 * Count of a guard, parsed only when the text changed (21.12.2026, speed: up to 240 KB parsed several times a minute).
	 */
	Counted: {},
	Count: (guard, json) => {
		let c = Backup.Counted[guard.key] ||= {};
		if (c.now && c.now.json === json) return c.now.n;
		if (c.good && c.good.json === json) return c.good.n;
		let n = guard.count(json);
		c.good = c.now;
		c.now = { json: json, n: n };
		return n;
	},


	/**
	 * Saving is allowed once the mirror is known, the current data is not damaged and no restore is being offered
	 * (else the empty state would count as the normal one after the next start).
	 */
	CanSave: () => {
		if (!Backup.HasEssential() || $('#fullbackup-offer').length) return false;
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
	 * The damaged part comes back, and every setting that is missing completely. Everything else is still fine and
	 * may be newer than the mirror.
	 */
	RestoreDamaged: () => {
		let damaged = Backup.Damaged(),
			good = Backup.Mirrored?.data || {},
			data = {};
		if (!damaged.length) return;
		for (let k of Object.keys(good)) {
			if (FH.Storage.getItem(k) === null || damaged.some(d => d.guard.keys.includes(k))) data[k] = good[k];
		}
		Backup.Write(data);
		Backup.Lock();
		location.reload();
	},


	/**
	 * The user really wanted the smaller state: it becomes the new mirror.
	 */
	KeepCurrent: () => {
		Backup.ReplaceMirror();
		if (typeof FriendsCompass !== 'undefined') FriendsCompass.RefreshIfOpen();
	},


	ReplaceMirror: () => {
		Backup.Mirrored = null;
		Backup.LastMirror = null;
		Backup.Mirror();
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


	OnMirror: async (mirror) => {
		if (!mirror || Backup.Restoring || Backup.HasEssential()) return;
		let backup;
		try { backup = JSON.parse(mirror.json); } catch (e) { return; }
		if (!backup?.data || !Backup.Essential.some(k => backup.data[k] !== undefined)) return;

		Backup.Restoring = true;
		// the databases are part of the site data, but not of the mirror: offer them from a ZIP after the reload
		let names = null;
		try { names = await Dexie.getDatabaseNames(); } catch (e) {}
		if (names && !names.some(n => /^ForgeHammer(DB)?_/.test(n))) FH.Storage.setItem('FullBackupDBMissing', '1');

		Backup.Write(backup.data);
		Backup.Lock();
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
		let $el = $('.backup-mirror');
		if (!$el.length) return;
		if (!mirror) return $el.text(FH.t('Boxes.Backup.NoMirror'));
		let friends = 0;
		try { friends = Backup.CountFriends(JSON.parse(mirror.json).data); } catch (e) {}
		$el.text(FH.helper.str.Replacer(FH.t('Boxes.Backup.Mirror'), { date: moment(mirror.time).format('DD.MM.YYYY HH:mm'), friends: friends }));
	},


	Write: (data) => {
		for (let k of Object.keys(data)) {
			if (!Backup.SkipKeys.test(k) && typeof data[k] === 'string') FH.Storage.setItem(k, data[k]);
		}
	},


	/**
	 * After a restore, until the page has reloaded: modules still hold the old data in memory and would write it back
	 * (timers, list of open boxes on leaving the page).
	 */
	Lock: () => {
		FH.Storage.setItem = () => {};
		FH.Storage.removeItem = () => {};
	}
};


Backup.Init();


/**
 * Speed (20.12.2026): large stores (friends compass 90 KB, guilds 320 KB, profit tracker 254 KB, InvestmentLook 187 KB)
 * were parsed again on every read. ForkPeek keeps the parsed value as long as the stored text is the same and gives it
 * frozen: only for callers that read. Writers keep their own Load (fresh object, changed, saved). Not strict mode, so a
 * write to the frozen value is dropped like before on the fresh copy. prep: runs once on a fresh parse, tag: part of the
 * cache key (e.g. a choice prep depends on).
 */
const ForkPeek = (() => {
	const cache = {},
		freeze = o => {
			if (o && typeof o === 'object' && !Object.isFrozen(o)) {
				Object.freeze(o);
				for (let k in o) freeze(o[k]);
			}
			return o;
		};
	return (key, prep, tag = '') => {
		let raw = FH.Storage.getItem(key), c = cache[key + '|' + tag];
		if (c && c.raw === raw) return c.val;
		let val = JSON.parse(raw || 'null');
		if (prep) val = prep(val);
		cache[key + '|' + tag] = { raw, val: freeze(val) };
		return val;
	};
})();
