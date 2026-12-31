/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: GB lists of other players. Every GB list the user opens in the game
 * (GreatBuildingsService.getOtherPlayerOverview) is kept whole, also the GBs without own FP that the investments module
 * skips. While the list of a player is open, a sign in the filter bar of the investments box shows how many of his GBs
 * are still open for an investment: white = normal, blue = special (wish of the user, 20.12.2026; replaces the view 👥,
 * the points curve went to the friends compass). Only what the game sends anyway, nothing is requested. Not for upstream
 * (helps sniping).
 */

FH.HTML.AddCssFile('opengbs');

FH.proxy.addHandler('GreatBuildingsService', 'getOtherPlayerOverview', (data) => {
	if (Array.isArray(data.responseData)) OpenGBs.Save(data.responseData).catch(e => console.warn('[OpenGBs]', e));
});


let OpenGBs = {

	// latest state { player_entity: { key, player, name, gb, gbName, level, p, max, own, rank, gold, maxed, idx, time, first, fresh } }
	Cache: null,
	Loading: null,

	// last answer as it came, to check the format in the console: copy(JSON.stringify(OpenGBs.LastRaw))
	LastRaw: null,


	Load: () => {
		if (OpenGBs.Cache) return Promise.resolve(OpenGBs.Cache);
		if (typeof Tracking === 'undefined' || !Tracking.db) return Promise.resolve(null);
		return OpenGBs.Loading ||= Tracking.db.othergbs.toArray().then(rows => {
			OpenGBs.Cache = Object.fromEntries(rows.map(r => [r.key, r]));
			OpenGBs.Loading = null;
			return OpenGBs.Cache;
		});
	},


	// player whose list was opened last, the view shows this one
	GetCurrent: () => FH.Storage.getItem('OpenGBsCurrent') || null,


	/**
	 * GB list of one player: every GB is stored with its state and its place in the game's list. A GB that was not
	 * there or at MAX in the last list of this player is fresh (newly built or open again). GBs gone from the list are removed.
	 */
	Save: async (list) => {
		let pid = list[0]?.player?.player_id;
		if (!pid || pid === FH.Player.ID) return;
		OpenGBs.LastRaw = list;
		FH.Storage.setItem('OpenGBsCurrent', String(pid));
		let cache = await OpenGBs.Load();
		if (!cache) return;

		let now = Date.now(),
			before = Object.values(cache).filter(r => r.player === pid),
			known = before.length > 0,
			arc = () => { let a = Object.values(cache).find(r => r.player === pid && r.gb === 'X_FutureEra_Landmark1'); return a ? a.level + '|' + a.gold : ''; },
			arcBefore = known ? arc() : null,
			rows = [], log = [], keep = new Set();
		list.forEach((x, idx) => {
			let key = pid + '_' + x.entity_id,
				old = cache[key],
				level = Number(x.level) || 0,
				// "Warten" (fully paid, waiting for the owner to level up) counts like MAX (wish of the user, 21.12.2026)
				maxed = !x.max_progress || (!!x.maxLevel && level >= x.maxLevel) || (Number(x.current_progress) || 0) >= Number(x.max_progress),
				gold = x.currentTier ? x.currentTier.value === 'gold' : (typeof GreatBuildings !== 'undefined' && !!GreatBuildings.IsGoldTier?.(x.city_entity_id, level)),
				row = {
					key: key, player: pid, name: x.player.name, gb: x.city_entity_id, gbName: x.name,
					level: level, p: Number(x.current_progress) || 0, max: Number(x.max_progress) || 0,
					own: Number(x.forge_points) || 0, rank: Number(x.rank) || 0, gold: gold, maxed: maxed, idx: idx,
					time: now, first: old?.first || now,
					fresh: !maxed && (old ? (old.fresh && old.level === level) || old.maxed : known)
				};
			keep.add(key);
			if (!old || old.level !== level || old.maxed !== maxed) log.push({ key: key, time: now, player: pid, level: level, p: row.p, maxed: maxed });
			cache[key] = row;
			rows.push(row);
		});
		let gone = before.map(r => r.key).filter(k => !keep.has(k));
		for (let k of gone) delete cache[k];
		// column Arc of the friends compass, only if it changed
		if (arc() !== arcBefore && typeof FriendsCompass !== 'undefined' && FriendsCompass.PeekPlayers()[pid]) FriendsCompass.RefreshIfOpen();

		await Tracking.db.transaction('rw', Tracking.db.othergbs, Tracking.db.othergbslog, async () => {
			await Tracking.db.othergbs.bulkPut(rows);
			if (gone.length) await Tracking.db.othergbs.bulkDelete(gone);
			if (log.length) await Tracking.db.othergbslog.bulkPut(log);
		});

		// the sign lives in the GB calculator: right after the start no GB was opened yet, so the calculator is not there;
		// open it empty like the game would for a GB (wish of the user, 21.12.2026), the sign follows at once
		// the same way as opening a GB (autofold): unfolded, and folded again with the list
		if (typeof AutoFold !== 'undefined') {
			AutoFold.Enter('OwnPartBox');
			setTimeout(OpenGBs.Sign, 400);
		}
		// the sign follows the list that is open (rule: collect always, show only what is seen)
		OpenGBs.Sign();
	},


	/**
	 * Sign at the bottom left of the GB calculator (wish of the user, 20.12.2026: first in the filter bar of the
	 * investments, moved as the calculator is where the eyes are): while the GB list of a player is open (AutoFold.Stack),
	 * two big numbers side by side: neon blue = special GBs still open for an investment (left), bronze = normal ones
	 * (Investment.GetSpecial). Open = not MAX and nothing paid in by the user yet. A strip of its own below the body, never
	 * over the lines of the calculator. Nothing open, list closed or no calculator: no strip.
	 * Whether a place is free or pays off is only known in the GB itself, so it is not counted.
	 */
	// height of one number in the sign (px), like font-size in opengbs.css
	SignLine: 45,
	// choice in the strip (wish of the user, 20.12.2026): per category a chip that cycles bright + ◆ (special GBs apart, blue)
	// → only ◆ (only the blue number, 21.12.2026) → bright (all in one bronze number) → dark (no numbers) → bright + ◆.
	// plain = categories without ◆, blue = categories with only the special GBs
	SignCats: ['friend', 'group', 'snipe', 'unknown', 'stranger'],
	SignLetters: { friend: 'F', group: 'B', snipe: 'S', unknown: '?', stranger: '–' },
	SignSettings: () => {
		let set = Object.assign({ off: [], plain: [], blue: [] }, JSON.parse(FH.Storage.getItem('OpenGBsSign') || '{}'));
		// before 20.12.2026 one ◆ for all
		if (set.special === false) set.plain = OpenGBs.SignCats.slice();
		delete set.special;
		return set;
	},
	SignSet: (change) => {
		FH.Storage.setItem('OpenGBsSign', JSON.stringify(Object.assign(OpenGBs.SignSettings(), change)));
		OpenGBs.Sign();
	},
	SignCycle: (c) => {
		let { off, plain, blue } = OpenGBs.SignSettings(),
			without = a => a.filter(x => x !== c);
		if (off.includes(c)) OpenGBs.SignSet({ off: without(off), plain: without(plain), blue: without(blue) });
		else if (plain.includes(c)) OpenGBs.SignSet({ off: off.concat(c), plain: without(plain) });
		else if (blue.includes(c)) OpenGBs.SignSet({ blue: without(blue), plain: plain.concat(c) });
		else OpenGBs.SignSet({ blue: blue.concat(c) });
	},
	// category like the chips of the investments: compass category, without one '?', not in the compass (guild,
	// neighbours, others) '–'
	SignCat: (pid) => {
		let p = typeof FriendsCompass !== 'undefined' ? FriendsCompass.PeekPlayers()[pid] : null;
		if (!p || p.removed || p.pending) return 'stranger';
		return OpenGBs.SignLetters[p.cat] ? p.cat : 'unknown';
	},
	Sign: () => {
		let $box = $('#OwnPartBox');
		if (!$box.length) return;
		let pid = OpenGBs.GetCurrent(),
			open = typeof AutoFold !== 'undefined' && AutoFold.Stack.includes('player') && !!pid;
		if (open && !OpenGBs.Cache) { OpenGBs.Load().then(c => c && OpenGBs.Sign()); return; }
		let rows = open ? Object.values(OpenGBs.Cache).filter(r => String(r.player) === pid) : [];
		$box.toggleClass('has-gb-sign', rows.length > 0);
		if (!rows.length) { $box.children('.gb-sign').remove(); return; }

		let set = OpenGBs.SignSettings(),
			cat = OpenGBs.SignCat(pid),
			free = set.off.includes(cat) ? [] : rows.filter(r => !r.maxed && !r.own),
			special = !set.plain.includes(cat) ? free.filter(r => Investment.IsSpecialGB(r.gb, r.gbName)) : [],
			normal = set.blue.includes(cat) && !set.plain.includes(cat) ? [] : free.filter(r => !special.includes(r)),
			esc = FH.HTML.escapeHtml,
			t = (key, vars) => FH.helper.str.Replacer(FH.t('Boxes.Investment.OpenGBs.' + key), vars),
			list = a => a.sort((x, y) => x.idx - y.idx).map(r => `${r.gbName} (${r.level})`).join('\n'),
			// side by side; a 0 is not shown, only what is really open supports the eye (wish of the user, 21.12.2026)
			showBlue = !set.off.includes(cat) && !set.plain.includes(cat),
			onlyBlue = set.blue.includes(cat) && showBlue,
			// special (neon blue) left and bright, the normal ones (bronze) right and quiet (wish of the user, 21.12.2026)
			nums = (showBlue && special.length ? `<b class="sign-special" title="${esc(t('SignSpecial', { n: special.length }) + (special.length ? '\n' + list(special) : ''))}">${special.length}</b>` : '')
				+ (!set.off.includes(cat) && !onlyBlue && normal.length ? `<b class="sign-normal" title="${esc(t('SignNormal', { n: normal.length }) + '\n' + list(normal))}">${normal.length}</b>` : ''),
			chips = OpenGBs.SignCats.map(c => `<span class="inv-cat inv-cat-${c}${set.off.includes(c) ? ' off' : ''}${set.blue.includes(c) && !set.plain.includes(c) && !set.off.includes(c) ? ' only-special' : ''}${c === cat ? ' current' : ''}" data-cat="${c}" title="${esc(t('SignCat'))}">${OpenGBs.SignLetters[c]}${set.off.includes(c) || set.plain.includes(c) ? '' : '<i class="gb-sign-special">◆</i>'}</span>`).join(''),
			// no "open at <name>" any more (wish of the user, 21.12.2026): numbers left, chips right
			// does not want to be sniped (wish of the user, 31.12.2026): sign first, the numbers struck through
			stop = NoSnipe.Has(pid),
			html = (stop ? `<span class="nosnipe-sign" title="${esc(FH.t('Boxes.NoSnipe.Sign'))}"></span>` : '') + `<div class="gb-sign-nums${stop ? ' no-snipe' : ''}">${nums}</div><span class="gb-sign-cats">${chips}</span>`;
		let $sign = $box.children('.gb-sign');
		if (!$sign.length) $sign = $('<div class="gb-sign"></div>').appendTo($box);
		$sign.html(html);
		$box[0].style.setProperty('--gb-sign', OpenGBs.SignLine + 8 + 'px');
	}
};

// choice in the strip of the calculator: a chip cycles bright + ◆ → bright → dark (fork, 20.12.2026)
$(document).on('click', '#OwnPartBox > .gb-sign .inv-cat', function (e) {
	e.stopPropagation();
	OpenGBs.SignCycle(this.dataset.cat);
});
