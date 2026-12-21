/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: default layout per box. Adds a button to the header of every box: save the current
 * position and size as the box's default, or restore that default later (e.g. after the game window
 * changed its width and the boxes moved). Works on the boxes from outside, the box code stays untouched.
 */

let BoxLayout = {

	StorageKey: 'BoxLayoutDefaults',
	OpenKey: 'BoxLayoutOpen',
	OpenersKey: 'BoxLayoutOpeners',
	Skip: ['menu_box'],
	LastMenuClick: null,


	Init: () => {
		BoxLayout.Repair();
		BoxLayout.AddButtons(document);

		new MutationObserver(mutations => {
			for (let m of mutations) {
				// boxes are only added at the top (body, #game_body: _helper Box, customTooltip): contents of a box (rows,
				// tooltips) are not searched through, same result (speed, 21.12.2026: every table drawn was searched)
				if (m.target !== document.body && m.target.id !== 'game_body') continue;
				for (let node of m.addedNodes) {
					if (node.nodeType === 1) {
						BoxLayout.AddButtons(node);
						BoxLayout.LearnOpener(node);
					}
				}
			}
		}).observe(document.body, { childList: true, subtree: true });

		// which menu button opens which box: learnt from the user's own clicks (a box appearing right after a menu click)
		document.addEventListener('click', (e) => {
			let btn = e.target.closest?.('.hud-btn[data-slug]');
			if (btn && e.isTrusted) BoxLayout.LastMenuClick = { slug: btn.getAttribute('data-slug'), time: Date.now() };
		}, true);

		// remember the open boxes when the game tab goes away, reopen them after the next start
		window.addEventListener('pagehide', BoxLayout.RememberOpen);
		window.addEventListener('beforeunload', BoxLayout.RememberOpen);
		BoxLayout.ReopenLast();

		// close the menu on a click elsewhere
		$(document).on('pointerdown', (e) => {
			if (!$(e.target).closest('.box-layout-menu, .window-layout').length) $('.box-layout-menu').remove();
		});
	},


	/**
	 * Puts the layout button in front of the header buttons of every box inside root.
	 */
	AddButtons: (root) => {
		let boxes = $(root).is('.window-box') ? $(root) : $(root).find('.window-box');

		boxes.each(function () {
			let id = this.id,
				$buttons = $('#' + id + 'Buttons');
			if (!id || BoxLayout.Skip.includes(id) || !$buttons.length || $buttons.children('.window-layout').length) return;

			let $btn = $('<span />')
				.addClass('window-layout')
				.attr('title', FH.t('Boxes.BoxLayout.Button'))
				.text('⊞')
				// the header starts dragging on pointerdown, the button must not
				.on('pointerdown', e => e.stopPropagation())
				.on('click', (e) => {
					e.stopPropagation();
					BoxLayout.ToggleMenu(id, $btn);
				});

			$buttons.prepend($btn);
		});
	},


	ToggleMenu: (id, $btn) => {
		let open = $('.box-layout-menu').attr('data-box') === id;
		$('.box-layout-menu').remove();
		if (open) return;

		let saved = BoxLayout.Load()[id];
		let $menu = $(`<div class="box-layout-menu" data-box="${id}">
			<div class="box-layout-item" data-action="save">${FH.t('Boxes.BoxLayout.Save')}</div>
			<div class="box-layout-item${saved ? '' : ' disabled'}" data-action="restore">${FH.t('Boxes.BoxLayout.Restore')}${saved ? ` <small>${saved.w}×${saved.h}</small>` : ''}</div>
		</div>`);

		let r = $btn[0].getBoundingClientRect();
		$menu.css({ top: r.bottom + 4, left: Math.max(r.right - 200, 4) });
		$('body').append($menu);

		$menu.on('click', '.box-layout-item:not(.disabled)', function () {
			let action = $(this).attr('data-action');
			if (action === 'save') BoxLayout.Save(id);
			else BoxLayout.Restore(id);
			$menu.remove();
		});
	},


	Load: () => JSON.parse(FH.Storage.getItem(BoxLayout.StorageKey) || '{}') || {},


	/**
	 * Stores the box's current screen position (pixels from top left) and size as its default.
	 * Always the unfolded size (bug of 19.12.2026: a folded box was stored with its header height only and then could
	 * not be unfolded any more): folded, the size of the open box is taken from the box itself or its stored size.
	 */
	Save: (id) => {
		let el = document.getElementById(id);
		if (!el) return;

		let all = BoxLayout.Load(),
			size = $(el).hasClass('closed') ? BoxLayout.OpenSize(el, id, all[id]) : { w: Math.round($(el).width()), h: Math.round($(el).height()) };
		all[id] = {
			left: el.offsetLeft,
			top: el.offsetTop,
			w: size.w,
			h: size.h
		};
		FH.Storage.setItem(BoxLayout.StorageKey, JSON.stringify(all));
		BoxLayout.Flash(el);
	},


	/**
	 * Sizes saved from a folded box (before 19.12.2026): the height of the header only. Taken out, so the box opens with
	 * its normal size again; the position stays.
	 */
	Repair: () => {
		let all = BoxLayout.Load(), changed = false;
		for (let id in all) {
			if (!(all[id].h < BoxLayout.MinHeight)) continue;
			delete all[id].h;
			changed = true;
			let size = (FH.Storage.getItem(id + 'Size') || '').split('|');
			if (size.length === 2 && Number(size[1]) < BoxLayout.MinHeight) FH.Storage.removeItem(id + 'Size');
		}
		if (changed) FH.Storage.setItem(BoxLayout.StorageKey, JSON.stringify(all));
	},


	// lower than this is the header of a folded box, never a size to open with
	MinHeight: 60,


	/**
	 * Size of a folded box when open: its own height in the style, else the size the box stores, else the old default.
	 */
	OpenSize: (el, id, old) => {
		let stored = (FH.Storage.getItem(id + 'Size') || '').split('|').map(Number),
			w = parseFloat(el.style.width) || stored[0] || old?.w || Math.round($(el).width()),
			h = [parseFloat(el.style.height), stored[1], old?.h].find(v => v >= BoxLayout.MinHeight);
		return { w: Math.round(w), h: h ? Math.round(h) : undefined };
	},


	/**
	 * Moves the box back to its default and stores that as its current position and size,
	 * so the box opens there again next time.
	 */
	Restore: (id) => {
		let el = document.getElementById(id),
			d = BoxLayout.Load()[id];
		if (!el || !d) return;

		// keep it on screen if the window is smaller now
		// a height saved folded (before 19.12.2026, or none known) keeps the current height
		let w = Math.min(d.w, window.innerWidth),
			h = d.h >= BoxLayout.MinHeight ? Math.min(d.h, window.innerHeight - 10) : BoxLayout.OpenSize(el, id).h;
		if (h) {
			if (!$(el).hasClass('closed')) $(el).width(w).height(h);
			FH.Storage.setItem(id + 'Size', w + '|' + h);
		}
		else if (!$(el).hasClass('closed')) $(el).width(w);

		let left = Math.min(Math.max(d.left, 0), Math.max(window.innerWidth - $(el).outerWidth(), 0)),
			top = Math.min(Math.max(d.top, 0), Math.max(window.innerHeight - 60, 0));

		// SetBoxPosition only works on boxes positioned via --x/--y (the drag code); a box that was never moved has none yet
		if (!el.style.getPropertyValue('--x')) el.style.setProperty('--x', '0px');
		FH.HTML.SetBoxPosition(el, id, left, top);
		BoxLayout.Flash(el);
	},


	LearnOpener: (node) => {
		let click = BoxLayout.LastMenuClick;
		if (!click || Date.now() - click.time > 2000) return;
		let boxes = $(node).is('.window-box') ? $(node) : $(node).find('.window-box');
		boxes.each(function () {
			if (!this.id || BoxLayout.Skip.includes(this.id) || !BoxLayout.LastMenuClick) return;
			// only the first box after a click belongs to it
			BoxLayout.LastMenuClick = null;
			let openers = JSON.parse(FH.Storage.getItem(BoxLayout.OpenersKey) || '{}') || {};
			if (openers[this.id] === click.slug) return;
			openers[this.id] = click.slug;
			FH.Storage.setItem(BoxLayout.OpenersKey, JSON.stringify(openers));
		});
	},


	RememberOpen: () => {
		let open = [];
		$('.window-box').each(function () {
			if (!this.id || BoxLayout.Skip.includes(this.id) || $(this).hasClass('hk-hidden') || !$(this).is(':visible')) return;
			open.push({ id: this.id, closed: $(this).hasClass('closed') });
		});
		FH.Storage.setItem(BoxLayout.OpenKey, JSON.stringify(open));
	},


	/**
	 * After the start: click the learnt menu button of every box that was open last time (as the user would),
	 * then collapse it again if it was collapsed. Without a learnt button (e.g. a box that stayed open since this
	 * feature exists) the menu button whose slug matches the box id (case ignored) is used, else the box stays closed.
	 */
	ReopenLast: () => {
		let open = JSON.parse(FH.Storage.getItem(BoxLayout.OpenKey) || '[]') || [],
			openers = JSON.parse(FH.Storage.getItem(BoxLayout.OpenersKey) || '{}') || {},
			todo = open.filter(b => b.id);
		if (!todo.length) return;

		// the game (and with it the menu) can take a while to load: wait up to 5 minutes for the menu buttons
		let tries = 0;
		let timer = setInterval(() => {
			if (++tries > 600) return clearInterval(timer);
			if (!$('.hud-btn[data-slug]').length) return;
			clearInterval(timer);

			// a slug matching the box id wins over a learnt one (a learnt one can be wrong: a box that just happened to
			// appear after a click); each button only once, a second click would close the box again (toggle)
			let slugs = $('.hud-btn[data-slug]').map(function () { return $(this).attr('data-slug'); }).get(),
				used = {};
			todo.forEach(b => b.slug = slugs.find(s => s.toLowerCase() === b.id.toLowerCase()) || openers[b.id]);
			todo = todo.filter(b => b.slug && !used[b.slug] && (used[b.slug] = true));
			console.log('[BoxLayout] reopen after start:', todo.map(b => b.id + ' via ' + b.slug).join(', '));

			// a moment for the rest of the menu and auto-opened boxes
			setTimeout(() => todo.forEach((b, i) => setTimeout(() => {
				if ($('#' + b.id).length) return; // already open (e.g. autostart)
				let $btn = $('#' + b.slug + '-Btn');
				if (!$btn.length) return console.log('[BoxLayout] menu button missing:', b.slug);
				($btn.children('span').first().length ? $btn.children('span').first() : $btn).trigger('click');
				if (b.closed) setTimeout(() => {
					let $box = $('#' + b.id);
					if ($box.hasClass('open')) $box.find('.window-minimize').first().trigger('click');
				}, 1200);
			}, i * 400)), 2000);
		}, 500);
	},


	Flash: (el) => {
		$(el).addClass('box-layout-flash');
		setTimeout(() => $(el).removeClass('box-layout-flash'), 600);
	}
};


$(() => {
	FH.HTML.AddCssFile('boxlayout');
	BoxLayout.Init();
});
