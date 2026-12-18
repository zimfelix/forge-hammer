/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: one backup for the whole extension. A ZIP with all settings (Hammer.* in the site storage) and all
 * databases of the own player, saved every 2 hours when something changed to
 * Downloads/ForgeHammer-Backup/auto/<world>-full-<date>-<time>.zip (saved by hand or before a restore: one folder up). Every file has its own name, nothing is ever overwritten
 * or deleted. The same section in the settings of every box saves and restores everything at once; restoring also takes
 * the small daily files of earlier versions (.json).
 * Content: info.json, settings.json, db/<database>.json
 */

let FullBackup = {

	LastKey: 'FullBackupLast',
	NoOfferKey: 'FullBackupNoOffer',
	// set by the backup module: the mirror brought the settings back, but the databases are gone
	DBMissingKey: 'FullBackupDBMissing',
	Interval: 2 * 3600000,
	// fingerprint of the last saved content
	LastHash: null,
	LastTry: 0,
	Busy: false,
	Offered: false,
	Waiting: {},


	Init: () => {
		window.addEventListener('message', (e) => {
			if (e.source !== window || e.data?.source !== 'fh-backup-reply') return;
			if (e.data.type === 'fullSaved' && FullBackup.Waiting[e.data.id]) {
				FullBackup.Waiting[e.data.id](e.data);
				delete FullBackup.Waiting[e.data.id];
			}
			if (e.data.type === 'mirror') FullBackup.Offer(e.data.mirror);
		});

		// the section is added from outside, so the settings of the boxes stay untouched
		let original = FH.HTML.SettingsBox;
		FH.HTML.SettingsBox = (id) => {
			original(id);
			FullBackup.Attach(document.getElementById(id + 'SettingsBox'));
		};

		$(document).on('click', '.fullbackup-save', function () { FullBackup.SaveClick($(this).closest('.fullbackup-section')); });
		$(document).on('click', '.fullbackup-restore', function () { FullBackup.Pick($(this).closest('.fullbackup-section')); });
		$(document).on('click', '.fullbackup-later', () => {
			FH.Storage.removeItem(FullBackup.DBMissingKey);
			FH.Storage.setItem(FullBackup.NoOfferKey, '1');
			$('#fullbackup-offer').remove();
		});

		// not before the game and all databases are loaded
		setTimeout(() => {
			FullBackup.Auto();
			setInterval(FullBackup.Auto, 60000);
		}, 180000);
	},


	/**
	 * Adds the section as soon as the box has written its settings, and again when it writes them anew.
	 */
	Attach: (box) => {
		if (!box) return;
		let add = () => {
			if (!box.childElementCount || box.querySelector('.fullbackup-section')) return;
			$(box).append(FullBackup.SectionHtml());
			Backup.Post({ type: 'getMirror' });
		};
		new MutationObserver(add).observe(box, { childList: true });
		add();
	},


	SectionHtml: () => {
		let last = FH.Storage.getItem(FullBackup.LastKey);
		return `<div class="fullbackup-section"><hr /><strong>${FH.t('Boxes.FullBackup.Title')}</strong><br>
			<button class="btn btn-mid fullbackup-save">${FH.t('Boxes.FullBackup.Save')}</button>
			<button class="btn btn-mid fullbackup-restore">${FH.t('Boxes.FullBackup.Restore')}</button><br>
			<small title="${FH.HTML.escapeHtml(FH.t('Boxes.FullBackup.Info'))}">${last ? FH.helper.str.Replacer(FH.t('Boxes.FullBackup.Last'), { date: last }) : FH.t('Boxes.FullBackup.None')} <span class="backup-mirror"></span></small>
			<div class="fullbackup-status"></div></div>`;
	},


	/**
	 * New installation (nothing stored, no mirror) or databases lost: offer the restore (checked once, with the first answer).
	 */
	Offer: (mirror) => {
		if (FullBackup.Offered) return;
		FullBackup.Offered = true;
		let onlyDB = FH.Storage.getItem(FullBackup.DBMissingKey) !== null;
		if (!onlyDB && mirror) return;
		if (!onlyDB && [FullBackup.LastKey, FullBackup.NoOfferKey, 'BackupLastFile'].some(k => FH.Storage.getItem(k) !== null)) return;
		$('body').append(`<div id="fullbackup-offer" class="fullbackup-section"${onlyDB ? ' data-only-db="1"' : ''} style="position:fixed;top:80px;left:50%;transform:translateX(-50%);z-index:100000;max-width:380px;padding:12px;background:#2b2520;color:#f3d6a0;border:1px solid #8a6a3a;border-radius:5px;text-align:center">
			<p>${FH.t(onlyDB ? 'Boxes.FullBackup.OfferDB' : 'Boxes.FullBackup.Offer')}</p>
			<button class="btn btn-mid fullbackup-restore">${FH.t('Boxes.FullBackup.Restore')}</button>
			<button class="btn btn-mid fullbackup-later">${FH.t(onlyDB ? 'Boxes.FullBackup.LaterDB' : 'Boxes.FullBackup.Later')}</button>
			<div class="fullbackup-status"></div></div>`);
	},


	IsOwnDB: (name) => /^ForgeHammer(DB)?_/.test(name) && name.endsWith('_' + FH.Player.ID),


	/**
	 * @returns {Promise<{blob, info, hash}>} hash = fingerprint of the content without the time.
	 * Rejects if one database cannot be read, an incomplete file would look complete
	 */
	Create: async () => {
		if (typeof Tracking !== 'undefined') await Tracking.Sync();

		let zip = new JSZip(),
			content = [],
			info = { app: 'ForgeHammerFork', type: 'full', version: 1, world: FH.World, playerId: FH.Player.ID, time: Date.now(), databases: {} };

		for (let name of (await Dexie.getDatabaseNames()).filter(FullBackup.IsOwnDB)) {
			let db = new Dexie(name);
			try {
				await db.open();
				let rows = 0;
				for (let table of db.tables) if (table.name !== 'buildingMeta') rows += await table.count();
				// buildingMeta is only a cache of game data
				let json = await (await db.export({ filter: (table) => table !== 'buildingMeta' })).text();
				zip.file(`db/${name}.json`, json);
				content.push(name, json);
				info.databases[name] = rows;
			}
			finally {
				db.close();
			}
		}

		let settings = Backup.Settings();
		try { info.friends = Backup.CountFriends(settings); } catch (e) { info.friends = 0; }
		zip.file('settings.json', JSON.stringify(settings));
		content.push(JSON.stringify(settings));
		zip.file('info.json', JSON.stringify(info));
		return { blob: await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), info: info, hash: await FullBackup.Hash(content.join('\n')) };
	},


	Hash: async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map(b => b.toString(16).padStart(2, '0')).join(''),


	/**
	 * @param kind part of the file name: 'full' or 'before-restore'
	 * @param auto saved automatically: own folder, no file if the content is the same as in the last one
	 */
	SaveFile: async (kind, auto = false) => {
		let { blob, hash } = await FullBackup.Create(),
			id = Date.now() + '-' + Math.random();
		if (auto && hash === FullBackup.LastHash) return;
		let answer = await new Promise(resolve => {
			FullBackup.Waiting[id] = resolve;
			setTimeout(() => resolve({ ok: false, error: 'timeout' }), 90000);
			Backup.Post({ type: 'downloadFull', id: id, auto: auto, blob: blob, name: `${FH.World}-${kind}-${moment().format('YYYY-MM-DD-HHmmss')}` });
		});
		if (!answer.ok) throw new Error(answer.error || 'download failed');
		FullBackup.LastHash = hash;
		if (kind === 'full') FH.Storage.setItem(FullBackup.LastKey, moment().format('YYYY-MM-DD HH:mm'));
	},


	Auto: async () => {
		if (FullBackup.Busy || !FH.Player?.ID || $('#fullbackup-offer').length) return;
		let last = FH.Storage.getItem(FullBackup.LastKey),
			age = last ? Date.now() - moment(last, 'YYYY-MM-DD HH:mm').valueOf() : null;
		// a date in the future (clock changed) must not stop the backup
		if (age !== null && age >= 0 && age < FullBackup.Interval) return;
		if (Date.now() - FullBackup.LastTry < FullBackup.Interval / 4 || !Backup.CanSave()) return;
		FullBackup.LastTry = Date.now();
		FullBackup.Busy = true;
		try { await FullBackup.SaveFile('full', true); }
		catch (e) { console.warn('[FullBackup] automatic file failed:', e); }
		FullBackup.Busy = false;
	},


	SaveClick: async ($section) => {
		let $status = $section.find('.fullbackup-status');
		if (FullBackup.Busy) return;
		FullBackup.Busy = true;
		$status.text(FH.t('Boxes.FullBackup.Working'));
		try {
			await FullBackup.SaveFile('full');
			$status.text(FH.t('Boxes.FullBackup.Saved'));
		}
		catch (e) {
			console.warn('[FullBackup]', e);
			$status.text(FH.t('Boxes.FullBackup.Failed') + ' ' + e.message);
		}
		FullBackup.Busy = false;
	},


	Pick: ($section) => {
		let input = $('<input type="file" accept=".zip,.json" style="display:none">'),
			$status = $section.find('.fullbackup-status'),
			onlyDB = $section.is('[data-only-db]');
		$('body').append(input);
		input.on('change', async function () {
			let file = this.files[0], backup;
			input.remove();
			if (!file || FullBackup.Busy) return;
			try { backup = await FullBackup.Read(file); } catch (e) { backup = null; }
			if (!backup || (onlyDB && !backup.full)) return $status.text(FH.t('Boxes.Backup.Invalid'));
			if (backup.info.world !== FH.World || (backup.info.playerId && backup.info.playerId !== FH.Player.ID)) return $status.text(FH.t('Boxes.FullBackup.WrongPlayer'));

			$status.html(`${FH.helper.str.Replacer(FH.t(onlyDB ? 'Boxes.FullBackup.PreviewDB' : backup.full ? 'Boxes.FullBackup.Preview' : 'Boxes.FullBackup.PreviewSmall'), {
				date: moment(backup.info.time).format('DD.MM.YYYY HH:mm'),
				friends: Number(backup.info.friends) || 0,
				rows: FH.HTML.Format(Object.values(backup.info.databases || {}).reduce((sum, n) => sum + (Number(n) || 0), 0))
			})} <button class="btn btn-mid fullbackup-confirm">${FH.t('Boxes.Backup.Confirm')}</button>`);
			$status.find('.fullbackup-confirm').on('click', () => FullBackup.Restore(backup, $status, onlyDB));
		});
		input.trigger('click');
	},


	/**
	 * Reads and checks the whole file before anything is written.
	 */
	Read: async (file) => {
		if (/\.json$/i.test(file.name)) {
			let b = JSON.parse(await file.text());
			if (b.app !== 'ForgeHammerFork' || !b.data) return null;
			return { full: false, info: { world: b.world, time: b.time, friends: Backup.CountFriends(b.data) }, settings: b.data, databases: {} };
		}

		let zip = await JSZip.loadAsync(file),
			info = JSON.parse(await zip.file('info.json').async('string')),
			settings = JSON.parse(await zip.file('settings.json').async('string')),
			databases = {};
		if (info.app !== 'ForgeHammerFork' || info.type !== 'full') return null;
		for (let name of Object.keys(info.databases)) {
			let blob = new Blob([await zip.file(`db/${name}.json`).async('string')], { type: 'application/json' });
			if ((await new Dexie(name).peek(blob))?.data?.databaseName !== name) return null;
			databases[name] = blob;
		}
		return { full: true, info: info, settings: settings, databases: databases };
	},


	/**
	 * Saves the current state first, then settings, lock, databases: from the lock on nothing can write old data back.
	 * A database that cannot be replaced keeps its old data.
	 *
	 * @param onlyDB settings are newer than the file (restored from the mirror) and stay
	 */
	Restore: async (backup, $status, onlyDB = false) => {
		if (FullBackup.Busy) return;
		FullBackup.Busy = true;
		$status.text(FH.t('Boxes.FullBackup.Working'));
		let failed = [];
		try {
			await FullBackup.SaveFile('before-restore');

			if (!onlyDB) {
				// arranged after the backup: without this the menu and boxes would be a mix of both states
				if (backup.full) {
					for (let k of Object.keys(Backup.Settings())) {
						if (Backup.LayoutKeys.test(k) && backup.settings[k] === undefined) FH.Storage.removeItem(k);
					}
				}
				Backup.Write(backup.settings);
			}
			FH.Storage.setItem(FullBackup.NoOfferKey, '1');
		}
		catch (e) {
			console.warn('[FullBackup] restore stopped:', e);
			FullBackup.Busy = false;
			return $status.text(FH.t('Boxes.FullBackup.Failed') + ' ' + e.message);
		}

		let unlocked = FH.Storage.removeItem;
		Backup.Lock();
		// the restored state is wanted, even if it is smaller; give the extension a moment to store it
		$('#fullbackup-offer').removeAttr('id');
		Backup.ReplaceMirror();
		await new Promise(resolve => setTimeout(resolve, 500));
		for (let name of Object.keys(backup.databases)) {
			if (!FullBackup.IsOwnDB(name)) continue;
			try { await FullBackup.ImportDB(name, backup.databases[name]); }
			catch (e) {
				console.warn('[FullBackup] ' + name, e);
				failed.push(name);
			}
		}
		// databases that failed are offered again after the reload
		if (!failed.length) unlocked(FullBackup.DBMissingKey);
		if (!failed.length) return location.reload();

		$status.text(FH.t('Boxes.FullBackup.Partly') + ' ' + failed.join(', ') + ' ');
		$('<button class="btn btn-mid">').text(FH.t('Boxes.DBExport.ReloadPage')).on('click', () => location.reload()).appendTo($status);
	},


	/**
	 * The library empties the tables before its transaction starts, a broken file would leave them empty. So the file is
	 * read into a helper database first, its rows then replace the live ones in a single transaction.
	 */
	ImportDB: async (name, blob) => {
		let json = JSON.parse(await blob.text()),
			helperName = 'FHRestore_' + name,
			helper = null, db = null;
		json.data.databaseName = helperName;
		await Dexie.delete(helperName);
		try {
			helper = await Dexie.import(new Blob([JSON.stringify(json)], { type: 'application/json' }));
			if (!(await Dexie.getDatabaseNames()).includes(name)) {
				(await Dexie.import(blob)).close();
				return;
			}

			let rows = {};
			for (let table of helper.tables) if (table.name !== 'buildingMeta') rows[table.name] = await table.toArray();

			db = new Dexie(name);
			await db.open();
			let tables = db.tables.filter(t => rows[t.name]);
			await db.transaction('rw', tables, async () => {
				for (let table of tables) {
					await table.clear();
					await table.bulkPut(rows[table.name]);
				}
			});
		}
		finally {
			helper?.close();
			db?.close();
			await Dexie.delete(helperName);
		}
	}
};


FullBackup.Init();
