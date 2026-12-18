/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: extends the box of the recurring quests (module recurring-quests, stays untouched) by
 *  - the way to the next quest that can still give diamonds: aborts needed, learned from the order the game offers them
 *  - an overview of the diamonds left in this age
 *  - completed tries per quest and the own hit rate
 * Only reads what the game sends and what the player does, quests are never aborted or completed from here.
 *
 * Player reports, not confirmed by InnoGames: every recurring quest gives diamonds once per age, medals take their
 * place afterwards, and the quests are offered in a fixed circle.
 */

let QuestGuide = {

	StorageKey: 'QuestGuide',
	// diamonds of one hit without the boost of the Château Frontenac
	BaseDiamonds: 20,
	Data: null,
	// recurring quests that are offered right now { id: state }, null = not known yet
	Active: null,
	Collected: null,


	/**
	 * quests: { id: { title, era, next: [ids seen after it, latest first], miss, hit, dia } }, old: tries of past ages,
	 * samples: raw rewards per state, to check the assumptions above with real data.
	 */
	Load: () => {
		if (!QuestGuide.Data) QuestGuide.Data = Object.assign({ quests: {}, old: { miss: 0, hit: 0 }, samples: {} }, JSON.parse(FH.Storage.getItem(QuestGuide.StorageKey) || '{}'));
		return QuestGuide.Data;
	},


	Save: () => FH.Storage.setItem(QuestGuide.StorageKey, JSON.stringify(QuestGuide.Load())),


	IsRecurring: (quest) => quest?.type === 'generic' && quest.id >= 900000 && quest.id < 1000000,


	RandomReward: (quest) => (quest.genericRewards || []).find(r => [].concat(r.flags || []).includes('random')),


	/**
	 * New list of offered quests. One quest gone and one new = the game's order.
	 */
	See: (list) => {
		if (!Array.isArray(list)) return;
		let data = QuestGuide.Load(),
			before = QuestGuide.Active,
			now = {};

		for (let quest of list) {
			if (!QuestGuide.IsRecurring(quest)) continue;
			now[quest.id] = quest.state || '';
			let q = data.quests[quest.id] = data.quests[quest.id] || { next: [], miss: 0, hit: 0 };
			q.title = quest.title || quest.windowTitle || q.title || '#' + quest.id;
			q.era = FH.CurrentEraID;
			if (QuestGuide.RandomReward(quest)) q.random = true;
			if (!data.samples[quest.state]) data.samples[quest.state] = { id: quest.id, rewards: quest.genericRewards || null };
		}

		if (before) {
			let gone = Object.keys(before).filter(id => !(id in now)),
				came = Object.keys(now).filter(id => !(id in before));
			if (gone.length === 1 && came.length === 1 && data.quests[gone[0]]) {
				let q = data.quests[gone[0]], id = Number(came[0]);
				q.next = [id].concat(q.next.filter(n => n !== id)).slice(0, 4);
			}
		}

		// tries of past ages only count for the hit rate
		for (let id in data.quests) {
			let q = data.quests[id];
			if (q.era === FH.CurrentEraID || id in now) continue;
			data.old.miss += q.miss;
			data.old.hit += q.hit;
			delete data.quests[id];
		}

		QuestGuide.Active = now;
		if (QuestGuide.Collected && now[QuestGuide.Collected] !== 'collectReward') QuestGuide.Collected = null;
		QuestGuide.Save();
	},


	/**
	 * The player collects a finished quest: its reward is known by now.
	 */
	Collect: (id) => {
		let quest = (FH.Main.Quests || []).find(q => q.id === id);
		if (!QuestGuide.IsRecurring(quest) || quest.state !== 'collectReward' || QuestGuide.Collected === id) return;

		let data = QuestGuide.Load(),
			q = data.quests[id],
			reward = QuestGuide.RandomReward(quest);
		if (!q || !reward) return;
		QuestGuide.Collected = id;

		if (reward.subType === 'premium') {
			q.hit = 1;
			if (reward.amount) q.dia = Number(reward.amount);
		}
		// medals without a known hit: the diamonds were won before the recording, so the tries had no chance
		else if (reward.subType === 'medals') {
			if (!q.hit) q.miss = 0;
		}
		else if (!QuestGuide.IsDone(id)) q.miss++;
		QuestGuide.Save();
	},


	IsDone: (id) => !!QuestGuide.Load().quests[id]?.hit || !!Recurring.data.Questlist[id]?.diamonds,


	/**
	 * Follows the learned order from an offered quest. Quests in the other slots are not offered twice, so they are
	 * skipped. The way ends at an unknown successor or when the circle is closed.
	 * @returns {{ path: number[], closed: boolean }}
	 */
	Follow: (start) => {
		let data = QuestGuide.Load(),
			seen = new Set([Number(start)]),
			path = [],
			current = Number(start);
		while (true) {
			let all = data.quests[current]?.next || [],
				next = all.find(n => n === Number(start) || !(n in (QuestGuide.Active || {}))),
				step = next ?? all[0];
			if (step === undefined) return { path: path, closed: false };
			if (seen.has(step)) return { path: path, closed: step === Number(start) };
			seen.add(step);
			current = step;
			// in another slot right now: the way goes on behind it, without an abort
			if (next !== undefined) path.push(step);
		}
	},


	/**
	 * Fewest aborts until each quest is offered: { id: { steps, from } }, from = the quest to abort for it.
	 */
	Ways: () => {
		let ways = {}, closed = false;
		for (let id in QuestGuide.Active || {}) ways[id] = { steps: 0 };
		for (let id in QuestGuide.Active || {}) {
			let way = QuestGuide.Follow(id);
			closed = closed || way.closed;
			way.path.forEach((n, i) => {
				if (!ways[n] || i + 1 < ways[n].steps) ways[n] = { steps: i + 1, from: Number(id) };
			});
		}
		return { ways: ways, closed: closed };
	},


	/**
	 * Diamonds of one hit: the last real one, else the base value with the quest reward boost of the own Château.
	 */
	Diamonds: () => {
		let latest = Object.values(QuestGuide.Load().quests).find(q => q.dia);
		if (latest) return latest.dia;
		let castle = Object.values(FH.Main.CityMapData || {}).find(e => e.cityentity_id === 'X_ProgressiveEra_Landmark2'),
			boost = Number(castle?.bonus?.value ?? castle?.bonuses?.[0]?.value) || 0;
		return Math.round(QuestGuide.BaseDiamonds * (1 + boost / 100));
	},


	Summary: () => {
		let data = QuestGuide.Load(),
			ids = Object.keys(data.quests).filter(id => data.quests[id].random && data.quests[id].era === FH.CurrentEraID),
			open = ids.filter(id => !QuestGuide.IsDone(id)),
			tries = { miss: data.old.miss, hit: data.old.hit },
			{ ways, closed } = QuestGuide.Ways(),
			next = open.filter(id => ways[id]).sort((a, b) => ways[a].steps - ways[b].steps)[0];
		for (let q of Object.values(data.quests)) {
			tries.miss += q.miss;
			tries.hit += q.hit;
		}
		return { all: ids.length, open: open.length, diamonds: open.length * QuestGuide.Diamonds(), each: QuestGuide.Diamonds(), tries: tries.miss + tries.hit, hits: tries.hit, ways: ways, closed: closed, next: next };
	},


	BuildSummary: (s) => {
		let esc = FH.HTML.escapeHtml,
			title = id => esc(QuestGuide.Load().quests[id]?.title || ''),
			t = (key, o) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			way;

		if (!s.open) way = t(s.closed ? 'AllDone' : 'NoneKnown', {});
		else if (!s.next) way = t('NoWay', {});
		else if (s.ways[s.next].steps === 0) way = t('Now', { quest: title(s.next) });
		else way = t('Next', { quest: title(s.next), steps: s.ways[s.next].steps, from: title(s.ways[s.next].from) });

		return `<section class="qg-summary">
			<p class="qg-way">➜ ${way}</p>
			<p title="${FH.HTML.Tooltip(t('LeftDesc', {}))}">💎 ${t('Left', { open: s.open, each: FH.HTML.Format(s.each), sum: s.open ? FH.HTML.Format(s.diamonds) : 0 })} · ${t(s.closed ? 'Circle' : 'Found', { count: s.all })}</p>
			<p title="${FH.HTML.Tooltip(t('RateDesc', {}))}">${t('Tries', { tries: s.tries, hits: s.hits })}${s.tries ? ' (' + (Math.round(s.hits / s.tries * 1000) / 10).toLocaleString(FH.t('Local')) + '%)' : ''} · ${t('Aborts', { count: FH.HTML.Format(Quests.Counter) })}</p>
		</section>`;
	},


	/**
	 * Adds the overview, the tries and the way to the finished box of the recurring quests.
	 */
	Extend: () => {
		let $table = $('#recurringTable');
		if (!$table.length) return;
		let data = QuestGuide.Load(),
			s = QuestGuide.Summary(),
			tip = key => FH.HTML.Tooltip(FH.t('Boxes.QuestGuide.' + key));

		let $note = $table.prev('div');
		$note.before(QuestGuide.BuildSummary(s)).remove();
		$table.attr('title', null).find('thead th:last-child').attr('title', FH.t('Boxes.RecurringQuests.Warning'))
			.before(`<th class="qg-num" title="${tip('TriesDesc')}">${FH.t('Boxes.QuestGuide.TriesShort')}</th><th class="qg-num" title="${tip('StepsDesc')}">➜</th>`);

		let rows = $table.find('tbody tr').toArray();
		for (let row of rows) {
			let id = $(row).find('.switchState').data('id'),
				q = data.quests[id],
				way = s.ways[id],
				steps = !way ? '?' : way.steps === 0 ? '▶' : way.steps;
			row.qgSort = (QuestGuide.IsDone(id) ? 10000 : 0) + (way ? way.steps : 5000);
			$(row).toggleClass('qg-active', way?.steps === 0).toggleClass('qg-next', String(id) === s.next)
				.find('td:last-child').before(`<td class="qg-num">${q ? (q.miss + q.hit) + '×' : ''}</td><td class="qg-num">${steps}</td>`);
		}
		$table.find('tbody').append(rows.sort((a, b) => a.qgSort - b.qgSort));
	}
};


(() => {
	let original = Recurring.BuildBox,
		init = Recurring.init;
	Recurring.BuildBox = () => {
		original();
		QuestGuide.Extend();
	};
	Recurring.init = () => {
		FH.HTML.AddCssFile('questguide');
		init();
	};
})();

FH.proxy.addRequestHandler('QuestService', 'advanceQuest', (postData) => {
	let request = [].concat(postData).find(p => p?.requestMethod === 'advanceQuest');
	if (request?.requestData?.[0] !== undefined) QuestGuide.Collect(request.requestData[0]);
});

FH.proxy.addHandler('QuestService', 'getUpdates', (data) => {
	QuestGuide.See(data.responseData);
	Recurring.RefreshGui();
});
