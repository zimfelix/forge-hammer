/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: GB lists of other players. Every GB list the user opens in the game
 * (GreatBuildingsService.getOtherPlayerOverview) is kept whole, also the GBs without own FP that the investments module
 * skips. The button 👥 in the investments box shows the list of the player opened last (friend, guild member, anyone)
 * instead of the contributions: in the order of the game, with the columns of the main table, filling the box.
 * Only what the game sends anyway, nothing is requested. Not for upstream (helps sniping).
 */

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
			rows = [], log = [], keep = new Set();
		list.forEach((x, idx) => {
			let key = pid + '_' + x.entity_id,
				old = cache[key],
				level = Number(x.level) || 0,
				maxed = !x.max_progress || (!!x.maxLevel && level >= x.maxLevel),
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

		await Tracking.db.transaction('rw', Tracking.db.othergbs, Tracking.db.othergbslog, async () => {
			await Tracking.db.othergbs.bulkPut(rows);
			if (gone.length) await Tracking.db.othergbs.bulkDelete(gone);
			if (log.length) await Tracking.db.othergbslog.bulkPut(log);
		});

		// drawn only when the view shows (rule: collect always, show only what is seen)
		if (Investment.PlayerView) OpenGBs.Render();
	},


	/**
	 * Friends of the compass whose GB list was seen in the last 7 days, the others in the tooltip.
	 */
	Coverage: () => {
		let players = typeof FriendsCompass !== 'undefined' ? FriendsCompass.Load()?.players || {} : {},
			last = {},
			since = Date.now() - 7 * 864e5;
		for (let r of Object.values(OpenGBs.Cache || {})) last[r.player] = Math.max(last[r.player] || 0, r.time);
		let friends = Object.entries(players).filter(([, p]) => !p.removed && !p.pending),
			missing = friends.filter(([id]) => !(last[id] > since)).map(([, p]) => p.name).filter(Boolean);
		return { seen: friends.length - missing.length, all: friends.length, missing: missing };
	},


	/**
	 * Button 👥: the view replaces the contributions (finished GBs and table) until it is switched off.
	 */
	Toggle: () => {
		Investment.PlayerView = !Investment.PlayerView;
		OpenGBs.Render();
	},


	Render: () => {
		let $body = $('#InvestmentBody');
		if (!$body.length) return;
		$('#invest-player-toggle').toggleClass('btn-active', !!Investment.PlayerView);
		$body.toggleClass('player-view', !!Investment.PlayerView);
		if (!Investment.PlayerView) return;
		if (!OpenGBs.Cache) {
			OpenGBs.Load().then(c => c && OpenGBs.Render());
			return;
		}
		if (!$('#invest-player').length) $('#history-wrapper').after('<div id="invest-player"></div>');
		$('#invest-player').html(OpenGBs.Build());
	},


	/**
	 * GBs of the current player in the order of the game, columns like the main table:
	 * # | building | rank | invested | progress | gold | left
	 */
	Build: () => {
		let pid = OpenGBs.GetCurrent(),
			esc = FH.HTML.escapeHtml,
			t = (key, vars) => vars ? FH.helper.str.Replacer(FH.t('Boxes.Investment.OpenGBs.' + key), vars) : FH.t('Boxes.Investment.OpenGBs.' + key),
			num = n => n ? FH.HTML.Format(n) : '0',
			cover = OpenGBs.Coverage(),
			missing = cover.missing.slice(0, 25).join(', ') + (cover.missing.length > 25 ? ' …' : ''),
			rows = Object.values(OpenGBs.Cache).filter(r => pid && String(r.player) === pid).sort((a, b) => a.idx - b.idx);

		let coverHtml = `<span class="player-cover" title="${esc(cover.missing.length ? t('Missing') + '\n' + missing : t('AllSeen'))}">${t('Cover', { seen: cover.seen, all: cover.all })}</span>`;
		if (!rows.length) return `<div class="player-head"><span>${t('Empty')}</span>${coverHtml}</div>`;

		let first = rows[0],
			d = FH.Players.Dict?.[first.player],
			head = `<div class="player-head">
				${Investment.BuildCatChip(first.player)}
				${Investment.BuildPlayerCell(first.player, first.name, d?.Avatar)}
				<span class="player-time" title="${esc(t('Time'))}">${moment(first.time).format('DD.MM. HH:mm')}</span>
				${coverHtml}
			</div>`;

		let body = rows.map((r, i) => {
			let left = Math.max(r.max - r.p, 0),
				width = r.max ? r.p / r.max * 100 : 0,
				cls = (r.maxed ? ' maxed' : '') + (r.fresh ? ' fresh' : '') + (Investment.IsSpecialGB(r.gb, r.gbName) ? ' mark-blue' : ''),
				rank = r.own && r.rank ? `<img class="rank" src="${FH.extUrl}js/web/x_img/gb_p${Math.min(r.rank, 6)}.png" alt="${r.rank}">` : '',
				progress = r.maxed ? `<span class="player-max">MAX</span>` : `<div class="progbar" style="width: ${width}%"></div> ${num(r.p)} / ${num(r.max)}`;
			return `<tr class="${cls.trim()}" data-key="${esc(r.key)}">
				<td class="is-number text-center">${i + 1}</td>
				<td class="gbname-cell"><span class="gbname-wrap" title="${esc(r.gbName + (r.fresh ? '\n' + t('Fresh') : ''))}"><span class="gbname">${esc(r.gbName)}</span><span class="gblevel">(${r.level})</span></span></td>
				<td class="is-number text-center gbrank">${rank}</td>
				<td class="is-number text-center gbinvestment">${r.own ? num(r.own) : ''}</td>
				<td class="is-number progress">${progress}</td>
				<td class="is-number text-center gbgold">${r.gold ? '<span class="gold-tier"></span>' : ''}</td>
				<td class="is-number text-center gbrest">${r.maxed ? '' : num(left)}</td>
			</tr>`;
		}).join('');

		return head + `<table id="invest-player-table" class="foe-table slim">
			<thead><tr>
				<th class="is-number text-center">#</th>
				<th>${FH.t('Boxes.Investment.Overview.Building')}</th>
				<th class="is-number text-center rank-col" title="${esc(FH.t('Boxes.Investment.Overview.RankDesc'))}">${FH.t('Boxes.Investment.Overview.RankShort')}</th>
				<th class="is-number text-center inv-head">${FH.t('Boxes.Investment.Short.Invested').replace(/:$/, '')}</th>
				<th class="is-number progress-head">${FH.t('Boxes.Investment.Overview.Progress')}</th>
				<th class="is-number text-center gbgold-col"><span class="gold-tier"></span></th>
				<th class="is-number text-center">${t('Rest')}</th>
			</tr></thead>
			<tbody>${body}</tbody>
		</table>`;
	}
};
