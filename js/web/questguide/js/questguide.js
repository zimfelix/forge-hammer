/*
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - See LICENSE.md for full license details.
 *
 * Fork module: extends the box of the recurring quests (module recurring-quests, stays untouched) by
 *  - the way to the next quest that can still give diamonds: aborts needed, learned from the order the game offers them
 *  - an overview of the diamonds left in this age
 *  - completed tries per quest and the own hit rate
 *  - main and bonus quests in their fixed order, the running side quest, and which ones give diamonds
 *    (data/quests.json, built by dev/quest-data.py)
 * Only reads what the game sends and what the player does, quests are never aborted or completed from here.
 *
 * Player reports, not confirmed by InnoGames: every recurring quest gives diamonds once per age, medals take their
 * place afterwards, and the quests are offered in a fixed circle.
 */

let QuestGuide = {

	StorageKey: 'QuestGuide',
	// diamonds of one hit without the boost of the Château Frontenac
	BaseDiamonds: 20,
	// fixed chance of diamonds per completion until the quest gave them once (Fandom wiki, page Random_Reward)
	DiamondChance: 1 / 14,
	Data: null,
	// recurring quests that are offered right now { id: state }, null = not known yet
	Active: null,
	Collected: null,
	// quest collection of the wiki: { date, quests: [{ t: titles, n: name, k: kind, e: ages, d: fixed diamonds,
	// r: random rewards, l: later quests of the series with fixed diamonds, c: sources disagree, u: reward not known, y: year, a: task, w: reward as text, x: follow-up quests, i: step within kind and age (none for side quests, alternatives share one), z: stands there twice,
	// s: 0 = cannot be aborted }] }
	Wiki: null,
	Titles: {},
	Names: {},
	// other quests that are offered right now
	Others: [],
	// quests of a running event, from the game
	Events: [],
	// quests of the collection that lead to a name: { name: [quests] }
	Opened: {},
	Products: null,
	Entities: null,
	BuildingNames: null,
	GermanCache: null,
	SeenNow: null,


	/**
	 * quests: { id: { title, era, next: [ids seen after it, latest first], miss, hit, dia } }, old: tries of past ages,
	 * samples: raw rewards per state, to check the assumptions above with real data.
	 * events: event quests as the game sent them, eventAt: { wiki page of the event: number of the current quest }.
	 */
	Load: () => {
		if (!QuestGuide.Data) QuestGuide.Data = Object.assign({ quests: {}, old: { miss: 0, hit: 0 }, samples: {}, others: {}, events: {}, eventAt: {} }, JSON.parse(FH.Storage.getItem(QuestGuide.StorageKey) || '{}'));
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
	 * Boost of quest rewards (Château Frontenac): as seen on an offered quest, else the one of the own Château, else the
	 * last known one. 0 = not known, amounts are base values then.
	 */
	Boost: () => {
		let data = QuestGuide.Load(),
			castle = Object.values(FH.Main.CityMapData || {}).find(e => e.cityentity_id === 'X_ProgressiveEra_Landmark2'),
			own = 1 + (Number(castle?.bonus?.value ?? castle?.bonuses?.[0]?.value) || 0) / 100,
			seen = [];
		for (let quest of QuestGuide.Others) {
			let base = QuestGuide.FromWiki(QuestGuide.Resolve(quest)?.w).filter(c => !c.hidden);
			for (let reward of (quest.genericRewards || []).filter(r => !QuestGuide.Covered(r) && [].concat(r.flags || []).includes('boosted'))) {
				let kind = QuestGuide.Kinds[reward.subType],
					same = kind && base.find(c => c.kind === kind);
				if (same && reward.amount >= same.amount) seen.push({ amount: reward.amount, factor: reward.amount / same.amount });
			}
		}
		// the wiki can be wrong about a single quest
		let best = seen.find(s => Math.abs(s.factor - own) < 0.02) || (own === 1 && seen.sort((x, y) => y.amount - x.amount)[0]),
			factor = Math.round((best?.factor || (own > 1 ? own : data.boost) || 0) * 1000) / 1000;
		if (factor && factor !== data.boost) {
			data.boost = factor;
			QuestGuide.Save();
		}
		return factor;
	},


	/**
	 * Rewards of the wiki with the own boost: goods, coins, supplies, medals and diamonds, but no FP, blueprints, units
	 * or buildings.
	 */
	Boosted: (rewards) => {
		let factor = QuestGuide.Boost() || 1;
		return rewards.map(c => ['dia', 'coins', 'supplies', 'medals'].includes(c.kind) || (c.kind === 'other' && c.amount >= 5)
			? { ...c, amount: Math.round(c.amount * factor) } : c);
	},


	Diamonds: () => Math.round(QuestGuide.BaseDiamonds * (QuestGuide.Boost() || 1)),


	LoadWiki: async () => {
		if (QuestGuide.Wiki) return;
		QuestGuide.Wiki = { quests: [] };
		QuestGuide.Wiki = await fetch(FH.extUrl + 'js/web/questguide/data/quests.json').then(r => r.json()).catch(() => ({ quests: [], failed: true }));
		// own copy only: event quests from todofoe (dev/event-local.py), a local file that is never committed; it goes
		// before the wiki's events (wish of the user, 20.12.2026)
		let local = await fetch(FH.extUrl + 'js/web/questguide/data/event-local.json').then(r => r.ok ? r.json() : null).catch(() => null);
		if (local?.events?.length) QuestGuide.Wiki.events = (QuestGuide.Wiki.events || []).concat(local.events);
		QuestGuide.Wiki.quests.forEach((quest, i) => {
			// place in the collection: side quests stand in the order of their links
			quest.o = i;
			(QuestGuide.Names[quest.n] ||= []).push(quest);
			for (let title of quest.t) (QuestGuide.Titles[QuestGuide.Plain(title)] ||= []).push(quest);
		});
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


	Kinds: { premium: 'dia', strategy_points: 'fp', money: 'coins', supplies: 'supplies', medals: 'medals' },


	/**
	 * The one quest of the collection behind an offered or recorded quest. Main quests can be some ages behind, so the
	 * nearest age counts.
	 */
	Resolve: (quest, era = FH.CurrentEraID) => {
		let kind = QuestGuide.Kind(quest),
			found = (QuestGuide.Titles[QuestGuide.Plain(quest.title)] || QuestGuide.Titles[QuestGuide.Plain(quest.windowTitle)] || [])
				.filter(q => q.e.length && (!kind || q.k === kind) && !q.z),
			away = q => Math.min(...q.e.map(e => Math.abs(e - era) + (e > era ? 0.5 : 0)));
		// the game often names a main quest after the English page ("Der Keil zwischen den Armeen" = Keep the Armies
		// Apart), the German wiki page has another title: the match by task, kept as alias (bug, 20.12.2026)
		if (!found.length && quest.wiki) found = (QuestGuide.Names[quest.wiki] || []).filter(q => !q.z);
		if (!found.length && kind && kind !== 'side') {
			let q = QuestGuide.ByTask(quest.successConditions ? QuestGuide.Conds(quest) : quest.task, kind, era);
			if (q) found = [q];
		}
		return found.sort((a, b) => away(a) - away(b))[0];
	},


	/**
	 * Main or bonus quest of the wiki with the same task (German page), near the age; null when none or not clear.
	 */
	ByTask: (task, kind, era) => {
		let words = text => new Set(String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter(w => w.length > 3)),
			mine = words(task);
		if (mine.size < 2) return null;
		let scored = QuestGuide.Wiki.quests.filter(q => q.k === kind && !q.z && q.a && q.e.some(e => Math.abs(e - era) <= 1))
			.map(q => { let theirs = words(q.a), same = [...mine].filter(w => theirs.has(w)).length; return { q: q, score: same / Math.max(mine.size, theirs.size) }; })
			.filter(o => o.score >= 0.6).sort((a, b) => b.score - a.score || (b.q.g || 0) - (a.q.g || 0));
		// two different steps with the same score: not clear, better nothing
		if (scored[1] && scored[1].score === scored[0].score && (scored[1].q.e[0] + '/' + scored[1].q.i) !== (scored[0].q.e[0] + '/' + scored[0].q.i)
			&& (scored[1].q.a !== scored[0].q.a || scored[1].q.w !== scored[0].q.w)) return null;
		return scored[0]?.q || null;
	},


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
			skip = /event|season|rival|challenge|daily|outpost|settlement|milestone/i,
			key = q => [q.type, q.category, q.questGiver?.id].join(' '),
			named = list.filter(q => !QuestGuide.IsRecurring(q) && (q.title || q.windowTitle));
		QuestGuide.SeenNow = null;
		QuestGuide.Others = named.filter(q => !skip.test(key(q)));
		// quests of a running event, not their rival and daily challenges
		QuestGuide.Events = named.filter(q => /event/i.test(key(q)) && !/rival|challenge/i.test(key(q)));
		for (let quest of QuestGuide.Others) {
			// at: first seen, to check the expected order of the side quests later (21.12.2026)
			data.others[quest.id] ||= { title: quest.title || quest.windowTitle, type: [quest.type, quest.category].filter(Boolean).join('/'), era: FH.CurrentEraID, at: Date.now(), first: QuestGuide.Raw(quest) };
			// task and the wiki quest found for it, so a quest the wiki names otherwise stays found after it is done
			let entry = data.others[quest.id];
			// written again each time: those saved before 20.12.2026 had "&" instead of "/" for alternatives
			if (quest.successConditions?.length) entry.task = QuestGuide.Conds(quest);
			if (!entry.wiki && !QuestGuide.Find(quest).length) {
				let q = QuestGuide.Wiki?.quests?.length ? QuestGuide.Resolve(quest) : null;
				if (q) entry.wiki = q.n;
			}
		}
		// kept raw to learn how the game names and counts event quests
		for (let quest of QuestGuide.Events) {
			if (data.events[quest.id]) continue;
			data.events[quest.id] = { title: quest.title || quest.windowTitle, type: key(quest), at: Date.now(), task: QuestGuide.LiveTask(quest), first: QuestGuide.Raw(quest) };
			// the whole quest for the first 40, to learn the fields of real event quests (open since 19.12.2026)
			if (Object.values(data.events).filter(e => e.raw).length < 40) data.events[quest.id].raw = JSON.stringify(quest).slice(0, 6000);
		}
		let ids = Object.keys(data.others);
		for (let id of ids.filter(id => !data.others[id].end).slice(0, Math.max(0, ids.length - 1500))) delete data.others[id];
		ids = Object.keys(data.events);
		for (let id of ids.slice(0, Math.max(0, ids.length - 300))) delete data.events[id];
		QuestGuide.Save();
	},


	Raw: (quest) => (quest.genericRewards || []).map(r => ({ type: r.type, subType: r.subType, amount: r.amount, flags: r.flags })),


	/**
	 * A side, main or bonus quest was collected or aborted by the player.
	 */
	End: (id, end) => {
		let data = QuestGuide.Load(),
			quest = (FH.Main.Quests || []).find(q => q.id === id),
			entry = data.others[id] || data.events[id];
		if (!entry || !quest || (end === 'done' && quest.state !== 'collectReward')) return;
		// the next event quest follows the collected one; with milestones in the game they count instead (EventAt)
		let event = data.events[id] && entry.end !== 'done' && QuestGuide.EventKind(quest) === 'quest' && QuestGuide.EventDone() === null && QuestGuide.Event();
		if (event && end === 'done' && data.eventAt[event.page]) data.eventAt[event.page]++;
		entry.end = end;
		QuestGuide.SeenNow = null;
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
			later = [...new Set(wiki.flatMap(QuestGuide.Later))],
			out = { kind: wiki[0]?.k, year: wiki[0]?.y, check: wiki.some(q => q.c) };

		if (visible) return { ...out, result: 'fixed', amount: visible };
		// everything is shown by the game and there are no diamonds: the wiki cannot know better
		let open = rewards.length > 0 && shown.length === rewards.length;
		if (hidden.length && !open) return { ...out, result: 'fixed', amount: Math.round(Math.max(...hidden.map(q => q.d)) * (QuestGuide.Boost() || 1)), wiki: true };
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
		let secrets = QuestGuide.Boosted(QuestGuide.FromWiki(QuestGuide.Find(quest)[0]?.w).filter(c => c.hidden));
		return (quest.genericRewards || []).map(r => {
			if ([].concat(r.flags || []).includes('random')) return { kind: 'dice' };
			if (QuestGuide.Covered(r)) return secrets.shift() || { kind: 'secret' };
			if (r.type === 'forgepoint_package') return { kind: 'fp', amount: Number(r.subType) * (Number(r.amount) || 1) };
			if (r.type === 'blueprint') return { kind: 'bp', amount: Number(r.amount) || 1 };
			return { kind: QuestGuide.Kinds[r.subType] || 'other', amount: Number(r.amount) || 1, name: FH.Goods?.Data?.[r.subType]?.name || r.name || r.subType };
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


	/**
	 * Reward in words for the tooltip, with the own boost.
	 */
	Words: (q) => {
		let t = key => FH.t('Boxes.QuestGuide.' + key),
			name = c => c.kind === 'dice' ? '🎲' : FH.HTML.Format(c.amount) + ' ' + (c.kind === 'dia' ? '💎' : c.kind === 'other' ? FH.HTML.escapeHtml(c.name) : t('Chip_' + c.kind));
		return (QuestGuide.Boosted(QuestGuide.FromWiki(q.w)).map(c => (c.hidden ? '🔒 ' : '') + name(c)).join(' & ') || '?') + (QuestGuide.Boost() ? '' : ' (' + t('Base') + ')');
	},


	// rewards in words, as they are
	Said: (rewards) => rewards.map(c => c.kind === 'dice' ? '🎲' : c.kind === 'secret' ? '🔒?' : (c.hidden ? '🔒 ' : '') + FH.HTML.Format(c.amount) + ' '
		+ (c.kind === 'dia' ? '💎' : c.kind === 'other' ? FH.HTML.escapeHtml(c.name) : FH.t('Boxes.QuestGuide.Chip_' + c.kind))).join(' & ') || '?',


	WikiRow: (q, note) => {
		return QuestGuide.Row(q.n, QuestGuide.Chips(QuestGuide.Boosted(QuestGuide.FromWiki(q.w)), QuestGuide.Later(q)), QuestGuide.Task(q), (note || '') + ' ' + QuestGuide.Number(q) + (q.c ? ' ⚠️' : ''),
			QuestGuide.TipGrid({ name: q.n, q: q, kind: q.k, task: QuestGuide.Task(q), reward: QuestGuide.Words(q), skip: QuestGuide.Skip(q.k, q, QuestGuide.Keep(q)), note: q.c ? '⚠️ ' + FH.t('Boxes.QuestGuide.Check') : '' }));
	},


	/**
	 * Cell of the overview: reward and short task, everything else in the tooltip.
	 */
	/**
	 * o: { now, q, kind, prepare (task for the badges), reward (html), keep (diamonds possible), note }
	 */
	Cell: (name, chips, task, o = {}) => {
		let esc = FH.HTML.escapeHtml,
			tip = QuestGuide.TipGrid({ name: name, q: o.q, kind: o.kind, when: o.now ? FH.t('Boxes.QuestGuide.InNow') : '', task: task, prepare: o.prepare ?? task, reward: o.reward, skip: QuestGuide.Skip(o.kind, o.q, o.keep), note: o.note });
		return `<div class="qg-cell${o.now ? ' qg-now' : ''}" title="${QuestGuide.Tip(tip)}"><span class="qg-chips">${chips}</span><span class="qg-task">${esc(QuestGuide.Brief(task) || name)}</span><u>${QuestGuide.Number(o.q)}</u></div>`;
	},


	/**
	 * Abort or keep: 'must' = cannot be aborted (main quests, s: 0), 'keep' = diamonds possible (fixed, dice, a later
	 * quest of the series, or not known), 'skip' = can be aborted and no diamonds are known. Other rewards (FP, goods)
	 * do not count. Event quests: not known.
	 */
	Skip: (kind, q, keep) => !kind || kind === 'event' ? '' : kind === 'story' || q?.s === 0 ? 'must' : keep ? 'keep' : 'skip',


	/**
	 * Conditions of a task (" & ") that are research only, in every alternative (" / "): they have no way around
	 * (wish of the user, 20.12.2026), so the lookahead and the tooltip point them out.
	 */
	Forced: (task) => String(task || '').split(' & ').filter(part => {
		let alts = QuestGuide.Brief(part).split(' / ').filter(Boolean);
		return alts.length && alts.every(a => /erforsch|research|technolog|Tech\./i.test(a));
	}),


	/**
	 * Tooltip as a small table (wish of the user, 20.12.2026: easier to read): name on top, then label | value per line.
	 * The task one condition per line, alternatives with a thin "or", research without alternative in orange; reward bold
	 * and gold, abort in the colour of its kind.
	 */
	TipGrid: (o) => {
		let esc = FH.HTML.escapeHtml,
			t = (key, x = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), x),
			head = `<div class="qg-tg-head"><b>${esc(o.name || '')}</b>${QuestGuide.Number(o.q) ? ' ' + QuestGuide.Number(o.q) : ''}</div>`
				+ (o.kind || o.when ? `<div class="qg-tg-sub">${[o.kind ? t('Kind_' + o.kind) : '', o.when || ''].filter(Boolean).join(' · ')}</div>` : ''),
			badges = QuestGuide.Badges(o.prepare),
			buildings = QuestGuide.Buildings(o.prepare || o.task),
			forced = QuestGuide.Forced(o.task),
			rows = [],
			row = (label, value, cls = '') => rows.push(`<tr${cls ? ` class="${cls}"` : ''}><th>${label}</th><td>${value}</td></tr>`);
		if (o.task) {
			let parts = String(o.task).split(' & ').map(part => {
				let alts = QuestGuide.Brief(part).split(' / ').map(esc).join(` <span class="qg-tg-or">${esc(t('TipOr'))}</span> `);
				return forced.includes(part) ? `<span class="qg-tg-forced">🧪 ${alts} <small>(${esc(t('TipForced'))})</small></span>` : alts;
			});
			row('🎯 ' + esc(t('TipTask')), parts.join('<br>'));
		}
		if (buildings.length) row('🏠 ' + esc(t('TipBuildings')), esc(buildings.join(', ')));
		if (badges.length) row('⛏ ' + esc(t('TipPrepare')), esc(badges.join(' · ')));
		if (o.reward) row('🎁 ' + esc(t('TipReward')), `<b class="qg-tg-reward">${o.reward}</b>`);
		if (o.skip) row('', esc(t('Skip_' + o.skip)), 'qg-tg-skip-' + o.skip);
		return head + (rows.length ? `<table class="qg-tg">${rows.join('')}</table>` : '') + (o.note ? `<small>${o.note}</small>` : '');
	},


	/**
	 * What can be prepared, as short badges in the cell ("🔨4× 1h", "🧺10K📦", "👍5"), the full text in the tooltip.
	 */
	Badges: (task) => QuestGuide.Needs(task).badges,


	Needs: (task, types = ['make', 'gather', 'aid']) => {
		let esc = FH.HTML.escapeHtml,
			needs = QuestGuide.Prepare(task).filter(n => types.includes(n.type));
		if (!needs.length) return { html: '', badges: [], must: false };
		let k = x => x.replace(/^(\d+(?:[.,]\d+)?)([KM])\/(.*)\2$/, '$1/$3$2'),
			badge = n => {
				let text = n.text,
					progress = (text.match(/(\S+)\/(\S+)\s*$/) || []).slice(1).join('/');
				if (n.type === 'aid') return '👍' + (progress ? k(progress) : (text.match(/\d+/) || [''])[0]);
				if (n.type === 'gather') {
					// "30000 Münzen einsammeln 22K/30K" -> "🪙22/30K"
					let icon = /m(ü|u)nze|coins?/i.test(text) ? '🪙' : /vorr(ä|a)te|supplies/i.test(text) ? '📦' : /g(ü|u)ter|goods/i.test(text) ? '⚒' : '',
						amount = text.replace(/\S+\/\S+\s*$/, '').match(/\d{1,3}(?:[.,]\d{3})+|\d+/);
					return '🧺' + icon + (progress ? k(progress) : amount ? QuestGuide.Num(Number(amount[0].replace(/\D/g, ''))) : icon ? '' : QuestGuide.Brief(QuestGuide.Short(text)).split(/[,(]/)[0].slice(0, 10));
				}
				// production: count, short product name, duration: "🔨4× Bier 24h"
				let unit = /(\d+)\s*-?\s*(minuten|minutes?|min|stunden|stunde|hours?|h|tage?|days?|d)\b/i,
					size = text.match(unit),
					time = QuestGuide.Duration(text) || (size ? size[1] + { m: 'min', s: 'h', h: 'h', t: 'd', d: 'd' }[size[2][0].toLowerCase()] : ''),
					rest = QuestGuide.Short(text).replace(/\([^)]*\)/g, ' ').replace(/\S+\/\S+\s*$/, '').replace(new RegExp(unit.source, 'gi'), ' '),
					count = (rest.match(/(\d+)\s*(?:×|x\b|mal\b|times?\b)/i) || rest.match(/\b(\d+)\b/) || [])[1],
					words = rest.replace(/\d+\s*(?:×|x\b|mal\b|times?\b)?/gi, ' ')
						.replace(/\b(?:many|some|mehrmals|einige|an?|the|of|barrels?|in|einer?|einen?|produzier\w*|produce|fertig\w*|finish|abschlie\w*|productions?|produktion\w*|buildings?|produktionsstätten?|herstellen|from|your|previous|age|each|option|once|-)\b/gi, ' ')
						.split(/\s+/).filter(w => w.length > 2 && !/produkt|production|^-/i.test(w)),
					product = (words.pop() || '').replace(/^\p{Ll}/u, c => c.toUpperCase()).slice(0, 10);
				return '🔨' + [count && count + '×', product, time].filter(Boolean).join(' ');
			};
		// alternative: "?" after the symbol ("🔨?8h"), pale; only needed parts count as something to prepare
		let mark = n => n.alt ? badge(n).replace(/^(\p{Extended_Pictographic}\uFE0F?)/u, '$1?') : badge(n);
		return {
			html: `<span class="qg-needs">${needs.map(n => `<i class="qg-${n.type}${n.alt ? ' qg-alt' : ''}">${esc(mark(n))}</i>`).join('')}</span>`,
			badges: needs.map(mark),
			must: needs.some(n => !n.alt)
		};
	},


	/**
	 * Kind of task as symbols, for the short list of diamonds.
	 */
	TaskIcons: (task) => [
		['⚔', /erober|besitz bringen|besieg|kampf|kämpf|schlacht|armee|defeat|conquer|battle|fight|\bwin\b|army/i], ['🤝', /verhandl|negotiat/i],
		['🔭', /auskundschaft|scout/i], ['🕵', /infiltr/i], ['🧪', /erforsch|research|technolog/i], ['🪖', /rekrut|recruit|einheit|\bunits?\b/i],
		['🏗', /\bbau|errichte|build|construct/i], ['🔨', /produzier|produktion|produce|production/i], ['👍', /motivi|polier|\baid\b|motivat|polish/i],
		['🪙', /münze|coins?\b/i], ['📦', /vorräte|supplies/i], ['⚒', /güter|goods/i], ['FP', /forge|\bFP\b/i]
	].filter(([, test]) => test.test(task || '')).map(([icon]) => icon).slice(0, 3).join(''),


	/**
	 * Task of a quest from the game: the conditions of one group are alternatives (" / ", the game shows "OR"), the groups
	 * all count (" & "), as successConditionGroups says (bug 20.12.2026: everything was joined with "&").
	 * live: groups that are done are left out.
	 */
	Conds: (quest, fmt = c => c.description || '', live = false) => {
		let cs = quest.successConditions || [],
			done = c => c.maxProgress && (c.currentProgress || 0) >= c.maxProgress,
			groups = (quest.successConditionGroups || []).filter(g => g?.conditionIds?.length).map(g => g.conditionIds.map(id => cs.find(c => c.id == id)).filter(Boolean)),
			inGroup = new Set(groups.flat());
		groups = groups.concat(cs.filter(c => !inGroup.has(c)).map(c => [c]));
		return groups.filter(g => g.length && !(live && g.some(done))).map(g => g.map(fmt).join(' / ')).join(' & ');
	},


	LiveTask: (quest) => QuestGuide.Conds(quest, c => (c.description || '') + (c.maxProgress > 1 ? ` ${QuestGuide.Num(c.currentProgress || 0)}/${QuestGuide.Num(c.maxProgress)}` : ''), true),


	LiveCell: (quest) => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			row = QuestGuide.Judge(quest),
			kind = QuestGuide.Kind(quest) || row.kind,
			text = t('Is_' + row.result + (row.result === 'none' && kind === 'story' ? 'Main' : ''), { amount: row.amount || '', quest: (row.later || []).map(FH.HTML.escapeHtml).join(', ') }),
			chips = QuestGuide.FromGame(quest);
		// fixed diamonds the game covers and the reward text did not show
		if (row.result === 'fixed' && !chips.some(c => c.kind === 'dia')) chips.unshift({ kind: 'dia', amount: row.amount, hidden: true });
		let live = QuestGuide.LiveTask(quest),
			wiki = QuestGuide.Find(quest)[0];
		// the joke texts of the jester only make sense in the wiki entry
		return QuestGuide.Cell(quest.title || quest.windowTitle, QuestGuide.Chips(chips, row.later) + (row.check ? '⚠️' : ''), live, {
			now: true, q: QuestGuide.Resolve(quest), kind: kind, keep: row.result !== 'none', reward: QuestGuide.Said(chips),
			prepare: QuestGuide.Prepare(live).length ? live : quest.successConditions ? '' : wiki && QuestGuide.Task(wiki),
			note: text + (row.wiki ? ' · ' + t('FromWiki', { year: row.year || '?' }) : '') + (row.check ? ' · ' + t('Check') : '')
		});
	},


	// recorded quests have "type/category"
	Kind: (quest) => ({ story: 'story', bonus: 'bonus', normal: 'side' })[String(quest.type).split('/')[0]],


	/**
	 * Overview without scrolling: main, side and a third column for bonus quests of the age that only takes space while
	 * one of them is offered. The offered quest on top, below the next five. Quests with diamonds stand at the bottom.
	 * Event quests have a tab of their own (wish of the user, 20.12.2026), the tabs only show while an event runs.
	 */
	BuildOthers: () => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			offered = { story: [], side: [], bonus: [] },
			next = {},
			tab = QuestGuide.Tab(),
			h = [];
		QuestGuide.SeenNow = null;
		for (let quest of QuestGuide.Others) offered[QuestGuide.Kind(quest) || 'side'].push(quest);

		h.push('<section class="qg-others">');
		if (QuestGuide.Events.length) {
			h.push(`<div class="qg-tabs">${['regular', 'event'].map(key => `<button class="btn btn-slim${key === tab ? ' btn-active' : ''}" data-tab="${key}">${t('Tab_' + key, { count: QuestGuide.EventQuests().length })}</button>`).join('')}</div>`);
		}
		if (tab === 'event') return h.join('') + QuestGuide.BuildEvent() + '</section>';

		next.story = QuestGuide.Next('story', 50);
		// second column: the recurring quests instead of a forecast of the side quests, which was not accurate (wish of
		// the user, 21.12.2026). Only the offered side quest stays, marked when it must not be aborted.
		next.side = [];
		// the third column: bonus quests of the age
		next.event = offered.bonus.length ? QuestGuide.Next('bonus', 50) : [];
		let live = {
			story: offered.story.map(QuestGuide.LiveCell),
			side: offered.side.map(QuestGuide.LiveCell),
			event: offered.bonus.map(QuestGuide.LiveCell)
		};

		h.push('<div class="qg-regular">');
		if (QuestGuide.Wiki.failed) h.push(`<p>${t('NoData')}</p>`);
		// two rows of the same columns: the quests, below a line the lookahead
		let ahead = [];
		h.push('<div class="qg-columns">');
		for (let kind in next) {
			if (kind === 'event' && !live.event.length) continue;
			let shown = kind === 'event' ? 'bonus' : kind,
				{ line, position } = QuestGuide.Line(shown),
				last = line[position],
				count = shown === 'side' ? ''
					: last ? ` ${last.i}/${Math.max(...line.filter(q => q.e[0] === last.e[0]).map(q => q.i))}` : '',
				desc = shown === 'side' ? 'SideDesc' : last ? 'NextDesc' : 'NextUnknown',
				info = t(desc) + '<br>' + t('Symbols') + '<br><br>' + t('OthersDesc', { date: QuestGuide.Wiki.date || '?' });
			h.push(`<div><h4 title="${QuestGuide.Tip(info)}">${t('Next_' + shown)}${count}</h4>`);
			if (shown === 'side') {
				let recurring = QuestGuide.BuildRecurring(QuestGuide.Summary());
				h.push(offered.side.map(quest => {
					let cell = QuestGuide.LiveCell(quest);
					return QuestGuide.Judge(quest).result === 'none' ? cell : cell.replace('<span class="qg-chips">', '<b class="qg-stop">💎❗</b><span class="qg-chips">');
				}).join('') + recurring.top + '</div>');
				// below the line the tries of the age instead of a lookahead (wish of the user, 21.12.2026)
				ahead.push(recurring.below);
				continue;
			}
			// #1 = the running quest, then the next ones, up to #5 (wish of the user, 20.12.2026)
			let cells = live[kind].length ? live[kind] : [`<div class="qg-cell qg-now"><span class="qg-task">–</span></div>`];
			for (let { quest } of next[kind].slice(0, Math.max(0, 5 - cells.length))) {
				cells.push(QuestGuide.Cell(quest.n, QuestGuide.Chips(QuestGuide.Boosted(QuestGuide.FromWiki(quest.w)), QuestGuide.Later(quest)) + (quest.c ? '⚠️' : ''), QuestGuide.Task(quest), { q: quest, kind: quest.k, keep: QuestGuide.Keep(quest), reward: QuestGuide.Words(quest) }));
			}
			h.push(cells.slice(0, 5).map((c, i) => c.replace('<div class="qg-cell', `<div data-nr="#${i + 1}" class="qg-cell`)).join(''));
			h.push('</div>');
			ahead.push(QuestGuide.BuildAhead(kind, kind === 'story' ? offered.story : offered.bonus, next[kind]));
		}
		if (!live.event.length) delete next.event;
		h.push('</div>');
		if (ahead.some(Boolean)) h.push(`<div class="qg-columns qg-ahead-columns">${ahead.map(a => `<div>${a}</div>`).join('')}</div>`);
		h.push(QuestGuide.BuildGems(next, offered) + QuestGuide.BuildList() + '</div></section>');
		return h.join('');
	},


	// tab of the box: 'regular' or 'event', the event tab only while an event runs
	Tab: () => QuestGuide.Events.length && QuestGuide.Load().tab === 'event' ? 'event' : 'regular',


	/**
	 * Kind of an event quest by its type: 'counter' = milestone of the quest line ("complete 21 quests of the quest
	 * line", seen 20.12.2026: SeasonSpecial_winter_event_2026_counter), 'gift' = nothing to do (daily gift, welcome),
	 * 'quest' = a quest with a task.
	 */
	EventKind: (quest) => /counter/i.test([quest.type, quest.category].join(' ')) ? 'counter' : !(quest.successConditions || []).some(c => c.description) ? 'gift' : 'quest',


	EventQuests: () => QuestGuide.Events.filter(q => QuestGuide.EventKind(q) !== 'counter'),


	// "SeasonSpecial_winter_event_2026_rush" -> "winter_event_2026", null = no event
	EventKey: () => QuestGuide.Events.map(q => (String(q.type).match(/[a-z]+_event_\d{4}/i) || [])[0]).find(Boolean) || null,


	/**
	 * Which answers of the game name the running event (opening the event window, its quest list): the first answer
	 * per service and method is kept raw in eventSeen, to find out whether the game sends more event quests than the
	 * offered ones. Only reads, at most 5 looks per method and session, 30 methods.
	 */
	Probed: {},
	Probe: (data) => {
		let key = QuestGuide.EventKey(),
			name = data?.requestClass + '.' + data?.requestMethod;
		if (!key || /^(QuestService\.getUpdates|StartupService|StaticDataService)/.test(name)) return;
		let store = QuestGuide.Load().eventSeen ||= {};
		if (store[name] || Object.keys(store).length >= 30 || (QuestGuide.Probed[name] = (QuestGuide.Probed[name] || 0) + 1) > 5) return;
		let text = JSON.stringify(data.responseData ?? null);
		if (!text.includes(key)) return;
		store[name] = { at: Date.now(), size: text.length, sample: text.slice(0, 8000) };
		QuestGuide.Save();
	},


	/**
	 * Quests of the quest line the player has completed, from the progress of its milestone quests. null = not known
	 * (no milestone offered).
	 */
	EventDone: () => {
		let done = QuestGuide.Events.filter(q => QuestGuide.EventKind(q) === 'counter')
			.flatMap(q => (q.successConditions || []).map(c => Number(c.currentProgress) || 0));
		return done.length ? Math.max(...done) : null;
	},


	/**
	 * Number of the current event quest in the wiki list: entered by the player, else completed quests of the line + 1.
	 * An entered number moves on with the milestones (eventBase = completed quests when it was entered).
	 * @returns {{ at: number|null, auto: number|null, done: number|null }}
	 */
	EventAt: () => {
		let event = QuestGuide.Event(),
			data = QuestGuide.Load(),
			done = QuestGuide.EventDone(),
			auto = done === null ? null : done + 1;
		if (!event) return { at: null, auto: auto, done: done };
		let own = data.eventAt[event.page],
			base = (data.eventBase || {})[event.page],
			at = own ? own + (done !== null && base !== undefined ? done - base : 0) : auto;
		return { at: at ? Math.min(at, event.quests.length) : null, auto: auto, done: done };
	},


	/**
	 * Event quests from the wiki, imported by hand with dev/quest-data.py --event. Only while the game offers event
	 * quests, the last import counts.
	 */
	Event: () => {
		if (!QuestGuide.Events.length || !QuestGuide.Wiki?.events?.length) return null;
		// an event with key and end date only while the game offers quests of it and before the end (after the event it
		// must be updated by hand, dev/event-local.py)
		let offered = JSON.stringify(QuestGuide.Events.map(q => q.type || '')),
			fits = e => (!e.until || Date.now() < new Date(e.until + 'T23:59:59').getTime()) && (!e.key || offered.includes(e.key));
		return QuestGuide.Wiki.events.filter(fits).at(-1) || null;
	},


	/**
	 * The next event quests after the current one. Its number is entered by the player and counts on with every
	 * collected event quest; unknown = none, the wiki cannot tell where the player is.
	 */
	EventNext: (max) => {
		let event = QuestGuide.Event(),
			at = QuestGuide.EventAt().at;
		if (!event || !at) return [];
		return event.quests.filter(q => q.i > at).sort((a, b) => a.i - b.i).slice(0, max)
			.map((q, i) => ({ quest: { ...q, n: q.g || '#' + q.i, event: true }, steps: i + 1 }));
	},


	/**
	 * Tab of the event (wish of the user, 20.12.2026): room for the whole task and a clear lookahead.
	 *  - quest line: completed quests and the next milestone, from the milestone quests of the game
	 *  - the running quests from the game, task in full, quests with something to prepare marked
	 *  - gifts without a task in one short line
	 *  - lookahead from the wiki page of the event (dev/quest-data.py --event), position from the milestones or entered
	 * Event currencies get no boost of the Château.
	 */
	BuildEvent: () => {
		let esc = FH.HTML.escapeHtml,
			t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			event = QuestGuide.Event(),
			{ at, auto, done } = QuestGuide.EventAt(),
			data = QuestGuide.Load(),
			types = QuestGuide.AheadModes[QuestGuide.Ahead().event]?.length ? QuestGuide.AheadModes[QuestGuide.Ahead().event] : QuestGuide.AheadModes.all,
			counters = QuestGuide.Events.filter(q => QuestGuide.EventKind(q) === 'counter'),
			quests = QuestGuide.EventQuests(),
			h = ['<div class="qg-event">'];

		// quest line: 12/70 · next milestone 21: 1 key
		let all = Math.max(0, ...counters.flatMap(q => (q.successConditions || []).map(c => Number(c.maxProgress) || 0))),
			milestone = counters.map(q => ({ q: q, max: Math.max(0, ...(q.successConditions || []).map(c => Number(c.maxProgress) || 0)) }))
				.filter(m => m.max > (done || 0)).sort((a, b) => a.max - b.max)[0];
		if (done !== null) {
			h.push(`<p class="qg-ev-line" title="${QuestGuide.Tip(t('EvLineDesc'))}"><b>${t('EvLine', { done: done, all: all || event?.quests.length || '?' })}</b>`
				+ `<span class="qg-ev-bar"><span style="width:${all ? Math.round(done / all * 100) : 0}%"></span></span>`
				+ (milestone ? `<span>${t('EvMilestone', { at: milestone.max, reward: QuestGuide.Said(QuestGuide.FromGame(milestone.q)) })}</span>` : '') + '</p>');
		}

		// where the lookahead comes from
		if (event) {
			h.push(`<p class="qg-ev-source" title="${QuestGuide.Tip(t('EventDesc', { page: esc(event.page), date: event.date || '?' }))}">📖 ${esc(event.page)} · `
				+ `<label class="qg-eventnr" title="${QuestGuide.Tip(t('EventNrDesc'))}">${t('EventNr')} <input type="number" min="1" max="${event.quests.length}" value="${data.eventAt[event.page] ? at : ''}" placeholder="${auto || ''}"></label>`
				+ ` ${at ? t('EvAt', { at: at, all: event.quests.length }) : t('EvAtNone')}${auto && !data.eventAt[event.page] ? ' ' + t('EvAuto') : ''}</p>`);
		}
		else h.push(`<p class="qg-ev-source qg-ev-missing" title="${QuestGuide.Tip(t('EventNone'))}">📖 ${t('EvNoWiki')}</p>`);

		// running quests: name and reward, the whole task, what to prepare
		h.push(`<h4>${t('EvLive', { count: quests.length })}</h4>`);
		for (let quest of quests) {
			let task = QuestGuide.LiveTask(quest),
				rewards = QuestGuide.FromGame(quest),
				name = quest.title || quest.windowTitle,
				ready = quest.state === 'collectReward' || !task;
			if (QuestGuide.EventKind(quest) === 'gift' || ready) {
				h.push(`<div class="qg-ev-gift" title="${QuestGuide.Tip(QuestGuide.TipGrid({ name: name, kind: 'event', when: t('InNow'), reward: QuestGuide.Said(rewards) }))}">🎁 <b>${esc(name)}</b><span class="qg-chips">${QuestGuide.Chips(rewards)}</span>${ready ? `<em>${t('EvCollect')}</em>` : ''}</div>`);
				continue;
			}
			h.push(QuestGuide.EventRow({ name: name, task: task, chips: QuestGuide.Chips(rewards), reward: QuestGuide.Said(rewards), when: '▶', q: at ? { i: at } : null, types: types, now: true }));
		}
		if (!quests.length) h.push(`<i class="qg-ev-none">–</i>`);

		// lookahead: every next quest or only those with something to prepare
		if (event) {
			let filter = data.eventFilter === 'all' ? 'all' : 'prep',
				next = QuestGuide.EventNext(50),
				rows = next.map(({ quest: q, steps }) => ({ q: q, steps: steps, prep: QuestGuide.Needs(QuestGuide.Task(q), types).badges.length > 0 }))
					.filter(r => filter === 'all' || r.prep);
			h.push(`<h4 class="qg-ev-ahead-head" title="${QuestGuide.Tip(t('EvAheadDesc'))}">${t('Ahead', { count: rows.length })}<span class="qg-filter">`
				+ ['prep', 'all'].map(key => `<button class="btn btn-slim${key === filter ? ' btn-active' : ''}" data-evfilter="${key}">${t('EvFilter_' + key)}</button>`).join('') + '</span></h4>');
			h.push('<div class="qg-ev-ahead">');
			for (let { q, steps } of rows) {
				h.push(QuestGuide.EventRow({ name: q.n, task: QuestGuide.Task(q), chips: QuestGuide.Chips(QuestGuide.FromWiki(q.w)), reward: esc(QuestGuide.German(q.w) || '?'), when: '+' + steps, q: q, types: types }));
			}
			if (!rows.length) h.push(`<i class="qg-ev-none">${at ? t('PrepareNone') : t('EvAtNone')}</i>`);
			h.push('</div>');
		}
		h.push('</div>');
		return h.join('');
	},


	/**
	 * One event quest in two lines: when, number, reward, what to prepare; below the task as far as it fits. Quests with
	 * something to prepare are marked at the left edge.
	 */
	EventRow: (o) => {
		let esc = FH.HTML.escapeHtml,
			t = key => FH.t('Boxes.QuestGuide.' + key),
			needs = QuestGuide.Needs(o.task, o.types),
			forced = QuestGuide.Forced(o.task).length ? `<span class="qg-forced">🧪!</span>` : '',
			tip = QuestGuide.TipGrid({ name: o.name, q: o.q, kind: 'event', when: o.now ? t('InNow') : FH.helper.str.Replacer(t('In'), { steps: o.when.slice(1) }), task: o.task, prepare: o.task, reward: o.reward });
		return `<div class="qg-ev-row${needs.must || forced ? ' qg-ev-prep' : ''}${o.now ? ' qg-now' : ''}" title="${QuestGuide.Tip(tip)}">`
			+ `<div class="qg-ev-top"><b>${o.when}</b><u>${QuestGuide.Number(o.q)}</u>${forced}${needs.badges.length ? needs.html : ''}<span class="qg-chips">${o.chips}</span></div>`
			+ `<div class="qg-ev-task">${esc(QuestGuide.Brief(o.task) || o.name)}</div></div>`;
	},


	/**
	 * Parts of a task that can be prepared: productions count when they are collected, so they can be started (and
	 * left) before the quest comes, the same goes for coins, supplies and goods to gather. Aids only count during the
	 * quest, so they have to be kept.
	 * alt = only one of several alternatives (" / "), so not needed (wish of the user, 20.12.2026: shown with "?").
	 * @returns {{ type: 'make'|'gather'|'aid', text: string, alt: boolean }[]}
	 */
	Prepare: (task) => String(task || '').split(' & ').flatMap(all => all.split(' / ').map((part, i, alts) => [part, alts.length > 1])).map(([part, alt]) => {
		let aid = /motivi|polier|\baid\b|motivat|polish/i.test(part),
			make = !aid && (/produzier|\bproduce\b/i.test(part) || (/produktion|production/i.test(part) && /fertig|abschlie|schlie(ß|ss)e|finish|complete/i.test(part))),
			gather = !aid && !make && /sammel|samml|\bgather\b|\bcollect\b/i.test(part) && !/ereignis|incident|silber|silver/i.test(part);
		return (aid || make || gather) && { type: aid ? 'aid' : make ? 'make' : 'gather', text: part.trim().replace(/\.$/, ''), alt: alt };
	}).filter(Boolean),


	/**
	 * "Dreimal Bärenfell produzieren" -> "3× Bärenfell"
	 */
	Short: (text) => {
		let words = { ein: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, fünfzehn: 15, zwanzig: 20 };
		// event quests: "In a production building, finish a 15-minute production some times"
		text = text.replace(/^In (?:a production building|einer Produktionsstätte),?\s*/i, '').replace(/^finish (?:an? )?(.+?) production (\S+) times?\b/i, '$2× $1');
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
		QuestGuide.LoadEntities();
		let plain = ' ' + QuestGuide.Plain(text) + ' ',
			// the last letters differ between singular and plural
			found = [...(QuestGuide.Products || [])].filter(([name]) => plain.includes(' ' + (name.length > 6 ? name.slice(0, -2) : name))).sort((a, b) => b[0].length - a[0].length)[0];
		if (!found) return '';
		let minutes = Math.round(found[1].time / 60);
		return minutes < 60 ? minutes + 'min' : Math.round(minutes / 6) / 10 + 'h';
	},


	/**
	 * German names from the game's own building data, in the language of the game: Products (product -> { time,
	 * building }), Entities (English key from the id, "P_HighMiddleAge_Bakery" -> "bakery" -> { name, products by
	 * seconds }) and the building names to find in a task.
	 */
	LoadEntities: () => {
		if (QuestGuide.Entities) return;
		let entities = Object.values(FH.Main.CityEntities || {});
		if (!entities.length) return;
		QuestGuide.Products = new Map();
		QuestGuide.Entities = new Map();
		QuestGuide.BuildingNames = [];
		for (let entity of entities) {
			let products = {};
			for (let product of Array.isArray(entity.available_products) ? entity.available_products : []) {
				let name = QuestGuide.Plain(product.name);
				if (!product.production_time) continue;
				products[product.production_time] = product.name;
				if (entity.type === 'production' && name.length > 3) QuestGuide.Products.set(name, { time: product.production_time, building: entity.name });
			}
			let key = String(entity.id || '').split('_').pop().toLowerCase().replace(/\d+$/, '');
			if (key.length > 2 && entity.name && !QuestGuide.Entities.has(key)) QuestGuide.Entities.set(key, { name: entity.name, products: products });
			if (['production', 'residential', 'goods', 'culture', 'military'].includes(entity.type) && QuestGuide.Plain(entity.name).length > 4) QuestGuide.BuildingNames.push(entity.name);
		}
		QuestGuide.BuildingNames = [...new Set(QuestGuide.BuildingNames)];
	},


	// "Town Houses" -> the entity "..._Townhouse"
	Entity: (words) => {
		let key = String(words).toLowerCase().replace(/[^a-z]/g, '');
		return QuestGuide.Entities?.get(key) || QuestGuide.Entities?.get(key.replace(/ies$/, 'y')) || QuestGuide.Entities?.get(key.replace(/e?s$/, ''));
	},


	/**
	 * Buildings a task needs: named in the task, or making the product it names.
	 */
	Buildings: (task) => {
		QuestGuide.LoadEntities();
		if (!task || !QuestGuide.BuildingNames) return [];
		// the names are simplified once and every task answered once (21.12.2026, speed: 1.35 million calls of Plain
		// in 5 minutes, each quest update compared every task with every building again)
		let memo = QuestGuide.BuildingsMemo;
		if (!memo || memo.names !== QuestGuide.BuildingNames) {
			memo = QuestGuide.BuildingsMemo = { names: QuestGuide.BuildingNames, plain: QuestGuide.BuildingNames.map(name => [name, ' ' + QuestGuide.Plain(name) + ' ']), tasks: new Map() };
		}
		if (memo.tasks.has(task)) return memo.tasks.get(task).slice();
		let plain = ' ' + QuestGuide.Plain(task) + ' ',
			found = memo.plain.filter(([, p]) => plain.includes(p)).map(([name]) => name);
		for (let [name, product] of QuestGuide.Products) {
			if (plain.includes(' ' + (name.length > 6 ? name.slice(0, -2) : name))) found.push(product.building);
		}
		let result = [...new Set(found)].slice(0, 3);
		memo.tasks.set(task, result);
		return result.slice();
	},


	/**
	 * Task of a quest of the collection in German: as it is when the German page has one, else translated.
	 */
	Task: (q) => QuestGuide.German(q?.a),


	// diamonds possible: fixed, dice, a later quest of the series or not known
	Keep: (q) => q.d !== undefined || QuestGuide.Later(q).length > 0 || !!q.r || !!q.u,


	/**
	 * English tasks of the wiki in German: building and product names from the game's data, the remaining words from
	 * a short list. Names the game does not have stay English.
	 */
	German: (text) => {
		text = String(text || '');
		if (!/\b(?:the|and|of|from|some|times|Build|Pay|Produce|Gather|Collect|Research|Recruit|Conquer|Have|Scout|Win|Defeat|Spend|Finish|Make|Acquire|Delete|Solve|Infiltrate|Motivate|Polish|Visit|Open|Exchange|Donate)\b/.test(text)) return text;
		let cache = QuestGuide.GermanCache ||= new Map();
		QuestGuide.LoadEntities();
		if (cache.has(text)) return cache.get(text);
		let units = { min: 60, h: 3600, d: 86400 },
			out = text
				// "Bakery 5min Produce 5 cakes" -> "5-mal Kuchen produzieren"
				.replace(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?) (\d+)(min|h|d)\s+Produce\s+([^&]+?)(?=\s*&|$)/g, (all, building, n, unit, rest) => {
					let product = QuestGuide.Entity(building)?.products[n * units[unit]],
						count = (rest.match(/\b(\d+)\b/) || [])[1];
					return product ? `${count ? count + '-mal ' : ''}${product} produzieren` : all;
				})
				.replace(/\b(?:In a production building, )?finish (?:an? )?(\d+)-(minute|hour|day) production (\d+|some) times?(?: in a production building)?/gi,
					(all, n, unit, count) => `${count === 'some' ? 'mehrmals' : count + '-mal'} eine ${n}-${{ minute: 'Minuten', hour: 'Stunden', day: 'Tage' }[unit.toLowerCase()]}-Produktion fertigstellen`)
				// building names of the game
				.replace(/\b[A-Z][a-z]+(?: [A-Z][a-z]+)?\b/g, words => QuestGuide.Entity(words)?.name || words.split(' ').map(w => QuestGuide.Entity(w)?.name || w).join(' '));
		for (let [from, to] of QuestGuide.Words_de) out = out.replace(from, to);
		out = out.replace(/\s+/g, ' ').trim();
		if (QuestGuide.Entities) cache.set(text, out);
		return out;
	},


	Words_de: [
		[/\bForge Points?\b/gi, 'FP'], [/\bresidential buildings?\b/gi, 'Wohngebäude'], [/\bculture buildings?\b/gi, 'Kulturgebäude'],
		[/\bproduction buildings?\b/gi, 'Produktionsgebäude'], [/\bgoods buildings?\b/gi, 'Gütergebäude'], [/\bmilitary units?\b/gi, 'Militäreinheiten'],
		[/\bmilitary buildings?\b/gi, 'Militärgebäude'], [/\b(?:from|of) your age\b/gi, 'deines Zeitalters'], [/\bfrom the previous age\b/gi, 'des vorherigen Zeitalters'],
		[/\bwithout losing\b/gi, 'ohne Niederlage'], [/\bwithout fighting\b/gi, 'ohne Kampf'], [/\bowned by\b/gi, 'von'], [/\bof each\b/gi, 'je'],
		[/\bMake people enthusiastic\b/gi, 'Bevölkerung begeistern'], [/\bby trading\b/gi, 'durch Handel'], [/\be\.g\./gi, 'z. B.'], [/\bguild treasury\b/gi, 'Gildenschatzkammer'],
		[/\ball technologies of the\b/gi, 'alle Technologien des'], [/\bStone Age\b/g, 'Steinzeit'], [/\bBronze Age\b/g, 'Bronzezeit'], [/\bIron Age\b/g, 'Eisenzeit'],
		[/\bEarly Middle Ages?\b/g, 'Frühen Mittelalters'], [/\bHigh Middle Ages?\b/g, 'Hochmittelalters'], [/\bLate Middle Ages?\b/g, 'Spätmittelalters'], [/\bColonial Age\b/g, 'Kolonialzeit'], [/(\d+) times?\b/gi, '$1-mal'], [/\bsome times?\b/gi, 'mehrmals'],
		[/\bGather\b/gi, 'Sammle'], [/\bCollect\b/gi, 'Sammle'], [/\bPay\b/gi, 'Zahle'], [/\bSpend\b/gi, 'Verbrauche'], [/\bBuild\b/gi, 'Baue'],
		[/\bResearch\b/gi, 'Erforsche'], [/\bRecruit\b/gi, 'Rekrutiere'], [/\bConquer\b/gi, 'Erobere'], [/\bAcquire\b/gi, 'Erwirb'], [/\bScout\b/gi, 'Erkunde'],
		[/\bDefeat\b/gi, 'Besiege'], [/\bSolve\b/gi, 'Löse'], [/\bWin\b/gi, 'Gewinne'], [/\bHave\b/gi, 'Besitze'], [/\bDelete\b/gi, 'Lösche'],
		[/\bInfiltrate\b/gi, 'Infiltriere'], [/\bProduce\b/gi, 'Produziere'], [/\bDonate\b/gi, 'Spende'], [/\bExchange\b/gi, 'Tausche'], [/\bVisit\b/gi, 'Besuche'],
		[/\bOpen\b/gi, 'Öffne'], [/\bUpgrade\b/gi, 'Verbessere'], [/\bMotivate\b/gi, 'Motiviere'], [/\bPolish\b/gi, 'Poliere'],
		[/\bcoins\b/gi, 'Münzen'], [/\bsupplies\b/gi, 'Vorräte'], [/\bgoods\b/gi, 'Güter'], [/\bunits\b/gi, 'Einheiten'], [/\bunit\b/gi, 'Einheit'],
		[/\bsectors\b/gi, 'Sektoren'], [/\bsector\b/gi, 'Sektor'], [/\bprovinces\b/gi, 'Provinzen'], [/\bprovince\b/gi, 'Provinz'], [/\bbattles\b/gi, 'Kämpfe'],
		[/\bnegotiations?\b/gi, 'Verhandlung'], [/\barmy\b/gi, 'Armee'], [/\bdecorations?\b/gi, 'Dekorationen'], [/\broads?\b/gi, 'Straßen'],
		[/\btechnologies\b/gi, 'Technologien'], [/\btechnology\b/gi, 'Technologie'], [/\bitems?\b/gi, 'Gegenstände'], [/\bbuildings?\b/gi, 'Gebäude'],
		[/\bmedium-sized\b/gi, 'mittelgroße'], [/\bsmall\b/gi, 'kleine'], [/\bcomplex\b/gi, 'komplexe'], [/\bsimple\b/gi, 'einfache'], [/\bthis\b/gi, 'diese'],
		[/\bsome\b/gi, 'einige'], [/\ball\b/gi, 'alle'], [/\band\b/gi, 'und'], [/\bor\b/gi, 'oder'], [/\bfrom\b/gi, 'aus'], [/\bthe\b/gi, ''], [/\bof\b/gi, '']
	],


	// lookahead per column: off, only what can be produced or left uncollected in advance, or everything
	AheadModes: { off: [], make: ['make', 'gather'], all: ['make', 'gather', 'aid'] },


	Ahead: () => Object.assign({ story: 'make', side: 'make', event: 'all' }, QuestGuide.Load().ahead),


	/**
	 * Lookahead below the next quests of a column: the offered and the next 50 quests that need something prepared, one
	 * line each with distance, ❗ cannot be aborted / ⏭ can go, and the badges. Everything else in the tooltip.
	 */
	BuildAhead: (column, live, next) => {
		let esc = FH.HTML.escapeHtml,
			t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			types = QuestGuide.AheadModes[QuestGuide.Ahead()[column]] || [],
			rows = [],
			add = (steps, kind, title, task, words, q, keep) => {
				let needs = QuestGuide.Needs(task, types),
					// research without alternative: shown even when nothing else is to prepare (20.12.2026)
					forced = QuestGuide.Forced(task).length ? `<span class="qg-forced" title="${QuestGuide.Tip(t('TipForcedDesc'))}">🧪!</span>` : '';
				if (!needs.html && !forced) return;
				needs = { html: forced + needs.html };
				let skip = QuestGuide.Skip(kind, q, keep),
					when = steps === null ? t('InAge') : steps ? t('In', { steps: steps }) : t('InNow');
				rows.push(`<div class="qg-ahead-row" title="${QuestGuide.Tip(QuestGuide.TipGrid({ name: title, q: q, kind: kind, when: when, task: task, prepare: task, reward: words, skip: skip }))}"><b>${steps === null ? (q?.i ? '#' + q.i : '?') : steps ? '+' + steps : '▶'}</b><b>${{ must: '❗', keep: '', skip: '⏭', '': '' }[skip]}</b>${needs.html}</div>`);
			};
		if (!types.length) return '';
		for (let quest of live) {
			let kind = QuestGuide.Kind(quest) || 'side',
				task = QuestGuide.LiveTask(quest),
				rewards = QuestGuide.FromGame(quest);
			// the joke texts of the jester only make sense in the wiki entry
			if (!QuestGuide.Prepare(task).length && !quest.successConditions && QuestGuide.Find(quest)[0]) task = QuestGuide.Task(QuestGuide.Find(quest)[0]);
			add(0, kind, quest.title || quest.windowTitle, task, QuestGuide.Said(rewards), QuestGuide.Resolve(quest), QuestGuide.Judge(quest).result !== 'none');
		}
		for (let { quest: q, steps } of next) add(steps, q.k, q.n, QuestGuide.Task(q), QuestGuide.Words(q), q, QuestGuide.Keep(q));
		return `<div class="qg-ahead"><h5 title="${QuestGuide.Tip(t('AheadDesc'))}">${t('Ahead', { count: rows.length })}</h5>${rows.join('') || `<i>${t('PrepareNone')}</i>`}</div>`;
	},


	/**
	 * Settings of the box: lookahead per column.
	 */
	Settings: () => {
		let t = key => FH.t('Boxes.QuestGuide.' + key),
			ahead = QuestGuide.Ahead(),
			h = [`<div class="qg-settings"><b>${t('AheadSetting')}</b>`];
		for (let column of ['story', 'event']) {
			h.push(`<label>${t('Next_' + column)} <select data-column="${column}">${Object.keys(QuestGuide.AheadModes).map(mode => `<option value="${mode}"${ahead[column] === mode ? ' selected' : ''}>${t('Ahead_' + mode)}</option>`).join('')}</select></label>`);
		}
		h.push('</div>');
		$('#RecurringQuestsBoxSettingsBox').append(h.join('')).find('.qg-settings select').on('change', function () {
			let data = QuestGuide.Load();
			data.ahead = Object.assign(QuestGuide.Ahead(), { [this.dataset.column]: this.value });
			QuestGuide.Save();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		});
	},


	/**
	 * Quests with diamonds and when they come: offered ones, then the next main, bonus and event quests.
	 */
	BuildGems: (next, offered) => {
		let esc = FH.HTML.escapeHtml,
			t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			list = [],
			// only the diamonds stand in the row, the whole reward in the tooltip
			// dice and unknown rewards of an offered quest may give diamonds too (wish of the user, 21.12.2026)
			add = (steps, kind, title, task, rewards, later, q) => list.push({ steps: steps, kind: kind, title: title, task: task, q: q, chips: QuestGuide.Chips(rewards.filter(c => ['dia', 'dice', 'secret'].includes(c.kind)), later), words: QuestGuide.Said(rewards) });
		for (let quest of [...offered.story, ...offered.side, ...offered.bonus]) {
			let judge = QuestGuide.Judge(quest),
				rewards = QuestGuide.FromGame(quest);
			if (judge.result === 'fixed' && !rewards.some(c => c.kind === 'dia')) rewards.unshift({ kind: 'dia', amount: judge.amount, hidden: true });
			if (judge.result === 'unknown' && !rewards.some(c => ['dia', 'dice', 'secret'].includes(c.kind))) rewards.unshift({ kind: 'secret' });
			if (['fixed', 'lead', 'dice', 'unknown'].includes(judge.result)) add(0, QuestGuide.Kind(quest) || 'side', quest.title || quest.windowTitle, QuestGuide.LiveTask(quest), rewards, judge.later, QuestGuide.Resolve(quest));
		}
		for (let group in next) for (let n of next[group]) {
			let q = n.quest,
				gem = q.event ? /diamant|diamond/i.test(q.w || '') : q.d !== undefined || QuestGuide.Later(q).length;
			if (gem) add(n.steps, q.event ? 'event' : q.k, q.n, QuestGuide.Task(q), q.event ? QuestGuide.FromWiki(q.w) : QuestGuide.Boosted(QuestGuide.FromWiki(q.w)), q.event ? [] : QuestGuide.Later(q), q);
		}
		list.sort((a, b) => (a.steps ?? 999) - (b.steps ?? 999));
		if (!list.length) return '';
		let row = g => {
				let when = g.steps === null ? t('InAge') : g.steps ? t('In', { steps: g.steps }) : t('InNow');
				return `<div class="qg-gem" title="${QuestGuide.Tip(QuestGuide.TipGrid({ name: g.title, q: g.q, kind: g.kind, when: when, task: g.task, reward: g.words }))}"><b>${g.steps === null ? (g.q?.i ? '#' + g.q.i : '?') : g.steps ? '+' + g.steps : '▶'}</b><b>${t('Short_' + g.kind)}</b><span class="qg-chips">${g.chips}</span><span>${QuestGuide.TaskIcons(g.task)} ${esc(QuestGuide.Brief(g.task) || g.title)}</span></div>`;
			};
		return `<h4 class="qg-head" title="${QuestGuide.Tip(t('GemsDesc'))}">${t('Gems', { count: list.length })}</h4>${list.slice(0, 3).map(row).join('')}`
			+ (list.length > 3 ? `<details data-key="gems"><summary>${t('More', { count: list.length - 3 })}</summary>${list.slice(3).map(row).join('')}</details>` : '');
	},


	/**
	 * Quests of the collection the recording knows: Map(quest => 'now'|'done'|'aborted').
	 */
	Seen: () => {
		if (QuestGuide.SeenNow) return QuestGuide.SeenNow;
		let seen = new Map();
		for (let old of Object.values(QuestGuide.Load().others)) {
			let q = old.end && QuestGuide.Resolve(old, old.era);
			// some side quests come once in every age
			if (q && (q.e.length < 3 || old.era === FH.CurrentEraID)) seen.set(q, old.end);
		}
		for (let quest of QuestGuide.Others) {
			let q = QuestGuide.Resolve(quest);
			if (q) seen.set(q, 'now');
		}
		return QuestGuide.SeenNow = seen;
	},


	/**
	 * Main or bonus quests in their order and the index of the last one the player had: the offered one, else the last
	 * one done or aborted. It can be in an earlier age. -1 = not known, the line starts with the current age then.
	 */
	Line: (kind) => {
		if (kind === 'side') return { line: [], position: -1 };
		let seen = QuestGuide.Seen(),
			line = QuestGuide.Wiki.quests.filter(q => q.k === kind && q.i && !q.z && q.e[0] <= FH.CurrentEraID + 1).sort((a, b) => a.e[0] - b.e[0] || a.i - b.i || (b.g || 0) - (a.g || 0)),
			position = line.findLastIndex(q => seen.get(q) === 'now');
		if (position < 0) position = line.findLastIndex(q => seen.has(q));
		return { line: position < 0 ? line.filter(q => q.e[0] >= FH.CurrentEraID) : line, position: position };
	},


	/**
	 * The next main or bonus quests: { quest, steps }, steps = quests until then, null = own position not known.
	 * Alternatives depend on decisions of the player and count as one step.
	 */
	Next: (kind, max) => {
		let { line, position } = QuestGuide.Line(kind),
			step = q => q.e[0] + '/' + q.i,
			last = line[position],
			out = [];
		for (let q of line.slice(position + 1)) {
			if (last && (step(q) === step(last) || (q.e[0] === last.e[0] && q.a === last.a && q.w === last.w))) continue;
			last = q;
			out.push({ quest: q, steps: position < 0 ? null : out.length + 1 });
		}
		return out.slice(0, max);
	},


	// later quests of the series with diamonds that are still to come
	Later: (q) => (q.l || []).filter(name => !(QuestGuide.Names[name] || []).some(o => ['done', 'aborted'].includes(QuestGuide.Seen().get(o)))),


	Rank: (q) => q.d !== undefined ? 0 : QuestGuide.Later(q).length ? 1 : q.r ? 2 : 3,


	// step within its age
	Number: (q) => q?.i ? '#' + q.i : '',


	/**
	 * All quests of the current age from the wiki. Done and aborted ones are known since the recording started.
	 */
	BuildList: () => {
		let t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			seen = QuestGuide.Seen(),
			rank = QuestGuide.Rank,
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
		for (let q of views[active]) h.push(QuestGuide.WikiRow(q, t('Kind_' + q.k) + ({ done: ' ✓', now: ' ▶', aborted: ' ✕' }[seen.get(q)] || '')));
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
		// the event lookahead takes the height down to the bottom of the box (wish of the user, 20.12.2026)
		let $ahead = $body.find('.qg-ev-ahead');
		if ($ahead.length) $ahead.css('max-height', Math.max(120, $body[0].getBoundingClientRect().bottom - $ahead[0].getBoundingClientRect().top - 6) + 'px');
		// the long table of the recurring quests folds, their way and overview stay visible
		let $table = $body.find('#recurringTable');
		if ($table.length && !$table.parent('details').length) $table.wrap('<details class="qg-fold" data-key="recurring"></details>').before(`<summary>${FH.t('Boxes.RecurringQuests.Title')}</summary>`);
		$body.find('details[data-key]').each(function () {
			this.open = !!QuestGuide.Opened[this.dataset.key];
		}).on('toggle', function () {
			QuestGuide.Opened[this.dataset.key] = this.open;
		});
		$body.find('.qg-eventnr input').on('change', function () {
			let event = QuestGuide.Event(),
				data = QuestGuide.Load(),
				at = Math.round(Number(this.value));
			if (!event) return;
			data.eventBase ||= {};
			if (at > 0) {
				data.eventAt[event.page] = Math.min(at, event.quests.length);
				// moves on with the milestones of the game
				if (QuestGuide.EventDone() !== null) data.eventBase[event.page] = QuestGuide.EventDone();
				else delete data.eventBase[event.page];
			}
			else {
				delete data.eventAt[event.page];
				delete data.eventBase[event.page];
			}
			QuestGuide.Save();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		});
		// tabs regular | event: the event tab hides everything else of the box
		$body.toggleClass('qg-tab-event', QuestGuide.Tab() === 'event');
		$body.find('.qg-tabs button').on('click', function () {
			QuestGuide.Load().tab = this.dataset.tab;
			QuestGuide.Save();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		});
		$body.find('[data-evfilter]').on('click', function () {
			QuestGuide.Load().eventFilter = this.dataset.evfilter;
			QuestGuide.Save();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		});
		$body.find('.qg-filter button[data-filter]').on('click', function () {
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
			age = { miss: 0, hit: 0 },
			{ ways, closed } = QuestGuide.Ways(),
			next = open.filter(id => ways[id]).sort((a, b) => ways[a].steps - ways[b].steps)[0];
		for (let q of Object.values(data.quests)) {
			tries.miss += q.miss;
			tries.hit += q.hit;
			if (q.era === FH.CurrentEraID) {
				age.miss += q.miss;
				age.hit += q.hit;
			}
		}
		return { ageTries: age.miss + age.hit, ageHits: age.hit, all: ids.length, open: open.length, diamonds: open.length * QuestGuide.Diamonds(), each: QuestGuide.Diamonds(), tries: tries.miss + tries.hit, hits: tries.hit, ways: ways, closed: closed, next: next };
	},


	/**
	 * Column of the recurring quests (21.12.2026), short lines that wrap instead of being cut, details in the tooltip:
	 * top = way and diamonds left, below = the age with its tries and the aborts left today. The age counts on its own,
	 * because every age has its own recurring quests.
	 */
	BuildRecurring: (s) => {
		let esc = FH.HTML.escapeHtml,
			title = id => QuestGuide.Load().quests[id]?.title || '',
			t = (key, o = {}) => FH.helper.str.Replacer(FH.t('Boxes.QuestGuide.' + key), o),
			// the chance is fixed, so the own rate of a few tries is not shown as one (wish of the user, 21.12.2026)
			rate = (QuestGuide.DiamondChance * 100).toLocaleString(FH.t('Local'), { maximumFractionDigits: 1 }),
			line = (icon, text, tip) => `<div class="qg-cell qg-info" title="${QuestGuide.Tip(tip || text)}"><b>${icon}</b><span>${esc(text)}</span></div>`,
			way = !s.open ? t(s.closed ? 'AllDone' : 'NoneKnown') : !s.next ? t('NoWay') : s.ways[s.next].steps === 0 ? t('Now', { quest: title(s.next) })
				: t('Next', { quest: title(s.next), steps: s.ways[s.next].steps, from: title(s.ways[s.next].from) }),
			wayShort = !s.open || !s.next ? way : s.ways[s.next].steps === 0 ? '▶ ' + title(s.next) : `${s.ways[s.next].steps}× → ${title(s.next)}`;
		return {
			top: line('➜', wayShort, way)
				+ line('💎', t('LeftShort', { sum: s.open ? FH.HTML.Format(s.diamonds) : 0, open: s.open, all: s.all }),
					t('Left', { open: s.open, each: FH.HTML.Format(s.each), sum: s.open ? FH.HTML.Format(s.diamonds) : 0 }) + ' · ' + t(s.closed ? 'Circle' : 'Found', { count: s.all }) + '<br><br>' + t('LeftDesc')),
			below: `<div class="qg-ahead"><h5 title="${QuestGuide.Tip(t('AgeDesc'))}">${esc(FH.t('Eras.' + FH.CurrentEraID))}</h5>`
				+ line('🎲', t('Tries', { rate: rate, tries: s.ageTries, hits: s.ageHits }),
					t('RateDesc', { rate: rate }) + '<br>' + t('TriesAll', { tries: s.tries, hits: s.hits }))
				+ line('⏭', t('Aborts', { count: FH.HTML.Format(Quests.Counter) })) + '</div>'
		};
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

		// the overview stands in the column next to the main quests (21.12.2026)
		$table.prev('div').remove();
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
		init = Recurring.init,
		settings = Recurring.ShowSettingsButton;
	Recurring.ShowSettingsButton = () => {
		settings();
		QuestGuide.Settings();
	};
	Recurring.BuildBox = () => {
		original();
		QuestGuide.Extend();
		QuestGuide.ShowOthers();
		QuestGuide.Tooltips();
	};
	// speed (20.12.2026, rule "collect always, show on demand"): every getUpdates refreshed twice (upstream handler and
	// the one of the fork), also with the box folded. Folded = only out of date, unfolding draws once; calls in the same
	// tick become one. The data are collected by the handlers either way.
	let dirty = false, timer = null, watched = null;
	Recurring.RefreshGui = () => {
		let box = document.getElementById('RecurringQuestsBox');
		if (box && box !== watched) {
			watched = box;
			new MutationObserver(() => { if (dirty && !box.classList.contains('closed')) Recurring.RefreshGui(); })
				.observe(box, { attributes: true, attributeFilter: ['class'] });
		}
		if (box?.classList.contains('closed')) { dirty = true; return; }
		if (timer) return;
		timer = setTimeout(() => {
			timer = null;
			dirty = false;
			refresh();
			QuestGuide.ShowOthers();
			QuestGuide.Tooltips();
		}, 0);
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

// answers that name the running event, to learn what the game sends about it
FH.proxy.addHandler('all', 'all', (data) => QuestGuide.Probe(data));
