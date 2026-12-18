/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: extends the box of the recurring quests (module recurring-quests, stays untouched) by
 *  - the way to the next quest that can still give diamonds: aborts needed, learned from the order the game offers them
 *  - an overview of the diamonds left in this age
 *  - completed tries per quest and the own hit rate
 *  - side, main and bonus quests: which ones give diamonds (data/quests.json, built by dev/quest-data.py)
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
	// quest collection of the wiki: { date, quests: [{ t: titles, n: name, k: kind, e: ages, d: fixed diamonds,
	// r: random rewards, l: later quests of the series with fixed diamonds, c: sources disagree, u: reward not known, y: year, a: task, w: reward as text, x: follow-up quests, i: position within kind and age, s: 0 = cannot be aborted }] }
	Wiki: null,
	Titles: {},
	Names: {},
	// other quests that are offered right now
	Others: [],
	Opened: {},
	Products: null,
	Counts: null,


	/**
	 * quests: { id: { title, era, next: [ids seen after it, latest first], miss, hit, dia } }, old: tries of past ages,
	 * samples: raw rewards per state, to check the assumptions above with real data.
	 */
	Load: () => {
		if (!QuestGuide.Data) QuestGuide.Data = Object.assign({ quests: {}, old: { miss: 0, hit: 0 }, samples: {}, others: {} }, JSON.parse(FH.Storage.getItem(QuestGuide.StorageKey) || '{}'));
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


	LoadWiki: async () => {
		if (QuestGuide.Wiki) return;
		QuestGuide.Wiki = { quests: [] };
		QuestGuide.Wiki = await fetch(FH.extUrl + 'js/web/questguide/data/quests.json').then(r => r.json()).catch(() => ({ quests: [], failed: true }));
		for (let quest of QuestGuide.Wiki.quests) {
			(QuestGuide.Names[quest.n] ||= []).push(quest);
			for (let title of quest.t) (QuestGuide.Titles[QuestGuide.Plain(title)] ||= []).push(quest);
		}
		QuestGuide.MarkTwins();
		Recurring.RefreshGui();
	},


	/**
	 * Pages without a link between the editions stand twice in the collection. Same kind, age and reward, and only one
	 * candidate on each side: the English one is hidden in the lists (z), it still counts when a title is looked up.
	 */
	MarkTwins: () => {
		let groups = {};
		for (let q of QuestGuide.Wiki.quests) {
			if (q.t.length !== 1 || !q.w || !q.e.length) continue;
			let key = [q.k, q.e[0], QuestGuide.FromWiki(q.w).map(c => c.kind + (c.amount || '') + !!c.hidden).sort()].join('|'),
				group = groups[key] ||= { de: [], en: [] };
			group[q.g ? 'de' : 'en'].push(q);
		}
		for (let group of Object.values(groups)) {
			if (group.de.length === 1 && group.en.length === 1) group.en[0].z = 1;
		}
	},


	Plain: (title) => String(title || '').toLowerCase().replace(/\([^)]*\)\s*$/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(),


	/**
	 * Same title in several ages: the current age counts, else all of them.
	 */
	Find: (quest) => {
		let found = QuestGuide.Titles[QuestGuide.Plain(quest.title)] || QuestGuide.Titles[QuestGuide.Plain(quest.windowTitle)] || [],
			now = found.filter(q => q.e.includes(FH.CurrentEraID));
		return now.length ? now : found;
	},


	/**
	 * Side, main and bonus quests. Keeps the raw reward when a quest is seen first and when it is collected:
	 * shows whether the wiki is right and whether a random reward is known in advance.
	 */
	SeeOthers: (list) => {
		if (!Array.isArray(list)) return;
		let data = QuestGuide.Load(),
			skip = /event|season|rival|challenge|daily|outpost|settlement|milestone/i;
		QuestGuide.Others = list.filter(q => !QuestGuide.IsRecurring(q) && (q.title || q.windowTitle) && !skip.test([q.type, q.category, q.questGiver?.id].join(' ')));
		for (let quest of QuestGuide.Others) {
			data.others[quest.id] ||= { title: quest.title || quest.windowTitle, type: [quest.type, quest.category].filter(Boolean).join('/'), era: FH.CurrentEraID, first: QuestGuide.Raw(quest) };
		}
		let ids = Object.keys(data.others);
		for (let id of ids.filter(id => !data.others[id].end).slice(0, Math.max(0, ids.length - 1500))) delete data.others[id];
		QuestGuide.Save();
	},


	Raw: (quest) => (quest.genericRewards || []).map(r => ({ type: r.type, subType: r.subType, amount: r.amount, flags: r.flags })),


	/**
	 * A side, main or bonus quest was collected or aborted by the player.
	 */
	End: (id, end) => {
		let quest = (FH.Main.Quests || []).find(q => q.id === id),
			entry = QuestGuide.Load().others[id];
		if (!entry || !quest || (end === 'done' && quest.state !== 'collectReward')) return;
		entry.end = end;
		if (end === 'done') entry.last = QuestGuide.Raw(quest);
		QuestGuide.Save();
	},


	/**
	 * The game does not tell what is in it: { type: "", subType: "", flags: ["random"|"hidden", "boosted"] }.
	 * Visible rewards have flags too ("boosted").
	 */
	Covered: (reward) => !reward.subType || [].concat(reward.flags || []).some(f => f === 'random' || f === 'hidden'),


	/**
	 * What the quest can give. The game comes first, the wiki adds hidden rewards and later quests of a series.
	 * @returns {{ result: 'fixed'|'lead'|'dice'|'none'|'unknown' }}
	 */
	Judge: (quest) => {
		let rewards = quest.genericRewards || [],
			shown = rewards.filter(r => !QuestGuide.Covered(r)),
			dice = rewards.filter(r => [].concat(r.flags || []).includes('random')).length,
			wiki = QuestGuide.Find(quest),
			visible = shown.filter(r => r.subType === 'premium').reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
			hidden = wiki.filter(q => q.d !== undefined),
			later = [...new Set(wiki.flatMap(q => q.l || []))],
			out = { kind: wiki[0]?.k, year: wiki[0]?.y, check: wiki.some(q => q.c) };

		if (visible) return { ...out, result: 'fixed', amount: visible };
		// everything is shown by the game and there are no diamonds: the wiki cannot know better
		let open = rewards.length > 0 && shown.length === rewards.length;
		if (hidden.length && !open) return { ...out, result: 'fixed', amount: Math.max(...hidden.map(q => q.d)), wiki: true };
		if (hidden.length) out.check = true;
		if (later.length) return { ...out, result: 'lead', later: later };
		if (dice || (!open && wiki.some(q => q.r))) return { ...out, result: 'dice' };
		if (!wiki.length || (!open && wiki.some(q => q.u))) return { ...out, result: 'unknown' };
		return { ...out, result: 'none' };
	},


	/**
	 * Reward as short labels: [{ kind: 'dia'|'fp'|'bp'|'coins'|'supplies'|'medals'|'dice'|'other'|'secret', amount, name, hidden }]
	 */
	FromWiki: (text) => {
		let kinds = [
				['dia', /diamond|diamant/i], ['fp', /forge[ -]?p(oin|un)/i], ['bp', /blaupause|blueprint/i],
				['coins', /m(ü|u)nze|coins?\b/i], ['supplies', /vorr(ä|a)te|supplies/i], ['medals', /medail|medals?/i]
			],
			out = [];
		for (let part of String(text || '').split(' & ')) {
			if (!part.trim()) continue;
			for (let i = (part.match(/🎲/gu) || []).length; i > 0; i--) out.push({ kind: 'dice' });
			let plain = part.replace(/🎲|🔒/gu, '').replace(/\([^)]*\)/g, '').trim();
			if (!plain) continue;
			let number = plain.match(/\d{1,3}(?:[.,  ]\d{3})+|\d+/),
				amount = number ? Number(number[0].replace(/\D/g, '')) : 1,
				kind = (kinds.find(k => k[1].test(plain)) || ['other'])[0];
			if (kind === 'fp' && /pa(ket|ck)/i.test(plain)) amount *= /gro(ß|ss)|large/i.test(plain) ? 10 : /mittel|medium/i.test(plain) ? 5 : 2;
			out.push({ kind: kind, amount: amount, name: plain.replace(number?.[0] || '', '').trim(), hidden: part.includes('🔒') });
		}
		return out;
	},


	/**
	 * Same for an offered quest: the game first, covered rewards from the wiki.
	 */
	FromGame: (quest) => {
		let names = { premium: 'dia', strategy_points: 'fp', money: 'coins', supplies: 'supplies', medals: 'medals' },
			secrets = QuestGuide.FromWiki(QuestGuide.Find(quest)[0]?.w).filter(c => c.hidden);
		return (quest.genericRewards || []).map(r => {
			if ([].concat(r.flags || []).includes('random')) return { kind: 'dice' };
			if (QuestGuide.Covered(r)) return secrets.shift() || { kind: 'secret' };
			if (r.type === 'forgepoint_package') return { kind: 'fp', amount: Number(r.subType) * (Number(r.amount) || 1) };
			if (r.type === 'blueprint') return { kind: 'bp', amount: Number(r.amount) || 1 };
			return { kind: names[r.subType] || 'other', amount: Number(r.amount) || 1, name: FH.Goods?.Data?.[r.subType]?.name || r.name || r.subType };
		});
	},


	Icons: { dia: '💎', fp: ' FP', bp: '📘', coins: '🪙', supplies: '📦', medals: '🏅' },


	// 1.600 -> 1,6K
	Num: (n) => {
		let round = (x, unit) => (x < 10 ? Math.round(x * 10) / 10 : Math.round(x)).toLocaleString(FH.t('Local')) + unit;
		return n >= 1e6 ? round(n / 1e6, 'M') : n >= 1000 ? round(n / 1000, 'K') : String(n);
	},


	/**
	 * Task in as few characters as possible, the full one stands in the tooltip.
	 */
	Brief: (task) => [
		[/\d{1,3}(?:[.,]\d{3})+/g, n => QuestGuide.Num(Number(n.replace(/\D/g, '')))],
		[/\s*(?:des|der|from the|of the)\s+(?:Frühen Mittelalters|Hohen Mittelalters|Späten Mittelalters|Eisenzeit|Bronzezeit|Kolonialzeit|Industriezeitalters|Jahrhundertwende|\p{L}+ Middle Ages?)/giu, ''],
		[/\s*in deinen Besitz bringen/gi, ' erobern'], [/auskundschaften/gi, '🔭'], [/\bscout\b/gi, '🔭'],
		[/(?:ein)?sammeln/gi, 'sammeln'], [/bezahlen/gi, 'zahlen'], [/errichten/gi, 'bauen'],
		[/Provinz(?:en)?\b|\bprovinces?\b/gi, 'Prov.'], [/Sektor(?:en)?\b|\bsectors?\b/gi, 'Sekt.'],
		[/Forge-Punkte?n?|Forge Points?/gi, 'FP'], [/\s*Münzen|\s*\bcoins\b/gi, '🪙'], [/\s*Vorräte|\s*\bsupplies\b/gi, '📦'],
		[/Dekorationen/gi, 'Deko'], [/Wohngebäude/gi, 'Wohngeb.'], [/Gütergebäude/gi, 'Güterg.'], [/kulturelles Gebäude/gi, 'Kulturgeb.'], [/Technologien?/gi, 'Tech.'],
		[/\b(?:zwei)\b/gi, '2'], [/\bdrei\b/gi, '3'], [/\bvier\b/gi, '4'], [/\boder\b|\bor\b/gi, '/'], [/\.(?=\s*(?:&|$))/g, ''], [/^Die (?=\p{L})/u, '']
	].reduce((text, [from, to]) => text.replace(from, to), String(task || '')).replace(/Prov(?=\s*(?:&|$))/g, 'Prov.').trim(),


	// for title="": the browser decodes the attribute once, bootstrap shows the rest as HTML
	Tip: (html) => String(html).replace(/&/g, '&amp;').replace(/"/g, '&quot;'),


	Tooltips: () => {
		let $box = $('#RecurringQuestsBoxBody');
		if (!$box.length) return;
		FH.HTML.clearTooltips();
		$box.find('.qg-others [title], .qg-summary [title], th.qg-num[title]').tooltip({ html: true, container: FH.HTML.tooltipHost($box) });
	},


	Chips: (rewards, later) => {
		let t = key => FH.t('Boxes.QuestGuide.Chip_' + key),
			first = c => ['dia', 'dice'].includes(c.kind) ? 0 : 1,
			h = rewards.slice().sort((a, b) => first(a) - first(b)).map(c => {
				if (c.kind === 'dice') return `<i class="qg-dia" title="${QuestGuide.Tip(t('diceDesc'))}">🎲7%💎</i>`;
				if (c.kind === 'secret') return `<i title="${QuestGuide.Tip(t('secretDesc'))}">🔒?</i>`;
				let full = c.kind === 'other' ? c.name : c.kind === 'dia' ? '💎' : t(c.kind),
					name = QuestGuide.Icons[c.kind] || ' ' + FH.HTML.escapeHtml(c.name);
				return `<i class="qg-${c.kind}" title="${QuestGuide.Tip(FH.HTML.Format(c.amount) + ' ' + FH.HTML.escapeHtml(full))}">${c.hidden ? '🔒' : ''}${QuestGuide.Num(c.amount)}${name}</i>`;
			});
		if (later?.length) h.push(`<i class="qg-dia" title="${QuestGuide.Tip(FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.Is_lead'), { quest: later.map(FH.HTML.escapeHtml).join(', ') }))}">➜💎</i>`);
		return h.join('') || '<i>?</i>';
	},


	/**
	 * One quest: title and reward in one line, the task small below.
	 */
	Row: (title, chips, task, note, tooltip) => {
		let esc = FH.HTML.escapeHtml;
		return `<div class="qg-row" title="${QuestGuide.Tip(tooltip || '')}"><span class="qg-title">${esc(title)}${note ? ` <small>${note}</small>` : ''}</span><span class="qg-chips">${chips}</span>${task ? `<span class="qg-task">${esc(task)}</span>` : ''}</div>`;
	},


	WikiRow: (q, note) => {
		let esc = FH.HTML.escapeHtml;
		return QuestGuide.Row(q.n, QuestGuide.Chips(QuestGuide.FromWiki(q.w), q.l), q.a, (note || '') + ' ' + QuestGuide.Number(q) + (q.c ? ' ⚠️' : ''), `<b>${esc(q.n)}</b><br>${esc(q.a || '')}<br>➜ ${esc(q.w || '?')}${q.c ? '<br>⚠️ ' + FH.t('Boxes.QuestGuide.Check') : ''}`);
	},


	/**
	 * Cell of the overview: reward and short task, everything else in the tooltip.
	 */
	Cell: (name, chips, task, info, now, q) => {
		let esc = FH.HTML.escapeHtml;
		return `<div class="qg-cell${now ? ' qg-now' : ''}"${!now && q?.k === 'side' ? ` data-e="${q.e[0]}" data-i="${q.i}"` : ''} title="${QuestGuide.Tip(`<b>${esc(name)}</b>${task ? '<br>' + esc(task) : ''}${info ? '<br>' + info : ''}`)}"><span class="qg-chips">${chips}<u>${QuestGuide.Number(q)}</u></span><span class="qg-task">${esc(QuestGuide.Brief(task) || name)}</span></div>`;
	},


	LiveTask: (quest) => (quest.successConditions || []).filter(c => !c.maxProgress || (c.currentProgress || 0) < c.maxProgress)
		.map(c => (c.description || '') + (c.maxProgress > 1 ? ` ${QuestGuide.Num(c.currentProgress || 0)}/${QuestGuide.Num(c.maxProgress)}` : '')).join(' & '),


	LiveCell: (quest) => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			row = QuestGuide.Judge(quest),
			kind = QuestGuide.Kind(quest) || row.kind,
			text = t('Is_' + row.result + (row.result === 'none' && kind === 'story' ? 'Main' : ''), { amount: row.amount || '', quest: (row.later || []).map(FH.HTML.escapeHtml).join(', ') }),
			chips = QuestGuide.FromGame(quest);
		// fixed diamonds the game covers and the reward text did not show
		if (row.result === 'fixed' && !chips.some(c => c.kind === 'dia')) chips.unshift({ kind: 'dia', amount: row.amount, hidden: true });
		return QuestGuide.Cell(quest.title || quest.windowTitle, QuestGuide.Chips(chips, row.later) + (row.check ? '⚠️' : ''), QuestGuide.LiveTask(quest),
			text + (row.wiki ? ' · ' + t('FromWiki', { year: row.year || '?' }) : '') + (row.check ? ' · ' + t('Check') : ''), true, QuestGuide.Find(quest).find(q => q.e[0] === FH.CurrentEraID));
	},


	Kind: (quest) => ({ story: 'story', bonus: 'bonus', normal: 'side' })[quest.type],


	/**
	 * Overview without scrolling: one column per kind, the offered quest on top, the next five below.
	 */
	BuildOthers: () => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			over = QuestGuide.States().over,
			offered = { story: [], side: [], bonus: [] },
			next = {},
			h = [];
		for (let quest of QuestGuide.Others) offered[QuestGuide.Kind(quest) || 'side'].push(quest);
		for (let kind of ['story', 'side']) next[kind] = QuestGuide.Next(kind, over, 50);
		if (offered.bonus.length) next.bonus = QuestGuide.Next('bonus', over, 50);

		h.push('<section class="qg-others">');
		if (QuestGuide.Wiki.failed) h.push(`<p>${t('NoData')}</p>`);
		h.push('<div class="qg-columns">');
		for (let kind in next) {
			let unknown = next[kind][0]?.steps === null,
				line = QuestGuide.Line(kind),
				last = line[QuestGuide.Position(kind, line)],
				total = line.filter(q => q.e[0] === (last?.e[0] || FH.CurrentEraID)).length,
				info = t(unknown ? 'SideDesc' : 'NextDesc') + (kind === 'side' ? '<br>' + t('ClickDesc') : '') + '<br>' + t('Symbols') + '<br><br>' + t('OthersDesc', { date: QuestGuide.Wiki.date || '?' });
			h.push(`<div><h4 title="${QuestGuide.Tip(info)}">${t('Next_' + kind)}${total ? ` ${last?.i || '?'}/${total}` : ''}${QuestGuide.Load().pos?.[kind] ? ` <a class="qg-reset" data-kind="${kind}">↺</a>` : ''}</h4>`);
			h.push(offered[kind].map(QuestGuide.LiveCell).join('') || `<div class="qg-cell qg-now"><span class="qg-task">–</span></div>`);
			for (let { quest } of next[kind].slice(0, 5)) h.push(QuestGuide.Cell(quest.n, QuestGuide.Chips(QuestGuide.FromWiki(quest.w), quest.l) + (quest.c ? '⚠️' : ''), quest.a, '➜ ' + FH.HTML.escapeHtml(quest.w || '?'), false, quest));
			h.push('</div>');
		}
		h.push('</div>' + QuestGuide.BuildPrepare(next) + QuestGuide.BuildList() + '</section>');
		return h.join('');
	},


	/**
	 * Parts of a task that can be prepared: productions count when they are collected, so they can be started (and
	 * left) before the quest comes, the same goes for coins, supplies and goods to gather. Aids only count during the
	 * quest, so they have to be kept.
	 * @returns {{ type: 'make'|'gather'|'aid', text: string }[]}
	 */
	Prepare: (task) => String(task || '').split(/ & | \/ /).map(part => {
		let aid = /motivi|polier|\baid\b|motivat|polish/i.test(part),
			make = !aid && (/produzier|\bproduce\b/i.test(part) || (/produktion|production/i.test(part) && /fertig|abschlie|schlie(ß|ss)e|finish|complete/i.test(part))),
			gather = !aid && !make && /sammel|\bgather\b|\bcollect\b/i.test(part) && !/ereignis|incident|silber|silver/i.test(part);
		return (aid || make || gather) && { type: aid ? 'aid' : make ? 'make' : 'gather', text: part.trim().replace(/\.$/, '') };
	}).filter(Boolean),


	/**
	 * "Dreimal Bärenfell produzieren" -> "3× Bärenfell"
	 */
	Short: (text) => {
		let words = { ein: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, fünfzehn: 15, zwanzig: 20 };
		return text.replace(/^(\p{L}+)mal\s+/iu, (all, word) => words[word.toLowerCase()] ? words[word.toLowerCase()] + '× ' : all)
			.replace(/^(\d+)[- ]?mal\s+/i, '$1× ')
			.replace(/^(.*?)\s*\bproduce\s+(.*?)\s+(\d+) times?\b/i, '$3× $2 ($1)').replace(/ \(\)/, '')
			.replace(/\s+(produzieren|fertigstellen|abschließen|(ein)?sammeln)(?=[\s.]|$)/i, '').replace(/\b(gather|collect)\s+/i, '')
			.replace(/\s+in (einer Produktionsstätte|Produktionsstätten|a production building)\b/i, '')
			.trim();
	},


	/**
	 * Production time of the product named in a task, from the building data of the game. '' = not found or given in the task.
	 */
	Duration: (text) => {
		if (/\d\s*-?\s*(min|stunde|hour|h\b|tag|day)|minuten|stunden/i.test(text)) return '';
		if (!QuestGuide.Products) {
			QuestGuide.Products = new Map();
			for (let entity of Object.values(FH.Main.CityEntities || {})) {
				if (entity.type !== 'production' || !Array.isArray(entity.available_products)) continue;
				for (let product of entity.available_products) {
					let name = QuestGuide.Plain(product.name);
					if (name.length > 3 && product.production_time) QuestGuide.Products.set(name, product.production_time);
				}
			}
			if (!QuestGuide.Products.size) QuestGuide.Products = null;
		}
		let plain = ' ' + QuestGuide.Plain(text) + ' ',
			// the last letters differ between singular and plural
			found = [...(QuestGuide.Products || [])].filter(([name]) => plain.includes(' ' + (name.length > 6 ? name.slice(0, -2) : name))).sort((a, b) => b[0].length - a[0].length)[0];
		if (!found) return '';
		let minutes = Math.round(found[1] / 60);
		return minutes < 60 ? minutes + 'min' : Math.round(minutes / 6) / 10 + 'h';
	},


	/**
	 * Productions and aids within the offered and the next 50 main and side quests.
	 */
	BuildPrepare: (next) => {
		let esc = FH.HTML.escapeHtml,
			t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			list = [],
			add = (steps, kind, title, task, chips, q, keep) => {
				let needs = QuestGuide.Prepare(task);
				if (needs.length) list.push({ steps: steps, kind: kind, title: title, needs: needs, chips: chips, q: q, skip: kind === 'story' || q?.s === 0 ? 'must' : keep ? 'keep' : 'skip' });
			};

		for (let quest of QuestGuide.Others) {
			let wiki = QuestGuide.Find(quest)[0],
				live = QuestGuide.LiveTask(quest);
			// the joke texts of the jester only make sense in the wiki entry
			add(0, QuestGuide.Kind(quest) || 'side', quest.title || quest.windowTitle, QuestGuide.Prepare(live).length ? live : quest.successConditions ? '' : wiki?.a, QuestGuide.Chips(QuestGuide.FromGame(quest)), QuestGuide.Find(quest).find(q => q.e[0] === FH.CurrentEraID), QuestGuide.Judge(quest).result !== 'none');
		}
		for (let kind in next) for (let n of next[kind]) add(n.steps, kind, n.quest.n, n.quest.a, QuestGuide.Chips(QuestGuide.FromWiki(n.quest.w), n.quest.l), n.quest, n.quest.d !== undefined || n.quest.l || n.quest.r || n.quest.u);
		list.sort((a, b) => (a.steps ?? 999) - (b.steps ?? 999));

		let rows = list.map(row => {
			let needs = row.needs.map(n => {
				let time = n.type === 'make' ? QuestGuide.Duration(n.text) : '';
				return `<span class="qg-${n.type}">${{ make: '🔨', gather: '🧺', aid: '👍' }[n.type]}${esc(QuestGuide.Brief(n.type === 'aid' ? n.text : QuestGuide.Short(n.text)))}${time ? ` <b>${time}</b>` : ''}</span>`;
			}).join(' ');
			let number = QuestGuide.Number(row.q),
				when = row.steps === null ? t('InAge') : row.steps ? t('In', { steps: row.steps }) : t('InNow');
			return `<tr title="${QuestGuide.Tip(`<b>${esc(row.title)}</b> · ${t('Kind_' + row.kind)} ${number} · ${when} · ${t('Skip_' + row.skip)}<br>${row.needs.map(n => esc(n.text)).join('<br>')}`)}"><td>${row.steps === null ? number : row.steps ? '+' + row.steps : '▶'}</td><td>${t('Short_' + row.kind)}</td><td>${{ must: '❗', keep: '', skip: '⏭' }[row.skip]}</td><td>${needs}</td><td><span class="qg-chips">${row.chips}</span></td></tr>`;
		});
		let table = part => `<table class="qg-prepare">${part.join('')}</table>`;
		return `<h4 class="qg-head" title="${QuestGuide.Tip(t('PrepareDesc'))}">${t('Prepare')}</h4>`
			+ (rows.length ? table(rows.slice(0, 6)) : `<p>${t('PrepareNone')}</p>`)
			+ (rows.length > 6 ? `<details data-key="prepare"><summary>${t('More', { count: rows.length - 6 })}</summary>${table(rows.slice(6))}</details>` : '');
	},


	/**
	 * Which quests of the wiki are done, aborted or offered, as far as the recording knows.
	 */
	States: () => {
		let titles = list => new Set(list.map(o => QuestGuide.Plain(o.title || o.windowTitle))),
			past = Object.values(QuestGuide.Load().others).filter(o => o.era === FH.CurrentEraID),
			sets = { done: titles(past.filter(o => o.end === 'done')), aborted: titles(past.filter(o => o.end === 'aborted')), now: titles(QuestGuide.Others) },
			has = (key, q) => q.t.some(title => sets[key].has(QuestGuide.Plain(title)));
		return { has: has, over: q => has('done', q) || has('now', q) || has('aborted', q) };
	},


	/**
	 * Numbered quests of one kind in the current and the next age, in the order of the wiki.
	 */
	Line: (kind) => QuestGuide.Wiki.quests.filter(q => q.k === kind && q.i && [FH.CurrentEraID, FH.CurrentEraID + 1].includes(q.e[0])).sort((a, b) => a.e[0] - b.e[0] || a.i - b.i),


	/**
	 * Index in the line of the last quest the player had: offered, done or aborted since the recording, or clicked
	 * as done by hand (Pos). -1 = not known.
	 */
	Position: (kind, line) => {
		let { has } = QuestGuide.States(),
			pos = QuestGuide.Load().pos?.[kind],
			last = -1;
		line.forEach((q, i) => {
			if (has('now', q) || has('done', q) || has('aborted', q) || (pos && pos.e === q.e[0] && pos.i === q.i)) last = i;
		});
		return last;
	},


	/**
	 * The next quests of one kind: { quest, steps }, steps = quests until then, null = own position not known.
	 * A forecast: research, the map and decisions of the player change which quests really come.
	 */
	Next: (kind, skip, max) => {
		let line = QuestGuide.Line(kind),
			position = QuestGuide.Position(kind, line);
		return line.map((q, i) => ({ quest: q, steps: position < 0 ? null : i - position })).filter((n, i) => i > position && !skip(n.quest)).slice(0, max);
	},


	/**
	 * Number over all ages: "#90", for quests without a place in the order ''.
	 */
	Number: (q) => {
		if (!q?.i) return '';
		if (!QuestGuide.Counts) {
			QuestGuide.Counts = {};
			for (let o of QuestGuide.Wiki.quests) if (o.i) (QuestGuide.Counts[o.k] ||= [])[o.e[0]] = Math.max(QuestGuide.Counts[o.k][o.e[0]] || 0, o.i);
		}
		return '#' + (QuestGuide.Counts[q.k].slice(0, q.e[0]).reduce((sum, n) => sum + (n || 0), 0) + q.i);
	},


	/**
	 * All quests of the current age from the wiki. Done and aborted ones are known since the recording started.
	 */
	BuildList: () => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			{ has } = QuestGuide.States(),
			rank = q => q.d !== undefined ? 0 : q.l ? 1 : q.r ? 2 : 3,
			quests = QuestGuide.Wiki.quests.filter(q => ['side', 'story', 'bonus'].includes(q.k) && !q.z && q.e.includes(FH.CurrentEraID)).sort((a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n)),
			views = {
				diamonds: quests.filter(q => rank(q) < 2),
				dice: quests.filter(q => q.r),
				side: quests.filter(q => q.k === 'side'),
				all: quests
			},
			active = views[QuestGuide.Load().filter] ? QuestGuide.Load().filter : 'diamonds',
			h = [];

		if (!quests.length) return '';
		h.push(`<details data-key="list"><summary>${t('List', { count: quests.length })}</summary><div class="qg-filter">`);
		for (let key in views) h.push(`<button class="btn btn-slim${key === active ? ' btn-active' : ''}" data-filter="${key}">${t('Filter_' + key)} (${views[key].length})</button>`);
		h.push('</div>');
		for (let q of views[active]) h.push(QuestGuide.WikiRow(q, t('Kind_' + q.k) + (has('done', q) ? ' ✓' : has('now', q) ? ' ▶' : has('aborted', q) ? ' ✕' : '')));
		h.push('</details>');
		return h.join('');
	},


	/**
	 * Puts the other quests on top of the box, also while there are no recurring quests.
	 */
	ShowOthers: () => {
		let $body = $('#RecurringQuestsBoxBody');
		if (!$body.length || !QuestGuide.Wiki) return;
		$body.find('.qg-others').remove();
		$body.find('.important-overlay').removeClass('important-overlay').addClass('qg-empty');
		$body.prepend(QuestGuide.BuildOthers());
		// the long table of the recurring quests folds, their way and overview stay visible
		let $table = $body.find('#recurringTable');
		if ($table.length && !$table.parent('details').length) $table.wrap('<details class="qg-fold" data-key="recurring"></details>').before(`<summary>${FH.t('Boxes.RecurringQuests.Title')}</summary>`);
		$body.find('details[data-key]').each(function () {
			this.open = !!QuestGuide.Opened[this.dataset.key];
		}).on('toggle', function () {
			QuestGuide.Opened[this.dataset.key] = this.open;
		});
		// a click on a later side quest: the player had it already, the forecast goes on behind it
		let setPos = (kind, pos) => {
			let data = QuestGuide.Load();
			data.pos = Object.assign({}, data.pos, { [kind]: pos });
			QuestGuide.Save();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		};
		$body.find('.qg-cell[data-i]').on('click', function () {
			setPos('side', { e: Number(this.dataset.e), i: Number(this.dataset.i) });
		});
		$body.find('.qg-reset').on('click', function () {
			setPos(this.dataset.kind, undefined);
		});
		$body.find('.qg-filter button').on('click', function () {
			QuestGuide.Load().filter = this.dataset.filter;
			QuestGuide.Save();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		});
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
			<p title="${QuestGuide.Tip(t('LeftDesc', {}))}">💎 ${t('Left', { open: s.open, each: FH.HTML.Format(s.each), sum: s.open ? FH.HTML.Format(s.diamonds) : 0 })} · ${t(s.closed ? 'Circle' : 'Found', { count: s.all })}</p>
			<p title="${QuestGuide.Tip(t('RateDesc', {}))}">${t('Tries', { tries: s.tries, hits: s.hits })}${s.tries ? ' (' + (Math.round(s.hits / s.tries * 1000) / 10).toLocaleString(FH.t('Local')) + '%)' : ''} · ${t('Aborts', { count: FH.HTML.Format(Quests.Counter) })}</p>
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
			tip = key => QuestGuide.Tip(FH.t('Boxes.QuestGuide.' + key));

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
		refresh = Recurring.RefreshGui,
		init = Recurring.init;
	Recurring.BuildBox = () => {
		original();
		QuestGuide.Extend();
		QuestGuide.ShowOthers();
		QuestGuide.Tooltips();
	};
	Recurring.RefreshGui = () => {
		refresh();
		QuestGuide.ShowOthers();
		QuestGuide.Tooltips();
	};
	Recurring.init = () => {
		FH.HTML.AddCssFile('questguide');
		init();
		QuestGuide.LoadWiki();
	};
})();

FH.proxy.addRequestHandler('QuestService', 'advanceQuest', (postData) => {
	let request = [].concat(postData).find(p => p?.requestMethod === 'advanceQuest');
	if (request?.requestData?.[0] === undefined) return;
	QuestGuide.Collect(request.requestData[0]);
	QuestGuide.End(request.requestData[0], 'done');
});

FH.proxy.addRequestHandler('QuestService', 'abortQuest', (postData) => {
	let request = [].concat(postData).find(p => p?.requestMethod === 'abortQuest');
	if (request?.requestData?.[0] !== undefined) QuestGuide.End(request.requestData[0], 'aborted');
});

FH.proxy.addHandler('QuestService', 'getUpdates', (data) => {
	QuestGuide.See(data.responseData);
	QuestGuide.SeeOthers(data.responseData);
	Recurring.RefreshGui();
});
