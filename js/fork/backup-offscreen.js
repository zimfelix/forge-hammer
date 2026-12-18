/*
 * Fork: turns a large backup into a blob URL, because a service worker cannot and data URLs are limited to about 2 MB.
 */
'use strict';

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
	if (msg?.target !== 'fork-backup-offscreen') return;
	fetch(`data:${msg.mime};base64,${msg.base64}`)
		.then(r => r.blob())
		.then(blob => sendResponse({ url: URL.createObjectURL(blob) }))
		.catch(e => sendResponse({ error: String(e) }));
	return true;
});
