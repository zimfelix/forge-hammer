/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: configurable hotkeys for the Forge Hammer boxes (collapse / expand all, close all,
 * restore default layouts). Only acts on the extension's own boxes, never on the game.
 */

let Hotkeys = {

	StorageKey: 'HotkeysConfig',

	/**
	 * Actions in display order. Defaults: Alt + a letter (K, W, O, L) the game does not use (its own keys are single letters
	 * A B C D E G I M N Q R S T U X, digits, Space, Esc, Backspace; X even cancels a production), and no Y/Z,
	 * which swap places on German keyboards.
	 */
	Actions: {
		toggleMinimize: { def: 'Alt+KeyK', run: () => Hotkeys.ToggleMinimizeAll() },
		closeAll: { def: 'Alt+KeyW', run: () => Hotkeys.CloseAll() },
		reopen: { def: 'Alt+KeyO', run: () => Hotkeys.Reopen() },
		restoreLayouts: { def: 'Alt+KeyL', run: () => Hotkeys.RestoreLayouts() },
		// investments (wish of the user, 19.12.2026): tick off every row and every finished GB. Since 20.12.2026 always (wish
		// of the user): folded, on another tab of the box or closed too, it works on the stored data, the table follows when
		// it is shown. Its hint is only shown in that box (boxes)
		seeAll: { def: 'Alt+Enter', boxes: ['Investment'], when: () => typeof Investment !== 'undefined' && typeof Investment.SeeEverything === 'function', run: () => Investment.SeeEverything() },
		// the same, and the finished GBs leave the list at once (wish of the user, 20.12.2026)
		clearDone: { def: 'Ctrl+Enter', boxes: ['Investment'], when: () => Hotkeys.Actions.seeAll.when(), run: () => Investment.ClearDone() }
	},

	// boxes the actions leave alone
	Skip: ['menu_box'],

	Recording: null,
	// field that is being typed in, null as soon as the text is sent or something else is clicked (Track)
	Typing: null,


	Init: () => {
		// capture phase on window: runs before the game sees the key
		window.addEventListener('keydown', Hotkeys.OnKey, true);
		window.addEventListener('pointerdown', Hotkeys.Track, true);

		new MutationObserver(() => Hotkeys.AddHints()).observe(document.body, { childList: true });

		// a box hidden by "close all" counts as closed: its menu button (which toggles via CloseOpenBox) shows it again
		let closeOpenBox = FH.HTML.CloseOpenBox;
		FH.HTML.CloseOpenBox = (cssid) => {
			let $box = $('#' + cssid);
			if ($box.hasClass('hk-hidden')) {
				Hotkeys.Unhide($box);
				return false;
			}
			return closeOpenBox(cssid);
		};
	},


	GetConfig: () => {
		let saved = JSON.parse(FH.Storage.getItem(Hotkeys.StorageKey) || '{}') || {},
			config = {};
		for (let a in Hotkeys.Actions) config[a] = saved[a] !== undefined ? saved[a] : Hotkeys.Actions[a].def;
		return config;
	},


	SetKey: (action, combo) => {
		let saved = JSON.parse(FH.Storage.getItem(Hotkeys.StorageKey) || '{}') || {};
		saved[action] = combo;
		FH.Storage.setItem(Hotkeys.StorageKey, JSON.stringify(saved));
	},


	/**
	 * "Ctrl+Alt+Shift+Meta+KeyM" from a key event; null for a bare modifier key.
	 */
	ComboFromEvent: (e) => {
		if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
		let parts = [];
		if (e.ctrlKey) parts.push('Ctrl');
		if (e.altKey) parts.push('Alt');
		if (e.shiftKey) parts.push('Shift');
		if (e.metaKey) parts.push('Meta');
		parts.push(e.code);
		return parts.join('+');
	},


	/**
	 * Readable form: "Alt+KeyM" -> "⌥ M" (Enter: ↩) on a Mac, "Alt + M" elsewhere.
	 */
	Label: (combo) => {
		if (!combo) return '–';
		let mac = /Mac/.test(navigator.platform),
			names = mac ? { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘', Enter: '↩' } : { Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Win' };
		return combo.split('+').map(p => names[p] || p.replace(/^Key/, '').replace(/^Digit/, '')).join(mac ? ' ' : ' + ');
	},


	IsField: (t) => !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)),


	/**
	 * The fields of the game (chat, FP to pay in) keep the focus after sending, that is not typing any more (bug 30.12.2026:
	 * ⌥↩ did nothing then). Typing starts with a key in a field and ends with Enter, Esc or a click outside of it.
	 */
	Track: (e) => {
		if (e.type === 'pointerdown') {
			if (e.target !== Hotkeys.Typing) Hotkeys.Typing = null;
			return;
		}
		if (['Control', 'Alt', 'Shift', 'Meta', 'Tab'].includes(e.key)) return;
		if (['Enter', 'Escape'].includes(e.key)) {
			if (!e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey) Hotkeys.Typing = null;
		}
		else if (Hotkeys.IsField(e.target)) Hotkeys.Typing = e.target;
	},


	OnKey: (e) => {
		// recording a new key in the box
		if (Hotkeys.Recording) {
			e.preventDefault();
			e.stopImmediatePropagation();
			if (e.key === 'Escape') return Hotkeys.StopRecording();
			if (e.key === 'Backspace' || e.key === 'Delete') return Hotkeys.StopRecording('');
			let combo = Hotkeys.ComboFromEvent(e);
			if (combo) Hotkeys.StopRecording(combo);
			return;
		}

		// typing in a field of the game (chat): keys belong to the field. In a field of an own box, ⌥/⌃ combos still count
		// (20.12.2026: after the filter or a goal field kept the focus, ⌥↩ did nothing). ⌥↩ / ⌃↩ also count in a field of the
		// game that only kept the focus (Track); letters do not, ⌥L is an @ there
		let t = e.target, mod = e.altKey || e.ctrlKey;
		Hotkeys.Track(e);
		if (Hotkeys.IsField(t) && !(mod && (t.closest?.('.window-box') || e.key === 'Enter' && Hotkeys.Typing !== t))) return;

		let combo = Hotkeys.ComboFromEvent(e);
		if (!combo) return;

		let config = Hotkeys.GetConfig();
		for (let a in config) {
			if (config[a] && config[a] === combo) {
				if (Hotkeys.Actions[a].when && !Hotkeys.Actions[a].when()) return;
				e.preventDefault();
				e.stopImmediatePropagation();
				Hotkeys.Actions[a].run();
				return;
			}
		}
	},


	/**
	 * Short hotkey list ("⌥K ⌥W ⌥O ⌥L") in the header of every box, right aligned before the header buttons. Whether there
	 * is enough room is decided by the CSS alone (it wraps into a cut off line), so resizing needs no code.
	 * @param force write the texts again (a key was changed)
	 */
	AddHints: (force) => {
		let boxes = $('.window-box').filter(function () {
			return this.id && !Hotkeys.Skip.includes(this.id) && (force || !$(this).find('> .window-head > .hk-hints').length);
		});
		if (!boxes.length) return;

		let config = Hotkeys.GetConfig();
		FH.HTML.AddCssFile('hotkeys');

		boxes.each(function () {
			let $head = $(this).children('.window-head'),
				$buttons = $head.children('.box-buttons'),
				$hint = $head.children('.hk-hints');
			if (!$buttons.length) return;
			if (!$hint.length) $hint = $('<span class="hk-hints"><i></i><b></b></span>').insertBefore($buttons);

			let text = Object.keys(Hotkeys.Actions).filter(a => config[a] && (!Hotkeys.Actions[a].boxes || Hotkeys.Actions[a].boxes.includes(this.id)))
				.map(a => Hotkeys.Label(config[a]).replace(/ /g, '')).join(' ');
			$hint.children('b').text(text).attr('title', FH.t('Boxes.Hotkeys.Title'));
		});
	},


	Boxes: () => $('.window-box').filter(function () {
		return this.id && !Hotkeys.Skip.includes(this.id) && !$(this).hasClass('hk-hidden') && $(this).is(':visible');
	}),


	/**
	 * Collapses all open boxes; if none is open, expands all collapsed ones.
	 */
	ToggleMinimizeAll: () => {
		let boxes = Hotkeys.Boxes().filter(function () { return $(this).find('.window-minimize').length > 0; }),
			open = boxes.filter('.open');

		(open.length ? open : boxes.filter('.closed')).each(function () {
			$(this).find('.window-minimize').first().trigger('click');
		});
	},


	/**
	 * "Close all" only hides the boxes, so "reopen" can bring back exactly these (with their content and tab).
	 * Boxes still hidden from the previous "close all" are now closed for real: reopen always means the last close.
	 */
	CloseAll: () => {
		$('.box-layout-menu, .fc-picker').remove();

		$('.window-box.hk-hidden').each(function () {
			$(this).removeClass('hk-hidden');
			$('#' + this.id + 'close').trigger('click');
		});

		Hotkeys.Boxes().each(function () {
			if (!$('#' + this.id + 'close').length) return; // boxes without close button stay
			$(this).find('.settingsbox-wrapper').remove();
			$(this).addClass('hk-hidden').hide();
		});
		FH.Tooltips?.deactivate?.();
		$('div.tooltip').remove();
	},


	Reopen: () => {
		$('.window-box.hk-hidden').each(function () {
			Hotkeys.Unhide($(this));
		});
	},


	Unhide: ($box) => {
		$box.removeClass('hk-hidden').fadeIn('fast');
		FH.HTML.BringToFront?.($box);
	},


	RestoreLayouts: () => {
		if (typeof BoxLayout === 'undefined') return;
		let saved = BoxLayout.Load();
		Hotkeys.Boxes().each(function () {
			if (saved[this.id]) BoxLayout.Restore(this.id);
		});
	},


	Show: () => {
		if ($('#Hotkeys').length > 0) {
			FH.HTML.CloseOpenBox('Hotkeys');
			return;
		}

		FH.HTML.Box({
			id: 'Hotkeys',
			title: FH.t('Boxes.Hotkeys.Title'),
			auto_close: true,
			dragdrop: true,
			minimize: true,
			resize: true,
			minSize: {w: 300, h: 130}
		});
		FH.HTML.AddCssFile('hotkeys');

		Hotkeys.BuildBody();
	},


	BuildBody: () => {
		let config = Hotkeys.GetConfig(),
			h = [`<table class="foe-table hk-table"><tbody>`];

		for (let a in Hotkeys.Actions) {
			let custom = config[a] !== Hotkeys.Actions[a].def;
			h.push(`<tr>
				<td>${FH.t('Boxes.Hotkeys.Action.' + a)}</td>
				<td><button class="btn btn-mid hk-key" data-action="${a}" title="${FH.t('Boxes.Hotkeys.ChangeDesc')}">${Hotkeys.Label(config[a])}</button></td>
				<td>${custom ? `<span class="hk-reset" data-action="${a}" title="${FH.t('Boxes.Hotkeys.ResetDesc')}">↺</span>` : ''}</td>
			</tr>`);
		}

		h.push(`</tbody></table>`);
		h.push(`<div class="hk-hint">${FH.t('Boxes.Hotkeys.Hint')}</div>`);

		$('#HotkeysBody').html(h.join(''));

		$('#HotkeysBody .hk-key').on('click', function () {
			Hotkeys.StartRecording($(this));
		});
		$('#HotkeysBody .hk-reset').on('click', function () {
			let a = $(this).attr('data-action');
			Hotkeys.SetKey(a, Hotkeys.Actions[a].def);
			Hotkeys.BuildBody();
			Hotkeys.AddHints(true);
		});
	},


	StartRecording: ($btn) => {
		Hotkeys.StopRecording();
		Hotkeys.Recording = $btn.attr('data-action');
		$btn.addClass('hk-recording').text(FH.t('Boxes.Hotkeys.PressKey'));
	},


	/**
	 * @param combo new key; '' = no key; undefined = keep the old one
	 */
	StopRecording: (combo) => {
		let action = Hotkeys.Recording;
		Hotkeys.Recording = null;
		if (!action) return;

		if (combo !== undefined) {
			// one key per action: take it away from another action that had it
			if (combo) {
				let config = Hotkeys.GetConfig();
				for (let a in config) {
					if (a !== action && config[a] === combo) Hotkeys.SetKey(a, '');
				}
			}
			Hotkeys.SetKey(action, combo);
		}
		if ($('#Hotkeys').length) Hotkeys.BuildBody();
		Hotkeys.AddHints(true);
	}
};


Hotkeys.Init();
