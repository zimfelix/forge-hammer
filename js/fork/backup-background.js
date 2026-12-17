/*
 * Fork: daily backup file. The game tab sends its data over a port named "fork-backup";
 * it is saved to Downloads/ForgeHammer-Backup/<world>-<date>.json (overwritten within the same day).
 */
'use strict';

chrome.runtime.onConnect.addListener((port) => {
	if (port.name !== 'fork-backup') return;

	port.onMessage.addListener((msg) => {
		if (!msg || msg.type !== 'download' || typeof msg.json !== 'string') return;
		let world = String(msg.world || 'world').replace(/[^a-z0-9]/gi, ''),
			date = String(msg.date || '').replace(/[^0-9-]/g, '');
		// a data URL: a service worker has no URL.createObjectURL
		let url = 'data:application/json;base64,' + btoa(unescape(encodeURIComponent(msg.json)));
		chrome.downloads.download({
			url: url,
			filename: `ForgeHammer-Backup/${world}-${date}.json`,
			conflictAction: 'overwrite',
			saveAs: false
		}, (id) => port.postMessage({ type: 'downloaded', ok: !!id, error: chrome.runtime.lastError?.message }));
	});
});
