/*
 * Fork: backup files. The game tab sends its data over a port named "fork-backup"; saved to Downloads/ForgeHammer-Backup/:
 *  - <world>-<date>.json: small daily file (overwritten within the same day)
 *  - <name>.zip: full backup, every file has its own name
 */
'use strict';

const ForkBackup = {

	// blob URLs of large files live in the offscreen page, it stays open until the last download is done
	offscreen: 0,

	url: async (mime, base64) => {
		if (base64.length < 1000000) return `data:${mime};base64,${base64}`;
		if (!(await chrome.offscreen.hasDocument())) {
			await chrome.offscreen.createDocument({ url: 'js/fork/backup-offscreen.html', reasons: ['BLOBS'], justification: 'Save a large backup file' });
		}
		const answer = await chrome.runtime.sendMessage({ target: 'fork-backup-offscreen', mime: mime, base64: base64 });
		if (!answer?.url) throw new Error(answer?.error || 'no blob url');
		return answer.url;
	},

	finished: (id) => new Promise((resolve, reject) => {
		const done = (item) => {
			if (!item || item.state === 'in_progress') return;
			chrome.downloads.onChanged.removeListener(changed);
			if (item.state === 'complete') resolve();
			else reject(new Error(item.error || 'interrupted'));
		};
		const check = () => chrome.downloads.search({ id: id }, (items) => done(items[0]));
		const changed = (delta) => { if (delta.id === id && delta.state) check(); };
		chrome.downloads.onChanged.addListener(changed);
		check();
	}),

	save: async (filename, conflictAction, mime, base64) => {
		const large = base64.length >= 1000000;
		if (large) ForkBackup.offscreen++;
		try {
			const id = await chrome.downloads.download({
				url: await ForkBackup.url(mime, base64),
				filename: 'ForgeHammer-Backup/' + filename,
				conflictAction: conflictAction,
				saveAs: false
			});
			await ForkBackup.finished(id);
		}
		finally {
			if (large && --ForkBackup.offscreen === 0) chrome.offscreen.closeDocument().catch(() => {});
		}
	}
};

chrome.runtime.onConnect.addListener((port) => {
	if (port.name !== 'fork-backup') return;

	const answer = (msg) => { try { port.postMessage(msg); } catch (e) {} };

	port.onMessage.addListener((msg) => {
		if (msg?.type === 'download' && typeof msg.json === 'string') {
			let world = String(msg.world || 'world').replace(/[^a-z0-9]/gi, ''),
				date = String(msg.date || '').replace(/[^0-9-]/g, '');
			ForkBackup.save(`${world}-${date}.json`, 'overwrite', 'application/json', btoa(unescape(encodeURIComponent(msg.json))))
				.then(() => answer({ type: 'downloaded', ok: true }), (e) => answer({ type: 'downloaded', ok: false, error: e.message }));
		}
		else if (msg?.type === 'downloadFull' && typeof msg.base64 === 'string') {
			let name = String(msg.name || 'full').replace(/[^a-z0-9-]/gi, '');
			ForkBackup.save(`${name}.zip`, 'uniquify', 'application/zip', msg.base64)
				.then(() => answer({ type: 'fullSaved', id: msg.id, ok: true }), (e) => answer({ type: 'fullSaved', id: msg.id, ok: false, error: e.message }));
		}
	});
});
