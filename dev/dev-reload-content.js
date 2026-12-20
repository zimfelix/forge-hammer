/*
 * Dev-only auto reload: pings the background
 * every 1.5 s so it checks dev/reload-stamp.txt. Unpacked extensions only.
 * Only while the tab is visible (wish of the user, 20.12.2026: no work in the background); coming back checks at once.
 */
'use strict';

(() => {
	if ('update_url' in chrome.runtime.getManifest()) return;

	// the browser may stop the background at any time, which closes the port: connect again
	const connect = () => {
		if (!chrome.runtime?.id) return; // extension was reloaded, this script is orphaned
		const port = chrome.runtime.connect({ name: 'dev-reload' });
		const check = () => { if (document.visibilityState === 'visible') port.postMessage('check'); };
		const timer = setInterval(check, 1500);
		document.addEventListener('visibilitychange', check);
		port.onDisconnect.addListener(() => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', check);
			setTimeout(connect, 1500);
		});
	};
	connect();
})();
