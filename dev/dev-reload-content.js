/*
 * Dev-only auto reload (Fork zimfelix/forge-hammer): pings the background
 * every 1.5 s so it checks dev/reload-stamp.txt. Unpacked extensions only.
 */
'use strict';

(() => {
	if ('update_url' in chrome.runtime.getManifest()) return;

	const port = chrome.runtime.connect({ name: 'dev-reload' });
	const timer = setInterval(() => port.postMessage('check'), 1500);
	port.onDisconnect.addListener(() => clearInterval(timer));
})();
