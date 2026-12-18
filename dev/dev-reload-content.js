/*
 * Dev-only auto reload: pings the background
 * every 1.5 s so it checks dev/reload-stamp.txt. Unpacked extensions only.
 */
'use strict';

(() => {
	if ('update_url' in chrome.runtime.getManifest()) return;

	// the browser may stop the background at any time, which closes the port: connect again
	const connect = () => {
		if (!chrome.runtime?.id) return; // extension was reloaded, this script is orphaned
		const port = chrome.runtime.connect({ name: 'dev-reload' });
		const timer = setInterval(() => port.postMessage('check'), 1500);
		port.onDisconnect.addListener(() => {
			clearInterval(timer);
			setTimeout(connect, 1500);
		});
	};
	connect();
})();
