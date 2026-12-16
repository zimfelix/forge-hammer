/*
 * Dev-only auto reload (Fork zimfelix/forge-hammer).
 * Active only for unpacked extensions (no update_url in the manifest).
 * When dev/reload-stamp.txt changes, the extension reloads itself and
 * afterwards reloads the game tab that reported the change.
 */
'use strict';

(() => {
	if ('update_url' in chrome.runtime.getManifest()) return;

	const STAMP_URL = chrome.runtime.getURL('dev/reload-stamp.txt');
	const PENDING_KEY = 'devReloadTabId';

	async function readStamp() {
		try {
			const response = await fetch(STAMP_URL, { cache: 'no-store' });
			return response.ok ? await response.text() : '';
		}
		catch {
			return '';
		}
	}

	async function reloadExtension(tabId) {
		await chrome.storage.local.set({ [PENDING_KEY]: tabId });
		chrome.runtime.reload();
	}

	// The game tab pings via a port; each ping compares the stamp file.
	chrome.runtime.onConnect.addListener(port => {
		if (port.name !== 'dev-reload' || !port.sender?.tab) return;
		let baseline = null;
		port.onMessage.addListener(async () => {
			const stamp = await readStamp();
			if (baseline === null) { baseline = stamp; return; }
			if (stamp === baseline) return;
			baseline = stamp;
			await reloadExtension(port.sender.tab.id);
		});
	});

	// After a dev reload: reload the game tab so the new code is injected.
	chrome.storage.local.get(PENDING_KEY).then(({ [PENDING_KEY]: tabId }) => {
		if (tabId === undefined) return;
		chrome.storage.local.remove(PENDING_KEY);
		chrome.tabs.reload(tabId).catch(() => {});
	});
})();
