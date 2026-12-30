/*
 * Fork: tells the game page whether the computer is used, idle or locked (module online, time played).
 * The page opens a port 'fork-idle:<seconds>', gets { state } once ('active' = input anywhere within these seconds) and the port closes.
 */
'use strict';

chrome.runtime.onConnectExternal.addListener((port) => {
	const [name, seconds] = port.name.split(':');
	if (name !== 'fork-idle') return;
	chrome.idle.queryState(Math.max(15, Number(seconds) || 60), (state) => {
		try { port.postMessage({ state: state }); port.disconnect(); } catch (e) {}
	});
});
