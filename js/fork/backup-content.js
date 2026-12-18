/*
 * Fork: bridge between the game page and the extension for backups.
 * The page posts { source: 'fh-backup', ... } via window.postMessage; this content script keeps a mirror
 * in chrome.storage.local (survives deleting the site's data) and passes the backup files to the background.
 */
'use strict';

(() => {
	const key = 'forkMirror:' + location.hostname;
	let port = null;

	const reply = (data) => window.postMessage(Object.assign({ source: 'fh-backup-reply' }, data), location.origin);

	const send = (msg) => {
		if (!port) {
			port = chrome.runtime.connect({ name: 'fork-backup' });
			port.onMessage.addListener((m) => reply(m));
			port.onDisconnect.addListener(() => { port = null; });
		}
		port.postMessage(msg);
	};

	window.addEventListener('message', (e) => {
		if (e.source !== window || !e.data || e.data.source !== 'fh-backup') return;
		const msg = e.data;

		if (msg.type === 'mirror' && typeof msg.json === 'string') {
			chrome.storage.local.set({ [key]: { json: msg.json, time: Date.now() } });
		}
		else if (msg.type === 'getMirror') {
			chrome.storage.local.get(key, (r) => reply({ type: 'mirror', mirror: r[key] || null }));
		}
		else if (msg.type === 'downloadFull' && msg.blob instanceof Blob) {
			const reader = new FileReader();
			reader.onload = () => send({ type: 'downloadFull', id: msg.id, auto: msg.auto === true, name: msg.name, base64: reader.result.split(',')[1] });
			reader.readAsDataURL(msg.blob);
		}
	});
})();
