/*
 * Copyright (C) 2026 FoE-Helper team - All Rights Reserved
 * Copyright (C) 2026 Forge Hammer
 * Licensed under AGPL - see LICENSE.md for details.
 */

// LG Investitionen
FH.proxy.addHandler('GreatBuildingsService', (data) => {

	if(typeof data['requestMethod'] === 'undefined') {
		return;
	}

	if (data['requestMethod'] !== 'getContributions') {
		Investment.RequestBlockTime = +FH.Main.getCurrentDate();
	}

	if (data['requestMethod'] === 'getContributions') {
		if(!data['responseData'] ){
			return;
		}

		Investment.Data = data['responseData'];
		Investment.SavePositions(Investment.Data);

		Investment.SeeList(Investment.Data).then(() => Investment.UpdateData(Investment.Data, true)).then(() => {
			Investment.RefreshLook();
			if (Settings.GetSetting('ShowInvestments') && (+FH.Main.getCurrentDate() - Investment.RequestBlockTime) > 2000) {
				Investment.BuildBox(true);
			}
		});
	}
});

// My GBs tab: my own GB progress since the last visit + live contributor capture
FH.proxy.addHandler('StartupService', 'getData', async (data) => {
	Investment.VisitTime = FH.Main.getCurrentDate();
	// GB names + the srcLinks icon list load asynchronously => wait for both,
	// otherwise the table shows code names and the change icon has no image
	await FH.ExistenceConfirmed('Main.CityEntities||srcLinks.FileList');
	Investment.CheckProgress(data.responseData);
});

// Owner donations to own GBs => keep the snapshot in sync so they aren't flagged next load
FH.proxy.addHandler('CityMapService', 'updateEntity', (data) => {
	Investment.UpdateSnapshotEntities(data?.responseData);
	Investment.StashOwnGB(data?.responseData);
});

// Contributor rankings of my own GBs (on open or contribute) => capture for the per-player breakdown
FH.proxy.addHandler('GreatBuildingsService', 'all', (data, postData) => {
	if (data.requestMethod !== 'getConstruction' && data.requestMethod !== 'contributeForgePoints') return;
	let Rankings = data.requestMethod === 'getConstruction' ? data.responseData?.rankings : data.responseData;
	Investment.CaptureContributors(Rankings, postData);
});

// GB of another player opened or FP paid there: its changes are seen (the calculator data is set a moment later)
FH.proxy.addHandler('GreatBuildingsService', 'all', (data) => {
	if (data.requestMethod !== 'getConstruction' && data.requestMethod !== 'contributeForgePoints') return;
	setTimeout(() => Investment.SeeGB(FH.Main.CurrentGB), 100);
});

let Investment = {
	Data: null,
	Einsatz: 0,
	Ertrag: 0,
	Medals: 0,
	HiddenElements: 0,
	RequestBlockTime: 0,

	// My GBs tab: progress of my own Great Buildings since the last visit
	ProgressList: [],
	ProgressTotal: 0,
	VisitTime: 0,
	LastOwnGBEntity: null,


	BuildBox: (event, activeTab)=> {
		Investment.ProgressTotal = 0; // Reset total progress when clicking on the icon
		Investment.RefreshChangeBar();
		let firstOpen = $('#Investment').length === 0;

		if (firstOpen) {
			FH.HTML.Box({
				id: 'Investment',
				title: FH.t('Boxes.Investment.Title'),
				auto_close: true,
				dragdrop: true,
				resize: true,
				minimize: true,
				settings: Investment.ShowInvestmentSettings
			});

			FH.HTML.AddCssFile('investment');
			Investment.BuildTabs(activeTab === 'mygbs' ? 2 : 1);

			// "New" only lasts until the box is closed or folded
			Investment.OnlyChanged = false;
			$('#Investment').on('click', '.window-minimize', () => {
				if (!Investment.OnlyChanged || $('#Investment').hasClass('open')) return;
				Investment.OnlyChanged = false;
				Investment.Show();
			});
		}
		else if(!event || activeTab === 'mygbs') {
			FH.HTML.CloseOpenBox('Investment');
			return;
		}

		Investment.Show();
		Investment.ShowMyGBs();
	},


	/**
	 * Builds the tab skeleton (Contributions + My GBs) inside the box body once.
	 */
	BuildTabs: (activeTab) => {
		let h = [];
		h.push('<div class="tabs investment-tabs">');
		h.push('<ul class="horizontal dark-bg">');
		h.push(`<li class="tab-contributions"><a href="#invest-contributions">${FH.t('Boxes.Investment.Tabs.Contributions')}</a></li>`);
		h.push(`<li class="tab-mygbs"><a href="#invest-mygbs">${FH.t('Boxes.Investment.Tabs.MyGBs')}</a></li>`);
		h.push(`<li class="tab-stats"><a href="#invest-stats">${FH.t('Boxes.InvestStats.Tab')}</a></li>`);
		h.push('</ul>');
		h.push('<div id="invest-contributions"></div>');
		h.push('<div id="invest-mygbs"></div>');
		h.push('<div id="invest-stats"></div>');
		h.push('</div>');

		$('#InvestmentBody').html(h.join(''));
		$('.investment-tabs').tabslet({ active: activeTab || 1 });
		InvestStats.Init();
	},


	/**
	 * Calculate investment
	 *
	 * @constructor
	 */
	CalcFPs: async ()=> {

		let sumEinsatz = 0;
		let sumErtrag = 0;
		let	sumMedals = 0;
		let countHiddenElements = 0;

		// save previous values for number animation
		let easy_animate_start_values = {
			investsto: Investment.Einsatz,
			rewardsto: Investment.Ertrag,
			totalsto: (StrategyPoints.AvailableFP + Investment.Ertrag + Investment.Einsatz),
			returnsto: (Investment.Ertrag + Investment.Einsatz),
			medalssto: Investment.Medals
		}

		let InvestmentSettings = JSON.parse(FH.Storage.getItem('InvestmentSettings'));
		let removeUnsafeCalc = (InvestmentSettings && InvestmentSettings.removeUnsafeCalc !== undefined) ? InvestmentSettings.removeUnsafeCalc : 0;

		Investment.Einsatz = 0;
		Investment.Ertrag = 0;
		Investment.HiddenElements = 0;

		let AllInvestments = await IndexDB.db.investhistory.reverse().toArray();

		if (AllInvestments === undefined)
			return;

		for (let i in AllInvestments) {
			if(AllInvestments.hasOwnProperty(i)) {
				let ishidden = (typeof AllInvestments[i].ishidden != 'undefined') ? AllInvestments[i].ishidden : 0,
					isNotSafe = AllInvestments[i].currentFp < AllInvestments[i].max_progress - AllInvestments[i].current_progress,
					removeUnsafe = !!(isNotSafe && removeUnsafeCalc);

				countHiddenElements += ishidden ? 1 : 0;
				sumEinsatz += ishidden ? 0 : AllInvestments[i].currentFp;
				sumErtrag += ishidden || removeUnsafe ? 0 : AllInvestments[i].profit - AllInvestments[i].currentFp;
				sumMedals += ishidden || removeUnsafe ? 0 : (AllInvestments[i].medals ? AllInvestments[i].medals : 0);
			}
		}

		Investment.Ertrag = sumErtrag;
		Investment.Einsatz = sumEinsatz;
		Investment.Medals = sumMedals;
		Investment.HiddenElements = countHiddenElements;

		Investment.showFPOverview(easy_animate_start_values);
	},


	Show: async ()=> {

		let b = [],
			h = [];
		let InvestmentSettings = JSON.parse(FH.Storage.getItem('InvestmentSettings'));
		let showEntryDate = (InvestmentSettings && InvestmentSettings.showEntryDate !== undefined) ? InvestmentSettings.showEntryDate : 0;
		let showInvestmentIncreaseDate = (InvestmentSettings && InvestmentSettings.showInvestmentIncreaseDate !== undefined) ? InvestmentSettings.showInvestmentIncreaseDate : 0;
		let showRestFp = (InvestmentSettings && InvestmentSettings.showRestFp !== undefined) ? InvestmentSettings.showRestFp : 0;
		let showMedals = (InvestmentSettings && InvestmentSettings.showMedals !== undefined) ? InvestmentSettings.showMedals : 0;
		let showBlueprints = (InvestmentSettings && InvestmentSettings.showBlueprints !== undefined) ? InvestmentSettings.showBlueprints : 0;
		let showHiddenGb = (InvestmentSettings && InvestmentSettings.showHiddenGb !== undefined) ? InvestmentSettings.showHiddenGb : 0;
		let lastupdate = (InvestmentSettings && InvestmentSettings.lastupdate !== undefined) ? InvestmentSettings.lastupdate : 0;
		let removeUnsafeCalc = (InvestmentSettings && InvestmentSettings.removeUnsafeCalc !== undefined) ? InvestmentSettings.removeUnsafeCalc : 0;
		let showStock = (InvestmentSettings && InvestmentSettings.showStock !== undefined) ? InvestmentSettings.showStock : 1;
		let showProfitPercent = (InvestmentSettings && InvestmentSettings.showProfitPercent !== undefined) ? InvestmentSettings.showProfitPercent : 1;
		let showDailyFp = (InvestmentSettings && InvestmentSettings.showDailyFp !== undefined) ? InvestmentSettings.showDailyFp : 1;
		let showReturn = (InvestmentSettings && InvestmentSettings.showReturn !== undefined) ? InvestmentSettings.showReturn : 1;

		// totals sit in the tab bar (right of the tabs) to save vertical space
		let t = [];
		t.push(`<div class="invest-totals">`);
		if (showStock === 1) {
			t.push(`<div id="stock-bar" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.StockDesc'))}">${FH.t('Boxes.Investment.Short.Stock')} <strong class="stock-storage">0</strong></div>`);
		}
		if (showDailyFp === 1) {
			let dailyFp = Investment.GetDailyFP();
			t.push(`<div id="daily-fp-bar" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.DailyFPDesc'))}">${FH.t('Boxes.Investment.Short.DailyFP')} <strong class="daily-fp">${dailyFp > 0 ? FH.HTML.Format(dailyFp) : '–'}</strong></div>`);
		}
		t.push(`<div id="invest-bar" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.Invested'))}">${FH.t('Boxes.Investment.Short.Invested')} <strong class="invest-storage">0</strong></div>`);
		t.push(`<div id="reward-bar" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.Profit') + (removeUnsafeCalc ? ' (' + FH.t('Boxes.Investment.Safe') + ')' : ''))}">${removeUnsafeCalc ? FH.t('Boxes.Investment.Short.Profit').replace(/:$/, '') + '<span class="safe"> ✓</span>:' : FH.t('Boxes.Investment.Short.Profit')} <strong class="reward-storage">0</strong></div>`);
		if (showProfitPercent === 1) {
			t.push(`<div id="profit-percent-bar" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.ProfitPercentDesc'))}">${FH.t('Boxes.Investment.Short.ProfitPercent')} <strong class="profit-percent">–</strong></div>`);
		}
		if (showReturn === 1) {
			t.push(`<div id="return-bar" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.ReturnDesc'))}"><span class="return-arrow">${FH.t('Boxes.Investment.Short.Return').replace(/:$/, '')}</span>: <strong class="return-storage">0</strong></div>`);
		}
		t.push(`<div id="total-fp" class="invest-tooltip" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.TotalFP'))}">${FH.t('Boxes.Investment.Short.Total')} <strong class="total-storage-invest">0</strong></div>`);
		
		if (showMedals === 1) {
			t.push('<div id="total-medals" class="text-center"><span class="invest-tooltip icon medal" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.MedalsProfit')) + '"></span><strong class="total-medals-reward">0</strong></div>');
		}
		t.push(`<div id="hidden-bar" class="hide text-center"><img class="invest-tooltip" src="${FH.extUrl}js/web/investment/images/unvisible.png" title="${FH.t('Boxes.Investment.HiddenGB')}" onclick="Investment.ToggleHidden()" /> <strong class="hidden-elements">0</strong></div>`);

		t.push(`</div>`);

		let $tabBar = $('#InvestmentBody .investment-tabs > ul.horizontal');
		$tabBar.children('.invest-totals').remove();
		$tabBar.append(t.join(''));

		b.push(Investment.BuildFilterBar());
		b.push(`<div id="invest-compass" class="dark-bg${Investment.ShowCompass ? '' : ' hide'}"></div>`);
		b.push(`<div id="history-wrapper"></div>`);

		$('#invest-contributions').html(b.join('')).promise().done(function(){
			Investment.CalcFPs();
			Investment.BindFilterBar();
		});

		// Table for history

		h.push('<table id="InvestmentTable" class="foe-table slim">');
		h.push('<thead class="sticky">' +
			'<tr class="sorter-header">' +
			'<th class="is-number text-center invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Position.Desc')) + '">#</th>' +
			'<th class="case-sensitive" data-type="invest-group">' + FH.t('Boxes.Investment.Overview.Player') + '</th>' +
			'<th class="is-number text-center invest-tooltip activity-col" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Activity.Desc')) + '">' + FH.t('Boxes.Investment.Activity.Short') + '</th>' +
			'<th class="is-number text-center invest-tooltip no-sort check-col" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Check.Desc')) + '">✓</th>' +
			'<th class="case-sensitive" data-type="invest-group">' + FH.t('Boxes.Investment.Overview.Building') + '</th>' +
			'<th class="is-number text-center no-sort" data-type="invest-group"></th>');

		if (showEntryDate) {
			h.push('<th class="is-number invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.EntryTimeDesc')) + '">' + FH.t('Boxes.Investment.Overview.EntryTime') + '</th>');
		}

		if (showInvestmentIncreaseDate) {
			h.push('<th class="is-number invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.DateOfIncreaseDesc')) + '">' + FH.t('Boxes.Investment.Overview.DateOfIncrease') + '</th>');
		}

		h.push('<th class="is-number" data-type="invest-group">' + FH.t('Boxes.Investment.Overview.Progress') + '</th>');

		if (showRestFp) {
			h.push('<th class="is-number text-center invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.RestFPDesc')) + '">' + FH.t('Boxes.Investment.Overview.RestFP') + '</th>');
		}

		h.push('<th class="is-number text-center" data-type="invest-group">&nbsp;</th>' +
			'<th class="is-number text-center invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.InvestedDesc')) + '">' + FH.t('Boxes.Investment.Short.Invested').replace(/:$/, '') + '</th>' +
			'<th class="is-number text-center invest-tooltip inv-rest-head" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.RestFPDesc')) + '">' + FH.t('Boxes.Investment.Short.Rest') + '</th>' +
			'<th class="is-number text-center invest-tooltip gbratio" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.RatioDesc')) + '">&times;</th>' +
			'<th class="is-number text-center invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.ProfitDesc')) + '" >' + FH.t('Boxes.Investment.Overview.Profit') + '</th>');
		h.push('<th class="is-number text-center invest-tooltip" data-type="invest-group" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Status.Desc')) + '">' + FH.t('Boxes.Investment.Status.Title') + '</th>');
		
		if(showMedals) {
			h.push('<th class="is-number text-center" data-type="invest-group"><span class="medal" title="' + FH.HTML.Tooltip(FH.t('General.Medals')) + '"></span></th>');
		}
		
		if(showBlueprints) {
			h.push('<th class="is-number text-center" data-type="invest-group"><span class="blueprints" title="' + FH.HTML.Tooltip(FH.t('Boxes.Investment.Overview.Blueprints')) + '"></span></th>');
		}
		
		h.push('<th class="no-sort"></th></tr></thead><tbody class="invest-group">');

		let CurrentGB = await IndexDB.db.investhistory.reverse().toArray();

		if (CurrentGB === undefined)
			return;

		let data = CurrentGB;
		let positions = JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}');
		let marks = Investment.GetMarks();
		let look = Investment.GetLook();

		for (let x = 0; x < data.length; x++) {
			const contribution = data[x];
			let Profit = contribution['profit'];
			let RealProfit = Profit - contribution['currentFp'];
			let RealProfitClass = contribution['currentFp'] >= contribution['max_progress'] - contribution['current_progress'] ? 'success' : 'error';

			if (contribution['currentFp'] < contribution['max_progress'] - contribution['current_progress']) {
				RealProfitClass = 'warning';
			}
			else if(RealProfit < 0){
				RealProfitClass = 'error';
			}

			let hasFpHistoryClass = '';
			let progressWidth = contribution['current_progress'] / contribution['max_progress'] * 100;
			let restFp = contribution['max_progress'] - contribution['current_progress'];
			let rankImageValue = contribution['rank'] <= 6 ? contribution['rank'] : 6;
			let isHidden = typeof contribution['ishidden'] !== 'undefined' ? contribution['ishidden'] : 0;
			let Blueprints = typeof contribution['blueprints'] !== 'undefined' ? contribution['blueprints'] : 0;
			let Medals = typeof contribution['medals'] !== 'undefined' ? contribution['medals'] : 0;
			let hiddenClass = '';
			let lastInvestmentIncreaseDate = null;
			let history = {};

			if (contribution['fphistory'] !== '[]') {
				hasFpHistoryClass = 'fphistory ';
				history = JSON.parse(contribution['fphistory'] || false);
				for (let i in history) {
					if (history.hasOwnProperty(i)) {
						lastInvestmentIncreaseDate = history[i].date;
					}
				}
			}

			let progress = Investment.BuildProgress(look, contribution.playerId + '_' + contribution.entity_id, contribution['level'], contribution['current_progress'], contribution['max_progress'], contribution['currentFp']);

			hiddenClass=(showHiddenGb && isHidden) ? ' ishidden' : (isHidden) ? ' ishidden hide' : '';

			let player = FH.Players.Dict[contribution.playerId];
			let isFriend = player?.IsFriend ? ' friend' : '';
			let isGuildmate = player?.IsGuildMember ? ' inGuild' : '';
			let activity = Investment.GetActivity(player);
			let isGold = GreatBuildings.IsGoldTier(contribution.city_entity_id, (parseInt(contribution.level)||0)) ? ' gold' : '';

			let status = Investment.GetStatus(RealProfitClass);
			let markKey = contribution.playerId + '_' + contribution.entity_id;
			let mark = marks[markKey] || {};
			let searchBase = FH.HTML.escapeHtml((contribution['playerName'] + ' ' + contribution['gbname']).toLowerCase());
			let searchText = searchBase + ' ' + FH.HTML.escapeHtml((mark.note || '').toLowerCase());

			h.push(`<tr id="invhist${x}" data-grown="${progress.grown}" data-seen="${progress.seen}" data-level="${contribution['level'] || 0}" data-progress="${contribution['current_progress']}" data-key="${markKey}" data-search-base="${searchBase}" data-mark="${mark.color || ''}" data-status="${status.key}" data-fp="${contribution['currentFp']}" data-search="${searchText}" data-id="${contribution['id']}" data-max-progress="${contribution['max_progress']}" data-detail='${JSON.stringify(history)}' class="${hasFpHistoryClass}${hiddenClass}${isGold}${mark.color ? ' mark-' + mark.color : ''}">
				${Investment.BuildPositionCell(positions[contribution.playerId + '_' + contribution.entity_id])}
				<td class="case-sensitive${isFriend}${isGuildmate}" data-text="${FH.helper.str.cleanup(contribution['playerName'])}">
				${Investment.BuildPlayerCell(contribution['playerId'], contribution['playerName'], contribution['Avatar'])}
				</td>
				${Investment.BuildActivityCell(activity, contribution['playerId'])}
				<td class="is-number text-center check-cell"><span class="invest-check"></span></td>`);
			h.push(`<td class="case-sensitive gbname-cell" data-text="${FH.helper.str.cleanup(contribution['gbname'])}"><span class="gbname-wrap" title="${FH.HTML.escapeHtml(contribution['gbname'])}"><span class="gbname">${contribution['gbname']}</span><span class="gblevel">(${(contribution['level']||0)})</span></span></td>`);
			h.push(`<td class="is-number text-center invest-tooltip" data-number="${isHidden}" title="${FH.t('Boxes.Investment.Overview.HideGB')}"><span class="hideicon ishidden-${isHidden?'on':'off'}"></span></td>`);
			
			if (showEntryDate) {
				h.push(`<td class="is-numeric" data-number="${moment(contribution['date']).format('YYMMDDHHmm')}">${moment(contribution['date']).format(FH.t('Date'))}</td>`);
			}

			if (showInvestmentIncreaseDate) {
				let increaseSort = lastInvestmentIncreaseDate ? moment(lastInvestmentIncreaseDate).format('YYMMDDHHmm') : 0;
				let increaseDate = lastInvestmentIncreaseDate ? moment(lastInvestmentIncreaseDate).format(FH.t('DateTime')) : '-';
				h.push(`<td class="is-numeric invest-tooltip" data-number="${increaseSort}">${increaseDate}</td>`);
			}

			h.push(`<td class="is-number progress" data-number="${progressWidth}">${progress.html}</td>`);

			if (showRestFp) {
				h.push(`<td class="is-number text-center" data-number="${restFp}">${restFp}</td>`);
			}

			h.push(`<td class="is-number text-center" data-number="${contribution['rank']}"><img class="rank invest-tooltip" src="${FH.extUrl}js/web/x_img/gb_p${rankImageValue}.png" title="${FH.t('Boxes.Investment.Rank')} ${contribution['rank']}" /></td>`);
			h.push(`<td class="is-number text-center gbinvestment" data-number="${contribution['currentFp']}">${contribution['currentFp']}</td>`);
			h.push(`<td class="is-number text-center gbrest" data-number="${restFp}">${restFp}</td>`);
			h.push(Investment.BuildRatioCell(RealProfit, restFp));
			h.push(`<td class="is-number text-center gbprofit" data-number="${RealProfit}"><b class="${RealProfitClass}">${RealProfit}</b></td>`);
			// second key: position in the game's list (page/row), so equal states stay in the in-game order
			let posIndex = positions[contribution.playerId + '_' + contribution.entity_id];
			h.push(`<td class="is-number text-center gbstatus" data-number="${status.sort * 100000 + (posIndex === undefined ? 9999 : posIndex)}"><span class="${RealProfitClass}">${FH.t(status.label)}</span></td>`);
			
			if(showMedals) {
				h.push(`<td class="is-number text-center gbmedals" data-number="${Medals}"><b class="${RealProfitClass === 'error' ? 'success' : RealProfitClass}">${FH.HTML.Format(Medals)}</b></td>`);
			}
			
			if(showBlueprints) {
				h.push(`<td class="is-number text-center gbblueprints" data-number="${Blueprints}"><b class="${RealProfitClass === 'error' ? 'success' : RealProfitClass}">${FH.HTML.Format(Blueprints)}</b></td>`);
			}

			h.push(`<td class="gbmark">${Investment.BuildMarkIcon(mark)}</td></tr>`);
		}

		h.push('</tbody></table>');

		if (lastupdate) {
			let uptodateClass = 'uptodate';

			let date = moment(lastupdate).unix();
			let actdate = moment(FH.Main.getCurrentDate()).unix();
			let datediff = actdate - date;
			let updrequTitle = FH.t('Boxes.Investment.UpToDate');

			// set notification class if last update ist older then 30 minutes
			if(datediff >= 1800) {
				uptodateClass='updaterequired';
				updrequTitle = FH.t('Boxes.Investment.UpdateRequired');
			}

			h.push(`<div class="last-update-message invest-tooltip" title="${updrequTitle}"><span class="icon ${uptodateClass}"></span> <span class="${uptodateClass}">${moment(lastupdate).format(FH.t('DateTime'))}</span></div>`);
		}

		$('#history-wrapper').html(h.join('')).promise().done(function() {

			$('#InvestmentTable').tableSorter();
			Investment.KeepSort();
			Investment.ShowLook();
			Investment.ApplyFilter();
			Investment.RenderCompass();

			$('#history-wrapper').off('click.investmark').on('click.investmark', '.invest-mark', function (e) {
				e.stopPropagation();
				Investment.ToggleMarkEditor($(this).closest('tr'));
			});

			// on the box itself, so the row (detail view) does not react to the tick
			$('#InvestmentTable .invest-check').on('click', function (e) {
				e.stopPropagation();
				let $row = $(this).closest('tr');
				if (Number($row.attr('data-grown')) > 0) Investment.SeeOne($row.attr('data-key'));
			});
			$('#InvestmentTable th.check-col').on('click', Investment.SeeAll);

			$('#InvestmentTable tbody tr').on('click', function () {

				if ($(this).next("tr.detailview").length) {
					$(this).next("tr.detailview").remove();
					$(this).removeClass('open');
				}
				else {
					if (typeof ($(this).attr("data-detail")) !== 'undefined' && $(this).attr("data-detail") !== '{}') {
						$(this).addClass('open');
						let id = $(this).attr("id");
						let detail = JSON.parse($(this).attr("data-detail"));
						let max_progress = $(this).attr("data-max-progress");
						let d = [];
						d.push('<tr class="detailview dark-bg"><td colspan="'+$(this).find("td").length+'"><table>');

						for (let i in detail)
						{
							if (detail.hasOwnProperty(i)) {
								let restFP = (max_progress * 1 - detail[i].current_progress * 1)
								d.push('<tr class="detail"><td>' + moment(detail[i].date).format(FH.t('DateTime')) + ' :</td><td> +' + detail[i].increase + ' </td><td>' + FH.t('Boxes.Investment.Overview.RemainingFP') + ': ' + restFP + '</td></tr>');
							}
						}

						d.push('</table></td></tr>');
						$(d.join('')).insertAfter($('#' + id));
					}
				}
			});

			$("#history-wrapper .hideicon").on('click',function(e){

				e.stopPropagation();

				let otr = $(this).parents("tr");
				let otd = $(this).parent();
				let id = $(otr).attr('data-id');
				let gbstate = parseInt($(otd).attr('data-number'),10);

				//reverse state
				gbstate = (gbstate) ? 0 : 1;

				$(otr).toggleClass('ishidden');
				$(otd).attr('data-number', gbstate);
				$(this).toggleClass('ishidden-on ishidden-off');

				Investment.SwitchGBVisibility(id, gbstate);

				Investment.CalcFPs();
			});

			$('.invest-tooltip').tooltip({
				html: true,
				container: '#history-wrapper'
			});

		});
	},


	// status column + filter bar for the contributions table

	/**
	 * Ratio profit / FP left: how much profit one FP spent on finishing the level brings.
	 */
	BuildRatioCell: (realProfit, restFp) => {
		if (restFp <= 0) return `<td class="is-number text-center gbratio" data-number="-999">-</td>`;
		let ratio = realProfit / restFp;
		let cls = ratio >= 2 ? ' good' : (ratio < 1 ? ' low' : '');
		return `<td class="is-number text-center gbratio${cls}" data-number="${ratio.toFixed(3)}">${ratio.toFixed(1)}</td>`;
	},

	/**
	 * Maps the existing colour class of a row to a sortable status.
	 * safe = own FP >= rest FP (nobody can overtake), loss = safe but negative profit.
	 */
	GetStatus: (realProfitClass) => {
		if (realProfitClass === 'warning') return { key: 'unsafe', sort: 0, label: 'Boxes.Investment.Status.Unsafe' };
		if (realProfitClass === 'error') return { key: 'loss', sort: 1, label: 'Boxes.Investment.Status.Loss' };
		return { key: 'safe', sort: 2, label: 'Boxes.Investment.Status.Safe' };
	},


	// GB opened last { key, time }: the game asks for the list again right after that
	LastOpened: null,
	// the list comes within this time (ms)
	OpenedRefresh: 3000,
	OnlyChanged: false,
	// page compass: off after every start, switching it on only lasts until then
	ShowCompass: false,


	/**
	 * Changes the player has not seen yet, remembered per GB: { base, cur, seen }, keys are player_entity.
	 * base = state when the GB was seen last (t = time), everything on top of it is orange. cur = latest state.
	 * A GB is seen when it is opened in the game or ticked off (column ✓, its header ticks all), never by time: what was not looked at stays.
	 * seen = { all, own, from, t }: FP that were seen since the town hall was opened, shown pale until it is closed.
	 */
	SeeList: async (list) => {
		let look = Investment.GetLook(),
			now = Date.now(),
			cur = {};
		for (let c of list) {
			if (c.player.player_id === FH.Player.ID || c.forge_points === undefined) continue;
			cur[c.player.player_id + '_' + c.entity_id] = { level: c.level, p: c.current_progress, own: c.forge_points, player: c.player.name, gb: c.name };
		}
		// an empty answer while a lot is running is more likely an error than everything levelled at once
		if (!Object.keys(cur).length && Object.keys(look?.cur || {}).length >= 5) return;

		Investment.AddNews(look, cur, now);
		if (!look) {
			// first time: what the box knew until now
			let base = {}, settings = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');
			for (let g of await IndexDB.db.investhistory.toArray()) base[g.playerId + '_' + g.entity_id] = { level: g.level, p: g.current_progress, own: g.currentFp, player: g.playerName, gb: g.gbname };
			look = { base: base, baseAt: settings.lastupdate ? +new Date(settings.lastupdate) : now };
		}

		let base = {}, seen = {}, opened = Investment.LastOpened;
		for (let k in cur) {
			let old = look.base[k],
				justOpened = opened?.key === k && now - opened.time < Investment.OpenedRefresh;
			// new investments and new levels have no earlier state
			base[k] = old && (old.level || 0) === (cur[k].level || 0) && !justOpened ? Object.assign({ t: look.baseAt || now }, old) : Object.assign({ t: now }, cur[k]);
			if (look.seen?.[k] && old && (old.level || 0) === (cur[k].level || 0)) seen[k] = look.seen[k];
		}
		Investment.SaveLook({ base: base, cur: cur, seen: seen });
	},


	SaveLook: (look) => FH.Storage.setItem('InvestmentLook', JSON.stringify(look)),


	/**
	 * GB on the screen: its changes are seen. FP paid there by the player are not news either.
	 */
	SeeGB: (gb) => {
		let entity = gb?.Entity, list = gb?.Rankings;
		if (!entity || !Array.isArray(list) || gb.isPreviousLevel || !entity.player_id || entity.player_id === FH.Player.ID) return;

		let look = Investment.GetLook(),
			key = entity.player_id + '_' + entity.id,
			cur = look?.cur?.[key];
		Investment.LastOpened = { key: key, time: Date.now() };
		if (!cur || (Number(entity.level) || 0) !== (Number(cur.level) || 0)) return;

		Investment.SetSeen(look, key,
			list.reduce((sum, r) => sum + (r.forge_points || 0), 0),
			list.find(r => r.player?.player_id === FH.Player.ID)?.forge_points || 0);
		Investment.SaveLook(look);
		Investment.RefreshLook();
	},


	SetSeen: (look, key, progress = 0, own = 0) => {
		let cur = look.cur[key],
			now = Date.now(),
			state = Object.assign({}, cur, { p: Math.max(cur.p, progress), own: Math.max(cur.own, own), t: now }),
			grown = Investment.GetGrowth(look, key, state.level, state.p, state.own),
			before = look.seen?.[key];
		if (grown.all > 0) {
			look.seen = look.seen || {};
			look.seen[key] = { all: grown.all + (before?.all || 0), own: grown.own + (before?.own || 0), from: before?.from || look.base[key].t || look.baseAt, t: now };
		}
		look.base[key] = state;
	},


	SeeOne: (key) => {
		let look = Investment.GetLook();
		if (!look?.cur?.[key]) return;
		Investment.SetSeen(look, key);
		Investment.SaveLook(look);
		Investment.RefreshLook();
	},


	SeeAll: () => {
		let look = Investment.GetLook();
		if (!look?.cur) return;
		for (let key in look.cur) Investment.SetSeen(look, key);
		Investment.SaveLook(look);
		Investment.RefreshLook();
	},


	/**
	 * Town hall closed (recognised by the autofold module): the pale ones are done.
	 */
	LeaveList: () => {
		let look = Investment.GetLook();
		if (!look?.seen || !Object.keys(look.seen).length) return;
		look.seen = {};
		Investment.SaveLook(look);
		Investment.RefreshLook();
	},


	/**
	 * GBs that left the list or reached the next level since the list was seen last. They stay as news until the player
	 * checks them off: { player_entity_level: { player, gb, level, own, t } }, t = when it was noticed.
	 */
	AddNews: (look, cur, now) => {
		if (!look?.cur) return;
		let saved = FH.Storage.getItem('InvestmentNews'),
			news = JSON.parse(saved || '{}') || {},
			// first time: also those the list has shown as gone so far
			before = saved ? [look.cur] : [look.base, look.cur];
		for (let list of before) {
			for (let k in list) {
				let old = list[k];
				if (cur[k]?.level === old.level) continue;
				news[k + '_' + (old.level || 0)] ||= { player: old.player, gb: old.gb, level: Number(old.level) || 0, own: old.own, t: now };
			}
		}
		// still running after all
		for (let k in cur) delete news[k + '_' + (cur[k].level || 0)];
		FH.Storage.setItem('InvestmentNews', JSON.stringify(Object.fromEntries(Object.entries(news).slice(-200))));
	},


	/**
	 * Other GBs of a player the own FP are running in, in the order of the in-game list: #page/row, a click shows the row.
	 * { first, more }: the first one goes into the # column, the others behind the name.
	 */
	BuildNewsLinks: (playerId, positions, look) => {
		let esc = FH.HTML.escapeHtml,
			place = key => `#${Math.floor(positions[key] / 10) + 1}/${positions[key] % 10 + 1}`,
			name = key => `${place(key)} ${look.cur[key].gb} (${look.cur[key].level || 0})`,
			keys = Object.keys(look?.cur || {}).filter(k => k.startsWith(playerId + '_') && positions[k] !== undefined).sort((a, b) => positions[a] - positions[b]);
		if (!keys.length) return { more: '', first: `<span class="news-none" title="${esc(FH.t('Boxes.Investment.News.NoOther'))}">✗</span>` };

		let links = keys.slice(0, 2).map(k => `<span class="news-link" data-key="${esc(k)}" title="${esc(name(k))}">${place(k)}</span>`);
		if (keys.length > 2) links.push(`<small title="${esc(keys.map(name).join('\n'))}">+${keys.length - 2}</small>`);
		return { first: links[0], more: links.slice(1).join(' ') };
	},


	/**
	 * One line per finished GB above the table, newest first. With the result as soon as the profit tracker has booked it.
	 */
	ShowNews: () => {
		let top = $('.invest-news-list').scrollTop() || 0;
		$('#invest-news').remove();
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {},
			booked = Object.fromEntries((typeof ProfitTracker !== 'undefined' && ProfitTracker.Load()?.done || []).map(o => [o.k, o])),
			list = Object.entries(news).map(([k, n]) => ({ k: k, n: n, b: booked[k], t: booked[k]?.d || n.t })).sort((a, b) => b.t - a.t),
			positions = JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}') || {},
			look = Investment.GetLook(),
			esc = FH.HTML.escapeHtml,
			t = key => FH.t('Boxes.Investment.News.' + key);
		if (!list.length) return;

		let rows = list.map(({ k, n, b, t: time }) => {
			let own = b ? b.fp : n.own,
				profit = b ? b.rw - b.fp : 0,
				links = Investment.BuildNewsLinks(k.split('_')[0], positions, look),
				tip = text => `title="${esc(text)}"`,
				reward = b ? `<span>→ ${b.rw ? FH.HTML.Format(b.rw) : 0}</span>` : `<span ${tip(t('OpenDesc'))}>→ ?</span>`,
				gain = b ? `<b class="${profit < 0 ? 'error' : 'success'}">${profit > 0 ? '+' : ''}${profit ? FH.HTML.Format(profit) : 0}</b>` : '';
			// same order as the columns of the table: # player | ✓ | building | progress | invested | rest, × | profit
			return `<div class="invest-news-row" data-key="${esc(k)}">
				<span class="news-player"><span class="news-place">${links.first}</span><b ${tip(n.player)}>${esc(n.player)}</b><span class="news-more">${links.more}</span></span>
				<span class="news-check" ${tip(t('Check'))}><i class="invest-check"></i></span>
				<span class="news-gb" ${tip(n.gb)}><span>${esc(n.gb)}</span><small>${n.level}→${n.level + 1}</small></span>
				<small class="news-time">${moment(time).format('DD.MM. HH:mm')}</small>
				<span class="news-num">${FH.HTML.Format(own || 0)}</span>
				<span class="news-num news-reward">${reward}</span>
				<span class="news-num">${gain}</span>
			</div>`;
		});
		$('#history-wrapper').prepend(`<div id="invest-news"><div class="invest-news-head"><span>${t('Title')} (${list.length})</span>${list.length > 1 ? `<button class="btn btn-slim news-all">✓ ${t('All')}</button>` : ''}</div><div class="invest-news-list">${rows.join('')}</div></div>`);

		$('#invest-news').on('click', '.news-check', function () {
			Investment.CheckNews([$(this).closest('.invest-news-row').attr('data-key')]);
		}).on('click', '.news-all', () => Investment.CheckNews(list.map(e => e.k))).on('click', '.news-link', function () {
			let key = $(this).attr('data-key');
			Investment.JumpTo($('#InvestmentTable tbody tr[data-key]').filter(function () { return $(this).attr('data-key') === key; }));
		});
		$('.invest-news-list').scrollTop(top);
		Investment.AlignNews();
	},


	/**
	 * The news use the column positions of the table below, whose widths depend on content, settings and box size.
	 */
	AlignNews: () => {
		Investment.NewsObserver?.disconnect();
		let table = document.getElementById('InvestmentTable'),
			news = document.getElementById('invest-news');
		if (!table || !news) return;

		Investment.NewsObserver = new ResizeObserver(() => {
			let ths = [...table.querySelectorAll('thead th')],
				check = ths.findIndex(th => th.classList.contains('check-col')),
				rest = ths.findIndex(th => th.classList.contains('inv-rest-head')),
				zero = news.getBoundingClientRect().left,
				left = i => ths[i].getBoundingClientRect().left - zero;
			// tab not visible, no widths yet
			if (!table.offsetWidth || check < 0 || rest < 0) return;

			// #, player, activity | ✓ | building, mark | dates, progress, rank | invested | rest, × | profit
			let edges = [0, left(check), left(check + 1), left(check + 3), left(rest - 1), left(rest), left(rest + 2), left(rest + 3)];
			news.style.setProperty('--news-cols', edges.slice(1).map((x, i) => Math.max(x - edges[i], 0).toFixed(1) + 'px').join(' '));
			news.style.setProperty('--news-place', (left(1)).toFixed(1) + 'px');
		});
		Investment.NewsObserver.observe(table);
	},


	CheckNews: (keys) => {
		let news = JSON.parse(FH.Storage.getItem('InvestmentNews') || '{}') || {};
		for (let k of keys) delete news[k];
		FH.Storage.setItem('InvestmentNews', JSON.stringify(news));
		Investment.ShowNews();
	},


	/**
	 * Scrolls to a row of the table, a row hidden by the filter is shown for it.
	 */
	JumpTo: ($row) => {
		if (!$row.length) return;
		$row.removeClass('filtered-out hide');
		$row[0].scrollIntoView({ block: 'center' });
		$row.addClass('compass-flash');
		setTimeout(() => $row.removeClass('compass-flash'), 1200);
	},


	GetLook: () => JSON.parse(FH.Storage.getItem('InvestmentLook') || 'null'),


	/**
	 * FP added since the GB was seen last, all = by everyone, own = by the player. New investments have no earlier state.
	 */
	GetGrowth: (look, key, level, progress, own) => {
		let old = look?.base?.[key];
		if (!old || (Number(old.level) || 0) !== (Number(level) || 0)) return { all: 0, own: 0 };
		return { all: Math.max(progress - old.p, 0), own: Math.max(own - old.own, 0) };
	},


	/**
	 * Content of the progress cell: orange = not seen yet, pale with ✓ = seen since the town hall was opened.
	 */
	BuildProgress: (look, key, level, progress, max, own) => {
		let grown = Investment.GetGrowth(look, key, level, progress, own),
			seen = grown.all ? null : look?.seen?.[key],
			part = Math.min(grown.all || seen?.all || 0, progress),
			date = time => moment(time).format(FH.t('DateTime')),
			width = progress / max * 100,
			partWidth = part / max * 100,
			html = `<div class="progbar" style="width: ${width - partWidth}%"></div>`;
		if (part) {
			let title = seen ? FH.helper.str.Replacer(FH.t('Boxes.Investment.Look.Seen'), { time: moment(seen.t).format('HH:mm'), date: date(seen.from), all: seen.all, own: seen.own })
				: FH.helper.str.Replacer(FH.t('Boxes.Investment.Look.Diff'), { date: date(look.base[key].t || look.baseAt), all: grown.all, own: grown.own });
			html += `<div class="progbar progbar-new${seen ? ' seen' : ''}" style="left: ${width - partWidth}%; width: ${partWidth}%"></div> ${progress} / ${max}<div class="diff ${seen ? 'seen' : 'success'}" title="${FH.HTML.escapeHtml(title)}">${seen ? '✓' : '+' + part}</div>`;
		}
		else html += ` ${progress} / ${max}`;
		return { grown: grown.all, seen: seen ? seen.all : 0, html: html };
	},


	/**
	 * Toggle for the changed ones and the news about finished GBs.
	 */
	ShowLook: () => {
		let amount = el => Number($(el).attr('data-grown')) || Number($(el).attr('data-seen')) || 0,
			$rows = $('#InvestmentTable tbody tr[data-grown]'),
			count = $rows.filter((i, el) => Number($(el).attr('data-grown')) > 0).length;

		$('#invest-look').toggleClass('btn-active', Investment.OnlyChanged).toggleClass('has-new', count > 0)
			.text(`${FH.t('Boxes.Investment.Look.Changed')} ${count}`).attr('title', FH.t('Boxes.Investment.Look.Desc'));

		// biggest change first
		if (Investment.OnlyChanged) {
			$('#InvestmentTable tbody').prepend($rows.toArray().filter(amount).sort((a, b) => amount(b) - amount(a)));
		}

		Investment.ShowNews();
	},


	/**
	 * Brings the open table up to date without building it again, so scroll position and order stay.
	 */
	RefreshLook: () => {
		if (!$('#InvestmentTable').length) return;
		let look = Investment.GetLook(),
			positions = JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}') || {},
			count = 0;
		$('#InvestmentTable tbody tr[data-grown]').each(function () {
			let $row = $(this),
				key = $row.attr('data-key'),
				num = name => Number($row.attr('data-' + name)) || 0,
				progress = Investment.BuildProgress(look, key, num('level'), num('progress'), num('max-progress'), num('fp'));
			if (progress.grown) count++;
			if (progress.grown !== num('grown') || progress.seen !== num('seen')) {
				$row.attr({ 'data-grown': progress.grown, 'data-seen': progress.seen }).children('td.progress').html(progress.html);
			}
			$row.children('td.gbposition').replaceWith(Investment.BuildPositionCell(positions[key]));
		});

		$('#invest-look').toggleClass('has-new', count > 0).text(`${FH.t('Boxes.Investment.Look.Changed')} ${count}`);
		if (Investment.OnlyChanged) Investment.ApplyFilter();
		Investment.ShowNews();
	},


	/**
	 * Remembers the order of the in-game list (10 rows per page) from the server response.
	 */
	SavePositions: (contributions) => {
		let positions = {};
		contributions.forEach((c, index) => {
			positions[c.player.player_id + '_' + c.entity_id] = index;
		});
		FH.Storage.setItem('InvestmentPositions', JSON.stringify(positions));
	},


	BuildPositionCell: (index) => {
		if (index === undefined) return '<td class="is-number text-center gbposition" data-number="9999">–</td>';
		let page = Math.floor(index / 10) + 1, row = index % 10 + 1;
		return `<td class="is-number text-center gbposition" data-number="${index}">${page}/${row}</td>`;
	},


	GetFilter: () => {
		let defaults = { status: 'all', mark: 'all', fpMin: '', fpMax: '', text: '' };
		return Object.assign(defaults, JSON.parse(FH.Storage.getItem('InvestmentFilter') || '{}'));
	},


	BuildFilterBar: () => {
		let f = Investment.GetFilter();
		let option = (value, key) => `<option value="${value}"${f.status === value ? ' selected' : ''}>${FH.t(key)}</option>`;
		let markOption = (value, key) => `<option value="${value}"${f.mark === value ? ' selected' : ''}>${FH.t(key)}</option>`;

		return `<div id="invest-filter" class="dark-bg">
			<button id="invest-look" class="btn"></button>
			<select id="invest-filter-status">
				${option('all', 'Boxes.Investment.Filter.All')}
				${option('unsafe', 'Boxes.Investment.Status.Unsafe')}
				${option('safe', 'Boxes.Investment.Status.Safe')}
				${option('loss', 'Boxes.Investment.Status.Loss')}
			</select>
			<select id="invest-filter-mark" title="${FH.t('Boxes.Investment.Filter.MarkAll')}">
				${markOption('all', 'Boxes.Investment.Filter.MarkAll')}
				${markOption('any', 'Boxes.Investment.Filter.MarkAny')}
				${Investment.MarkColors.map(c => markOption(c, 'Boxes.Investment.Mark.' + c)).join('')}
			</select>
			<input id="invest-filter-text" type="text" placeholder="${FH.t('Boxes.Investment.Filter.Search')}" value="${FH.HTML.escapeHtml(f.text)}">
			<span id="invest-filter-fp" title="${FH.t('Boxes.Investment.Filter.FPDesc')}">FP
				<input id="invest-filter-fpmin" type="number" min="0" placeholder="min" value="${FH.HTML.escapeHtml(f.fpMin)}">–<input id="invest-filter-fpmax" type="number" min="0" placeholder="max" value="${FH.HTML.escapeHtml(f.fpMax)}">
			</span>
			<button id="invest-filter-reset" class="btn" title="${FH.t('Boxes.Investment.Filter.Reset')}">✕</button>
			<span id="invest-filter-count"></span>
			<button id="invest-compass-toggle" class="btn${Investment.ShowCompass ? ' btn-active' : ''}" title="${FH.HTML.Tooltip(FH.t('Boxes.Investment.Compass.Toggle'))}">◉</button>
		</div>`;
	},


	BindFilterBar: () => {
		$('#invest-filter').on('input change', 'select, input', () => {
			FH.Storage.setItem('InvestmentFilter', JSON.stringify({
				status: $('#invest-filter-status').val(),
				mark: $('#invest-filter-mark').val(),
				fpMin: $('#invest-filter-fpmin').val(),
				fpMax: $('#invest-filter-fpmax').val(),
				text: $('#invest-filter-text').val(),
			}));
			Investment.ApplyFilter();
		});

		$('#invest-look').on('click', () => {
			Investment.OnlyChanged = !Investment.OnlyChanged;
			Investment.Show();
		});

		$('#invest-compass-toggle').on('click', () => {
			let on = Investment.ShowCompass = !Investment.ShowCompass;
			$('#invest-compass-toggle').toggleClass('btn-active', on);
			$('#invest-compass').toggleClass('hide', !on);
		});

		$('#invest-filter-reset').on('click', () => {
			FH.Storage.removeItem('InvestmentFilter');
			Investment.OnlyChanged = false;
			$('#invest-look').removeClass('btn-active');
			$('#invest-filter-status, #invest-filter-mark').val('all');
			$('#invest-filter input').val('');
			Investment.ApplyFilter();
		});
	},


	/**
	 * Shows only rows matching the saved filter. Display only, nothing is sent to the game.
	 */
	ApplyFilter: () => {
		let f = Investment.GetFilter();
		let text = f.text.trim().toLowerCase();
		let $rows = $('#InvestmentTable tbody tr[data-status]');

		$('#InvestmentTable tbody tr.detailview, #InvestmentTable tbody tr.markview').remove();
		$rows.each(function () {
			let $row = $(this);
			let fp = Number($row.attr('data-fp'));
			let rowMark = $row.attr('data-mark');
			let match = (f.status === 'all' || $row.attr('data-status') === f.status)
				&& (f.mark === 'all' || (f.mark === 'any' ? rowMark !== '' : rowMark === f.mark))
				&& (f.fpMin === '' || fp >= Number(f.fpMin))
				&& (f.fpMax === '' || fp <= Number(f.fpMax))
				&& (text === '' || $row.attr('data-search').includes(text))
				&& (!Investment.OnlyChanged || Number($row.attr('data-grown')) > 0 || Number($row.attr('data-seen')) > 0);
			$row.toggleClass('filtered-out', !match);
		});

		// ✕ only while there is something to reset
		let range = f.fpMin !== '' || f.fpMax !== '';
		$('#invest-filter-mark').attr('data-mark', f.mark);
		$('#invest-filter-reset').toggleClass('hide', !(range || text !== '' || f.status !== 'all' || f.mark !== 'all' || Investment.OnlyChanged));

		$('#invest-filter-count').text(`${$rows.not('.filtered-out').length} / ${$rows.length}`);
	},


	/**
	 * Page compass: mini map of the in-game list (10 rows per page), unsafe rows as dots.
	 * Display only: helps to find the rows in the game window, nothing touches the game.
	 */
	RenderCompass: () => {
		let total = Object.keys(JSON.parse(FH.Storage.getItem('InvestmentPositions') || '{}')).length;
		let slots = {};
		$('#InvestmentTable tbody tr[data-status]').each(function () {
			let index = Number($(this).children('td.gbposition').attr('data-number'));
			if (index < 9999) slots[index] = $(this);
		});

		let h = [];
		for (let page = 0; page * 10 < total; page++) {
			h.push(`<div class="compass-page"><span class="compass-label">${page + 1}</span>`);
			for (let row = 0; row < 10; row++) h.push(Investment.BuildCompassDot(page * 10 + row, total, slots));
			h.push('</div>');
		}

		$('#invest-compass').html(h.length ? h.join('') : `<span class="compass-empty">${FH.t('Boxes.Investment.Compass.Empty')}</span>`);
		$('#invest-compass .compass-dot.unsafe').on('click', function () {
			let $row = $('#InvestmentTable tbody tr#' + $(this).attr('data-row'));
			if (!$row.length || $row.hasClass('filtered-out')) return;
			Investment.JumpTo($row);
		});
	},


	BuildCompassDot: (index, total, slots) => {
		if (index >= total) return '<span class="compass-dot empty"></span>';
		let $row = slots[index];
		let label = `${Math.floor(index / 10) + 1}/${index % 10 + 1}`;
		if (!$row || $row.attr('data-status') !== 'unsafe') return `<span class="compass-dot" title="${label}"></span>`;

		let player = $row.children('td').eq(1).attr('data-text') || '';
		let gb = $row.children('td.gbname-cell').attr('data-text') || '';
		let title = FH.HTML.escapeHtml(`${label} · ${player} · ${gb}`);
		return `<span class="compass-dot unsafe" data-row="${$row.attr('id')}" title="${title}"></span>`;
	},


	/**
	 * Game's own activity value (only for friends and guild members): 2 = active,
	 * 1 = less active, 0 = inactive (missing when offline for 8+ days).
	 * Returns null when the game provides no value (players outside friends and guild).
	 */
	/**
	 * Activity cell: game value (● / !) for friends and guild members, else the own estimate (hollow ring, fork module PlayerTrace).
	 */
	BuildActivityCell: (activity, playerId) => {
		if (activity) {
			return `<td class="is-number text-center activity-cell" data-number="${activity.value}" title="${activity.title}"><span class="activity-mark activity-${activity.value}">${activity.value >= 2 ? '●' : '!'}</span></td>`;
		}
		let est = typeof PlayerTrace !== 'undefined' ? PlayerTrace.Estimate(playerId) : null;
		if (!est) return `<td class="is-number text-center activity-cell" data-number="3"></td>`;
		return `<td class="is-number text-center activity-cell" data-number="${est.level + 0.5}" title="${FH.HTML.escapeHtml(est.title)}"><span class="activity-mark activity-est activity-${est.level}">○</span></td>`;
	},


	GetActivity: (player) => {
		if (!player || !(player.IsFriend || player.IsGuildMember)) return null;
		let activity = player.Activity;
		if (activity === undefined || activity === null) return null;
		activity = Math.max(0, Math.min(2, Number(activity)));
		return {
			value: activity,
			title: FH.t('Boxes.Investment.Activity.' + activity)
		};
	},


	/**
	 * Player name truncates with "…", the link icon stays visible behind it.
	 */
	BuildPlayerCell: (playerId, playerName, avatar) => {
		let name = FH.HTML.escapeHtml(playerName);
		let nameHtml = `<span class="pname">${name}</span>`;
		let url = FH.Main.GetPlayerLinkURL(playerId);
		let inner = url === '#' ? nameHtml : `<a class="external-link game-cursor player-link" href="${url}" target="_blank">${nameHtml}<span class="picon">${FH.Links.Icon}</span></a>`;
		return `<div class="player-ellipsis" title="${name}"><img src="${srcLinks.GetPortrait(avatar)}" alt="${name}">${inner}</div>`;
	},


	/**
	 * Keeps the column sort when the table is rebuilt (e.g. GB overview closed and opened again):
	 * remembers the clicked header and clicks it again after rendering, in the same direction.
	 */
	KeepSort: () => {
		let $heads = $('#InvestmentTable tr.sorter-header th');

		// the sorter listens on the table (later in the bubbling), so read its classes a moment after the click
		$heads.on('click', function () {
			let $th = $(this);
			if ($th.hasClass('no-sort')) return;
			setTimeout(() => FH.Storage.setItem('InvestmentSort', JSON.stringify({
				index: $heads.index($th),
				text: $th.text().trim(),
				dir: $th.hasClass('ascending') ? 'ascending' : 'descending'
			})), 0);
		});

		let saved = JSON.parse(FH.Storage.getItem('InvestmentSort') || 'null');
		if (!saved) return;
		let $th = $heads.eq(saved.index);
		// columns can move (settings): only re-sort if it is still the same header, never click ✓ (ticks all)
		if (!$th.length || $th.hasClass('no-sort') || $th.text().trim() !== saved.text) return;

		// the sorter flips the direction based on the current class: set the opposite first
		let numeric = $th.hasClass('is-number');
		$th.removeClass('ascending descending');
		if (numeric && saved.dir === 'ascending') $th.addClass('descending');
		if (!numeric && saved.dir === 'descending') $th.addClass('ascending');
		$th.trigger('click');
	},


	MarkColors: ['red', 'yellow', 'green', 'blue'],


	GetMarks: () => JSON.parse(FH.Storage.getItem('InvestmentMarks') || '{}'),


	/**
	 * Stores colour + note per player and GB (key survives level-ups). Local only.
	 */
	SaveMark: (key, mark) => {
		let marks = Investment.GetMarks();
		if (mark.color || mark.note) marks[key] = mark;
		else delete marks[key];
		FH.Storage.setItem('InvestmentMarks', JSON.stringify(marks));
	},


	BuildMarkIcon: (mark) => {
		let colorClass = mark.color ? ' mark-' + mark.color : '';
		let title = mark.note ? FH.HTML.escapeHtml(mark.note) : FH.t('Boxes.Investment.Mark.Desc');
		return `<span class="invest-mark${colorClass}" title="${title}">${mark.note ? '✎' : '●'}</span>`;
	},


	ToggleMarkEditor: ($row) => {
		if ($row.next('tr.markview').length) {
			$row.next('tr.markview').remove();
			return;
		}
		let mark = Investment.GetMarks()[$row.attr('data-key')] || {};
		let swatches = ['', ...Investment.MarkColors].map(c =>
			`<span class="mark-swatch${c ? ' mark-' + c : ''}${(mark.color || '') === c ? ' active' : ''}" data-color="${c}" title="${FH.t('Boxes.Investment.Mark.' + (c || 'none'))}">${c ? '' : '×'}</span>`
		).join('');

		let $editor = $(`<tr class="markview dark-bg"><td colspan="${$row.find('td').length}">
			${swatches}
			<input type="text" class="mark-note" placeholder="${FH.t('Boxes.Investment.Mark.Note')}" value="${FH.HTML.escapeHtml(mark.note || '')}">
		</td></tr>`).insertAfter($row);

		$editor.on('click', e => e.stopPropagation());
		$editor.on('click', '.mark-swatch', function () {
			// "×" removes colour and note together and closes the editor
			if (!$(this).attr('data-color')) {
				Investment.UpdateMark($row, { color: '', note: '' });
				$editor.remove();
				return;
			}
			$editor.find('.mark-swatch').removeClass('active');
			Investment.UpdateMark($row, { color: $(this).addClass('active').attr('data-color') });
			$editor.find('.mark-note').trigger('focus');
		});
		$editor.on('change', '.mark-note', function () {
			Investment.UpdateMark($row, { note: $(this).val().trim() });
		});
		// Enter saves and closes, Escape closes
		$editor.on('keydown', '.mark-note', function (e) {
			if (e.key === 'Enter' || e.key === 'Escape') e.stopPropagation();
			if (e.key === 'Enter') {
				Investment.UpdateMark($row, { note: $(this).val().trim() });
				$editor.remove();
			}
			else if (e.key === 'Escape') $editor.remove();
		});
		$editor.find('.mark-note').trigger('focus');
	},


	/**
	 * Saves a partial change and updates the row in place (no full re-render).
	 */
	UpdateMark: ($row, change) => {
		let key = $row.attr('data-key');
		let mark = Object.assign({}, Investment.GetMarks()[key], change);
		Investment.SaveMark(key, mark);

		Investment.MarkColors.forEach(c => $row.removeClass('mark-' + c));
		if (mark.color) $row.addClass('mark-' + mark.color);
		$row.attr('data-mark', mark.color || '');
		$row.find('td.gbmark').html(Investment.BuildMarkIcon(mark));

		$row.attr('data-search', $row.attr('data-search-base') + ' ' + (mark.note || '').toLowerCase());
	},


	/**
	 * Settings gear is tab-aware: render the panel for whichever tab is active.
	 */
	ShowInvestmentSettings: () => {
		if ($('.investment-tabs .horizontal li.active').hasClass('tab-mygbs')) {
			Investment.ShowMyGBsSettings();
		} else {
			Investment.ShowContributionsSettings();
		}
	},


	ShowContributionsSettings: () => {
		let c = [],
			InvestmentSettings = JSON.parse(FH.Storage.getItem('InvestmentSettings')),
			showEntryDate = (InvestmentSettings && InvestmentSettings.showEntryDate !== undefined) ? InvestmentSettings.showEntryDate : 0,
			showInvestmentIncreaseDate = (InvestmentSettings && InvestmentSettings.showInvestmentIncreaseDate !== undefined) ? InvestmentSettings.showInvestmentIncreaseDate : 0,
			showRestFp = (InvestmentSettings && InvestmentSettings.showRestFp !== undefined) ? InvestmentSettings.showRestFp : 0,
			showBlueprints = (InvestmentSettings && InvestmentSettings.showBlueprints !== undefined) ? InvestmentSettings.showBlueprints : 0,
			showMedals = (InvestmentSettings && InvestmentSettings.showMedals !== undefined) ? InvestmentSettings.showMedals : 0,
			showHiddenGb = (InvestmentSettings && InvestmentSettings.showHiddenGb !== undefined) ? InvestmentSettings.showHiddenGb : 0,
			removeUnsafeCalc = (InvestmentSettings && InvestmentSettings.removeUnsafeCalc !== undefined) ? InvestmentSettings.removeUnsafeCalc : 0,
			showStock = (InvestmentSettings && InvestmentSettings.showStock !== undefined) ? InvestmentSettings.showStock : 1,
			showProfitPercent = (InvestmentSettings && InvestmentSettings.showProfitPercent !== undefined) ? InvestmentSettings.showProfitPercent : 1,
			showDailyFp = (InvestmentSettings && InvestmentSettings.showDailyFp !== undefined) ? InvestmentSettings.showDailyFp : 1,
			showReturn = (InvestmentSettings && InvestmentSettings.showReturn !== undefined) ? InvestmentSettings.showReturn : 1,
			showinvestmentsautomatically = Settings.GetSetting('ShowInvestments');

		c.push(`<p>${FH.t('Boxes.Investment.Overview.AdditionalColumns')}:</p><input id="showentrydate" name="showentrydate" value="1" type="checkbox" ${(showEntryDate === 1) ? ' checked="checked"':''} /> <label for="showentrydate">${FH.t('Boxes.Investment.Overview.SettingsEntryTime')}</label><br>`);
		c.push(`<input id="showinvestmentincreasedate" name="showinvestmentincreasedate" value="1" type="checkbox" ${(showInvestmentIncreaseDate === 1) ? ' checked="checked"':''} /> <label for="showinvestmentincreasedate">${FH.t('Boxes.Investment.Overview.DateOfIncrease')}</label><br>`);
		c.push(`<input id="showrestfp" name="showrestfp" value="1" type="checkbox" ${(showRestFp === 1) ? ' checked="checked"':''} /> <label for="showrestfp">${FH.t('Boxes.Investment.Overview.SettingsRestFP')}</label><br>`);
		c.push(`<input id="showmedals" name="showmedals" value="1" type="checkbox" ${(showMedals === 1) ? ' checked="checked"':''} /> <label for="showmedals">${FH.t('General.Medals')}</label><br>`);
		c.push(`<input id="showblueprints" name="showblueprints" value="1" type="checkbox" ${(showBlueprints === 1) ? ' checked="checked"':''} /> <label for="showblueprints">${FH.t('Boxes.Investment.Overview.Blueprints')}</label><br>`);
		c.push(`<hr /><input id="showhiddengb" name="showhiddengb" value="1" type="checkbox" ${(showHiddenGb === 1) ? ' checked="checked"':''} /> <label for="showhiddengb">${FH.t('Boxes.Investment.Overview.SettingsHiddenGB')}</label><br>`);
		c.push(`<hr /><p>${FH.t('Boxes.Investment.Overview.SettingsTopBar')}:</p><input id="showstock" name="showstock" value="1" type="checkbox" ${(showStock === 1) ? ' checked="checked"':''} /> <label for="showstock">${FH.t('Boxes.Investment.StockDesc')}</label><br>`);
		c.push(`<input id="showprofitpercent" name="showprofitpercent" value="1" type="checkbox" ${(showProfitPercent === 1) ? ' checked="checked"':''} /> <label for="showprofitpercent">${FH.t('Boxes.Investment.ProfitPercentDesc')}</label><br>`);
		c.push(`<input id="showdailyfp" name="showdailyfp" value="1" type="checkbox" ${(showDailyFp === 1) ? ' checked="checked"':''} /> <label for="showdailyfp">${FH.t('Boxes.Investment.DailyFPDesc')}</label><br>`);
		c.push(`<input id="showreturn" name="showreturn" value="1" type="checkbox" ${(showReturn === 1) ? ' checked="checked"':''} /> <label for="showreturn">${FH.t('Boxes.Investment.ReturnDesc')}</label><br>`);
		c.push(`<input id="removeunsafecalc" name="removeunsafecalc" value="1" type="checkbox" ${(removeUnsafeCalc === 1) ? ' checked="checked"':''} /> <label for="removeunsafecalc">${FH.t('Boxes.Investment.Overview.SettingsUnsafeCalc')}</label>`);
		c.push(`<hr /><p class="activity-legend">${FH.t('Boxes.Investment.Activity.Legend')}<br>${FH.t('Boxes.PlayerTrace.Legend')}</p>`);
		c.push(`<hr /><input id="showinvestmentsautomatically" name="showinvestmentsautomatically" value="1" type="checkbox" ${(showinvestmentsautomatically === true) ? ' checked="checked"':''} /> <label for="showinvestmentsautomatically">${FH.t('Boxes.Settings.Autostart')}</label>`);
		c.push(`<p><button id="save-Investment-settings" class="btn saveSettings" onclick="Investment.SettingsSaveValues()">${FH.t('Boxes.Investment.Overview.SettingsSave')}</button></p>`);

		$('#InvestmentSettingsBox').html(c.join(''));
	},


	ShowMyGBsSettings: () => {
		let InvestmentSettings = JSON.parse(FH.Storage.getItem('InvestmentSettings')),
			showChangeBar = (InvestmentSettings && InvestmentSettings.showChangeBar !== undefined) ? InvestmentSettings.showChangeBar : 1;

		let c = [];
		c.push(`<input id="showchangebar" name="showchangebar" value="1" type="checkbox" ${(showChangeBar === 1) ? ' checked="checked"':''} /> <label for="showchangebar">${FH.t('Boxes.GreatBuildingsProgress.SettingsShowIcon')}</label>`);
		c.push(`<p><button id="save-mygbs-settings" class="btn saveSettings" onclick="Investment.SaveMyGBsSettings()">${FH.t('Boxes.Investment.Overview.SettingsSave')}</button></p>`);

		$('#InvestmentSettingsBox').html(c.join(''));
	},


	SaveMyGBsSettings: () => {
		let value = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');

		value['showChangeBar'] = $("#showchangebar").is(':checked') ? 1 : 0;

		FH.Storage.setItem('InvestmentSettings', JSON.stringify(value));

		$(`#InvestmentSettingsBox`).fadeToggle('fast', function () {
			$(this).remove();
			Investment.RefreshChangeBar();
		});
	},


	RefreshInvestmentDB: async (Investment) => {
		await IndexDB.addUserFromPlayerDictIfNotExists(Investment['playerId'], true);

		let CurrentInvest = await IndexDB.db.investhistory
			.where({
				playerId: Investment['playerId'],
				entity_id: Investment['entity_id']
			})
			.first();

		if (CurrentInvest === undefined)
		{
			await IndexDB.db.investhistory.add({
				playerId: Investment['playerId'],
				playerName: Investment['playerName'],
				Avatar: Investment['Avatar'],
				entity_id: Investment['entity_id'],
				city_entity_id: Investment['city_entity_id'],
				gbname: Investment['gbname'],
				level: Investment['level'],
				rank: Investment['rank'],
				currentFp: Investment['currentFp'],
				fphistory: Investment['fphistory'],
				current_progress: Investment['current_progress'],
				max_progress: Investment['max_progress'],
				profit: Investment['profit'],
				medals: Investment['medals'],
				blueprints: Investment['blueprints'],
				increase: Investment['increase'],
				ishidden: Investment['ishidden'],
				date: FH.Main.getCurrentDate()
			});
		}
		else {
			await IndexDB.db.investhistory.update(CurrentInvest.id, {
				currentFp: Investment['currentFp'],
				city_entity_id: Investment['city_entity_id'],
				gbname: Investment['gbname'],
				current_progress: Investment['current_progress'],
				profit: Investment['profit'],
				medals: Investment['medals'],
				blueprints: Investment['blueprints'],
				rank: Investment['rank'],
				fphistory: Investment['fphistory'],
				increase: Investment['increase'],
				ishidden: Investment['ishidden']
			});
		}
	},


	UpdateData: async (LGData, FullSync) => {

		let arcBoni = [FH.Main.ArkBonus, Boosts.Sums.contribution_boost_gold || 0];
		let allGB = await IndexDB.db.investhistory.where('id').above(0).keys();
		let UpdatedList = false;
		let playerSyncGbKeys = null;
		let forceFullUpdate = FH.Storage.getItem('InvestmentArcBonus') !== JSON.stringify(arcBoni);

		for (let i in LGData) {
			if (LGData.hasOwnProperty(i)) {
				let PlayerID = LGData[i]['player']['player_id'];
				if (PlayerID === FH.Player.ID) continue;
				// if update started from Player GB Overview
				// get all available investment from Storage to check if already leveled
				if (!FullSync && playerSyncGbKeys === null) {
					playerSyncGbKeys = await IndexDB.db.investhistory
						.filter(function (player) {
							return player.playerId === PlayerID;
						})
						.keys();
				}

				if (LGData[i]['forge_points'] === undefined) {
					continue;
				}

				let PlayerName = LGData[i]['player']['name'],
					Avatar = LGData[i]['player']['avatar'],
					EntityID = LGData[i]['entity_id'],
					GBEntityID = LGData[i].city_entity_id,
					GBName = LGData[i]['name'],
					GBLevel = LGData[i]['level'],
					CurrentFP = LGData[i]['forge_points'],
					CurrentProgress = LGData[i]['current_progress'],
					MaxProgress = LGData[i]['max_progress'],
					Rank = LGData[i]['rank'],
					increase = 0;
				let CurrentErtrag = 0.0;
				let Medals = 0;
				let Blueprints = 0;
				let Profit = 0;
				let GbhasUpdate = false;
				let arrfphistory = [];
				let isHidden = 0;
				let isGold = LGData[i]['currentTier']
					? LGData[i]['currentTier']['value'] === 'gold'
					: GreatBuildings.IsGoldTier(LGData[i]['city_entity_id'], GBLevel);
				let arc = 1 + (arcBoni[isGold ? 1 : 0] / 100);

				if (undefined !== LGData[i]['reward']) {
					Medals = FH.Main.round(LGData[i]['reward']['resources'] !== undefined && LGData[i]['reward']['resources']['medals'] !== undefined ?  LGData[i]['reward']['resources']['medals'] * arc : 0);
					Blueprints = FH.Main.round(Parts.GetBlueprintReward(LGData[i]['reward'], isGold ? 'gold' : null) * arc);
					CurrentErtrag = FH.Main.round(LGData[i]['reward']['strategy_point_amount'] !== undefined ? LGData[i]['reward']['strategy_point_amount'] * arc : 0);
					Profit = CurrentErtrag;
				}

				let CurrentGB = await IndexDB.db.investhistory
					.where({
						playerId: PlayerID,
						entity_id: EntityID
					})
					.first();

				// Remove GreatBuilding which has a new reinvestment and wasn't updated before
				if (CurrentGB !== undefined && CurrentGB['level'] !== GBLevel){
					await IndexDB.db.investhistory
						.where({
							playerId: PlayerID,
							entity_id: EntityID
						})
						.delete();
					CurrentGB = undefined;
				}

				// LG gefunden mit investierten FP => Wert bekannt
				if (CurrentGB !== undefined && CurrentGB['current_progress'] < CurrentProgress) {
					GbhasUpdate = true;
					increase = CurrentProgress - CurrentGB['current_progress'];

					let data = {
						current_progress: CurrentProgress,
						date: FH.Main.getCurrentDate(),
						increase: increase
					}

					let fphistory = JSON.parse(CurrentGB['fphistory']);
					for (let i in fphistory) {
						if (fphistory.hasOwnProperty(i)) {
							arrfphistory.push(fphistory[i]);
						}
					}

					arrfphistory.push(data);
				}

				if (CurrentGB !== undefined && FullSync) {
					allGB = Investment.remove_key_from_array(allGB, CurrentGB.id);
				}

				if (CurrentGB !== undefined && !FullSync && playerSyncGbKeys !== null) {
					playerSyncGbKeys = Investment.remove_key_from_array(playerSyncGbKeys, CurrentGB.id);
				}

				let isOutdated = CurrentGB !== undefined && (
					CurrentGB['profit'] !== Profit ||
					CurrentGB['medals'] !== Medals ||
					CurrentGB['blueprints'] !== Blueprints ||
					CurrentGB['currentFp'] !== CurrentFP ||
					CurrentGB['rank'] !== Rank
				);

				if(CurrentGB !== undefined && (CurrentGB['ishidden'] === undefined || CurrentGB['medals'] === undefined || CurrentGB['city_entity_id'] === undefined || forceFullUpdate || isOutdated)) {
					GbhasUpdate=true;
					
					if(!arrfphistory.length) {
						arrfphistory = JSON.parse(CurrentGB['fphistory']);
					}
					
					if(CurrentGB['ishidden'] !== undefined) {
						isHidden = CurrentGB['ishidden'];
					}
				}

				if (CurrentGB === undefined || GbhasUpdate) {
					UpdatedList = true;
					await Investment.RefreshInvestmentDB({
						playerId: PlayerID,
						playerName: PlayerName,
						Avatar: Avatar,
						entity_id: EntityID,
						city_entity_id: GBEntityID,
						gbname: GBName,
						level: GBLevel,
						rank: Rank,
						currentFp: CurrentFP,
						fphistory: JSON.stringify(arrfphistory),
						current_progress: CurrentProgress,
						max_progress: MaxProgress,
						profit: Profit,
						medals: Medals,
						blueprints: Blueprints,
						ishidden: isHidden,
						increase: increase
					});
				}
			}
		}

		// Delete leveled GBs in FullSync from GB Overview
		if (FullSync && allGB.length >= 1) {
			UpdatedList=true;
			await IndexDB.db.investhistory.where('id').anyOf(allGB).delete();
		}

		// Delete leveled GBs from GB Player Overview
		if (!FullSync && playerSyncGbKeys !== null && playerSyncGbKeys.length >= 1) {
			UpdatedList=true;
			await IndexDB.db.investhistory.where('id').anyOf(playerSyncGbKeys).delete();
		}

		if (UpdatedList && $('#Investment').length !== 0) {
			Investment.Show();
		}

		// Set Update Date + ArcBonus in local Storage
		if(FullSync){
			let InvestmentSettings = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');
			InvestmentSettings['lastupdate'] = FH.Main.getCurrentDate();
			FH.Storage.setItem('InvestmentSettings', JSON.stringify(InvestmentSettings));
			FH.Storage.setItem('InvestmentArcBonus', JSON.stringify(arcBoni));
		}
	},


	SwitchGBVisibility: async (id,state) => {

		id = parseInt(id);
		await IndexDB.db.investhistory.update(id, {
			ishidden: parseInt(state)
		});

	},


	ToggleHidden: () => {

		let value = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');

		value['showHiddenGb'] = 1 - value['showHiddenGb'];

		FH.Storage.setItem('InvestmentSettings', JSON.stringify(value));

		Investment.Show();
	},


	SettingsSaveValues: () => {

		let value = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');
		let autoOpen = false;

		value['showEntryDate'] = 0;
		value['showRestFp'] = 0;
		value['showBlueprints'] = 0;
		value['showMedals'] = 0;
		value['showHiddenGb'] = 0;
		value['removeUnsafeCalc'] = 0;
		value['showInvestmentIncreaseDate'] = 0;
		value['showStock'] = $("#showstock").is(':checked') ? 1 : 0;
		value['showProfitPercent'] = $("#showprofitpercent").is(':checked') ? 1 : 0;
		value['showDailyFp'] = $("#showdailyfp").is(':checked') ? 1 : 0;
		value['showReturn'] = $("#showreturn").is(':checked') ? 1 : 0;

		if ($("#showentrydate").is(':checked'))
			value['showEntryDate'] = 1;

		if ($("#showrestfp").is(':checked'))
			value['showRestFp'] = 1;

		if ($("#showmedals").is(':checked'))
			value['showMedals'] = 1;

		if ($("#showblueprints").is(':checked'))
			value['showBlueprints'] = 1;

		if ($("#showhiddengb").is(':checked'))
			value['showHiddenGb'] = 1;

		if ($("#removeunsafecalc").is(':checked'))
			value['removeUnsafeCalc'] = 1;

		if ($("#showinvestmentincreasedate").is(':checked'))
			value['showInvestmentIncreaseDate'] = 1;

		if ($("#showinvestmentsautomatically").is(':checked'))
			autoOpen = true;

		FH.Storage.setItem('ShowInvestments', autoOpen);

		FH.Storage.setItem('InvestmentSettings', JSON.stringify(value));

		$(`#InvestmentSettingsBox`).fadeToggle('fast', function () {
			$(this).remove();
			Investment.Show();
		});
	},


	remove_key_from_array: (arr, value) => {
		return arr.filter(function (ele) {
			return ele !== value;
		});
	},


	/**
	 * Daily FP production of the own city, computed locally from the city data
	 * (same value as in the player profile, no server request).
	 */
	GetDailyFP: () => {
		try {
			if (!Productions.ProfileDataLoaded) Productions.CalculateProfileData();
		} catch (e) {
			return 0;
		}
		return Math.round(Profile.fpProduction || 0);
	},


	showFPOverview: (startvalues) => {

		let Ertrag = Investment.Ertrag;
		let Einsatz = Investment.Einsatz;
		let Medals = Investment.Medals;
		let hiddenElements = Investment.HiddenElements;

		if(hiddenElements > 0)
		{
			$('#hidden-bar').removeClass('hide');
			$('#hidden-bar .hidden-elements').html(hiddenElements);
		}
		else {
			$('#hidden-bar').addClass('hide');
		}

		let investstart = (startvalues.investsto !== Einsatz) ? startvalues.investsto : 0;

		$('.invest-storage').easy_number_animate({
			start_value: investstart,
			end_value: Einsatz,
			duration: 750
		});

		let rewardstart = (startvalues.rewardsto !== Ertrag) ? startvalues.rewardsto : 0;

		$('.reward-storage').easy_number_animate({
			start_value: rewardstart,
			end_value: Ertrag,
			duration: 750
		});

		$('.stock-storage').text(FH.HTML.Format(StrategyPoints.AvailableFP));
		$('.profit-percent').text(Einsatz > 0 ? FH.HTML.Format(Math.round(Ertrag / Einsatz * 100)) + ' %' : '–');

		let sumReturn = Einsatz + Ertrag;
		let returnstart = (startvalues.returnsto !== sumReturn) ? startvalues.returnsto : 0;

		$('.return-storage').easy_number_animate({
			start_value: returnstart,
			end_value: sumReturn,
			duration: 750
		});

		let sumTotal = (StrategyPoints.AvailableFP + Ertrag + Einsatz);
		let totalstart = (startvalues.totalsto !== sumTotal) ? startvalues.totalsto : 0;

		$('.total-storage-invest').easy_number_animate({
			start_value: totalstart,
			end_value: sumTotal,
			duration: 750
		});

		let medalsstart = (startvalues.medalssto !== Medals) ? startvalues.medalssto : 0;

		if($("#total-medals").length !== 0) 
		{
			$('.total-medals-reward').easy_number_animate({
				start_value: medalsstart,
				end_value: Medals,
				duration: 750
			});

		}
	},


	/**
	 * Compares my own GB progress against the last visit, stores the new state and updates the change icon. 
	 * Owner donations are kept in sync via UpdateSnapshotEntities so they are not flagged as a change on the next load.
	 */
	CheckProgress: (ResponseData) => {
		let Entities = ResponseData?.city_map?.entities;
		if (!Entities) return;

		let StorageKey = 'GreatBuildingsSnapshot.' + (FH.Player?.ID || 'unknown');

		// Current state, keyed by cityentity_id (only one GB per city => unique)
		let Current = {};
		for (let Entity of Entities) {
			if (Entity.type !== 'greatbuilding') continue;
			let State = Entity.state || {};
			Current[Entity.cityentity_id] = {
				name: FH.Main.CityEntities?.[Entity.cityentity_id]?.name || Entity.cityentity_id,
				level: Entity.level,
				invested: State.invested_forge_points || 0,
				needed: State.forge_points_for_level_up || 0
			};
		}

		let Previous = null;
		try {
			Previous = JSON.parse(FH.Storage.getItem(StorageKey));
		} catch (e) { }

		// Save the state for the next visit
		FH.Storage.setItem(StorageKey, JSON.stringify(Current));

		// Full list of GBs; each entry is flagged as changed or not since the last visit
		let List = [];
		for (let ID in Current) {
			let C = Current[ID],
				P = Previous ? Previous[ID] : null;

			if (!P) { // newly built since the last visit (or nothing to compare on the first load)
				let NewlyBuilt = Previous !== null;
				List.push({ CeId: ID, Name: C.name, PrevLevel: NewlyBuilt ? null : C.level, NewLevel: C.level, PrevFP: NewlyBuilt ? 0 : C.invested, PrevNeeded: NewlyBuilt ? null : C.needed, NewFP: C.invested, Needed: C.needed, DeltaFP: NewlyBuilt ? C.invested : 0, Changed: NewlyBuilt });
				continue;
			}

			let LeveledUp = C.level !== P.level,
				HasChange = LeveledUp || C.invested > P.invested,
				// Same level: invested FP. Level-up: remainder to the old level + FP in the new level.
				DeltaFP = !HasChange ? 0 : (LeveledUp ? (P.needed - P.invested) + C.invested : C.invested - P.invested);

			List.push({ CeId: ID, Name: C.name, PrevLevel: P.level, NewLevel: C.level, PrevFP: P.invested, PrevNeeded: P.needed, NewFP: C.invested, Needed: C.needed, DeltaFP: DeltaFP, Changed: HasChange });
		}

		// Changed GBs first, then the rest; each group sorted by name
		List.sort((a, b) => (b.Changed - a.Changed) || a.Name.localeCompare(b.Name));
		Investment.ProgressList = List;
		Investment.ProgressTotal = List.reduce((sum, g) => sum + (g.Changed ? g.DeltaFP : 0), 0);

		Investment.RefreshChangeBar();

		// keep the My GBs tab in sync if the box is already open
		if ($('#invest-mygbs').length !== 0) Investment.ShowMyGBs();
	},


	/**
	 * Small clickable icon on the UI showing the total FP change across my GBs since the last visit. 
	 * Click opens the Investment box on the My GBs tab.
	 */
	RefreshChangeBar: () => {
		let InvestmentSettings = JSON.parse(FH.Storage.getItem('InvestmentSettings') || '{}');
		let showChangeBar = (InvestmentSettings && InvestmentSettings.showChangeBar !== undefined) ? InvestmentSettings.showChangeBar : 1;

		if (!showChangeBar) {
			FH.HammerBar.removeItem('gb-change-bar');
			return;
		}

		let Total = Investment.ProgressTotal || 0;

		FH.HTML.AddCssFile('investment'); // icon can show before the box is ever opened

		FH.HammerBar.setItem({
			id: 'gb-change-bar',
			maps: ['main'],
			content: `<img src="${srcLinks.get('/shared/icons/great_building.png', true)}" /><span class="gb-change-total">${Total > 0 ? '+' + FH.HTML.Format(Total) : ''}</span>`,
			title: FH.t('Boxes.GreatBuildingsProgress.SubTitle'),
			class: `clickable${Total > 0 ? ' has-change' : ''}`,
			onClick: () => Investment.BuildBox(true, 'mygbs')
		});
	},


	/**
	 * Renders the My GBs tab: every GB with changed ones first (see CheckProgress). Click a row to expand the per-player breakdown.
	 */
	ShowMyGBs: () => {
		let List = Investment.ProgressList;

		let h = [];

		h.push('<table class="foe-table slim">');
		h.push('<thead class="sticky"><tr>');
		h.push('<th>' + FH.t('Boxes.GreatBuildings.GreatBulding') + '</th>');
		h.push('<th>' + FH.t('Boxes.GreatBuildings.Level') + '</th>');
		h.push('<th>' + FH.t('Boxes.GreatBuildingsProgress.Progress') + '</th>');
		h.push('<th>' + FH.t('Boxes.GreatBuildingsProgress.DeltaFP') + '</th>');
		h.push('<th>' + FH.t('Boxes.GreatBuildingsProgress.MyFP') + '</th>');
		h.push('<th>' + FH.t('Boxes.GreatBuildingsProgress.Donators') + '</th>');
		h.push('</tr></thead><tbody>');

		// Per-GB contributor summary (my FP + donator count), only for GBs opened in-game this session
		let ContribStore = {};
		try { ContribStore = JSON.parse(FH.Storage.getItem('GreatBuildingsContributors.' + (FH.Player?.ID || 'unknown'))) || {}; } catch (e) { }

		for (let Entry of List) {
			h.push(`<tr class="gbprow${Entry.Changed ? ' changed' : ''}" data-ceid="${Entry.CeId}">`);
			h.push(Investment.BuildProgressRowCells(Entry, ContribStore[Entry.CeId]));
			h.push('</tr>');
		}

		h.push('</tbody></table>');

		$('#invest-mygbs').html(h.join('')).promise().done(function () {
			$('#invest-mygbs .gbprow').on('click', function () {
				Investment.ToggleContributors($(this));
			});
		});
	},


	/**
	 * Inner cells (name / level / progress bar / delta / my FP / donators) of one My GBs row.
	 * Contrib is this GB's captured contributor entry (or undefined if not opened in-game yet).
	 */
	BuildProgressRowCells: (Entry, Contrib) => {
		let LeveledUp = Entry.PrevLevel !== null && Entry.NewLevel !== Entry.PrevLevel,
			Invested = Entry.NewFP || 0,
			Needed = Entry.Needed || 0,
			Width = Needed > 0 ? Math.min(100, Invested / Needed * 100) : 100,
			LevelHtml = Entry.PrevLevel === null ? ('&ndash; &rarr; ' + Entry.NewLevel) : (LeveledUp ? (Entry.PrevLevel + ' &rarr; ' + Entry.NewLevel) : Entry.NewLevel);

		let Curr = Contrib && Contrib.curr ? Contrib.curr : null,
			MyId = FH.Player?.ID,
			MyFP = Curr ? ((MyId != null && Curr[MyId]) ? Curr[MyId].fp : 0) : null,
			Donators = Curr ? Object.keys(Curr).length : null;

		let c = [];
		c.push('<td>' + Entry.Name + '</td>');
		c.push('<td' + (LeveledUp ? ' class="leveled"' : '') + '>' + LevelHtml + '</td>');
		c.push(`<td class="progress"><div class="progbar" style="width: ${Width}%"></div> ${FH.HTML.Format(Invested)} / ${FH.HTML.Format(Needed)}</td>`);
		c.push('<td>' + (Entry.Changed ? '<strong class="success">' + (Entry.DeltaFP > 0 ? '+' : '') + FH.HTML.Format(Entry.DeltaFP) + '</strong>' : '') + '</td>');
		c.push('<td class="is-number text-center">' + (MyFP !== null ? FH.HTML.Format(MyFP) : '') + '</td>');
		c.push('<td class="is-number text-center">' + (Donators !== null ? Donators : '') + '</td>');
		return c.join('');
	},


	/**
	 * Expands/collapses the per-player contributor breakdown under a GB row.
	 */
	ToggleContributors: ($row) => {
		if ($row.next('tr.gbpdetail').length) {
			$row.next('tr.gbpdetail').remove();
			$row.removeClass('open');
			return;
		}

		$row.addClass('open');
		let ColSpan = $row.find('td').length;
		let d = [];
		d.push(`<tr class="gbpdetail dark-bg"><td colspan="${ColSpan}">`);
		d.push(Investment.BuildContributorsHtml($row.attr('data-ceid')));
		d.push('</td></tr>');
		$(d.join('')).insertAfter($row);
	},


	/**
	 * Builds the per-player contributor table for one GB from the captured rankings.
	 * Contributor data only exists once the GB has been opened in-game.
	 */
	BuildContributorsHtml: (CeId) => {
		let StorageKey = 'GreatBuildingsContributors.' + (FH.Player?.ID || 'unknown');
		let Store = {};
		try { Store = JSON.parse(FH.Storage.getItem(StorageKey)) || {}; } catch (e) { }

		let Entry = Store[CeId];
		if (!Entry || !Entry.curr) {
			return '<div class="gbp-note">' + FH.t('Boxes.GreatBuildingsProgress.NoContributors') + '</div>';
		}

		let Curr = Entry.curr,
			Prev = Entry.prev || {},
			HasBaseline = !!Entry.prevCapturedAt; // no baseline on first capture / after a level-up

		let Rows = Object.keys(Curr).map((Pid) => {
			let C = Curr[Pid],
				P = Prev[Pid];
			return { name: C.name, fp: C.fp, delta: HasBaseline ? C.fp - (P ? P.fp : 0) : 0 };
		});
		Rows.sort((a, b) => b.fp - a.fp);

		let Since = HasBaseline ? moment(Entry.prevCapturedAt).format(FH.t('DateTime')) : FH.t('Boxes.GreatBuildingsProgress.FirstVisit');

		let b = [];
		b.push('<div class="gbp-note">' + FH.t('Boxes.GreatBuildingsProgress.ContributorsSince').replace('__date__', Since) + '</div>');
		b.push('<table class="gbp-contrib">');
		b.push('<tr><th>' + FH.t('General.Player') + '</th><th>' + FH.t('Boxes.GreatBuildingsProgress.NewFP') + '</th><th>' + FH.t('Boxes.GreatBuildingsProgress.DeltaFP') + '</th></tr>');

		for (let R of Rows) {
			b.push('<tr' + (R.delta > 0 ? ' class="gbp-new"' : '') + '><td>' + R.name + '</td><td>' + FH.HTML.Format(R.fp) + '</td><td>' + (R.delta > 0 ? '<strong class="success">+' + FH.HTML.Format(R.delta) + '</strong>' : '') + '</td></tr>');
		}

		b.push('</table>');
		return b.join('');
	},


	/**
	 * Re-renders the expanded contributor breakdown of one GB in the open My GBs tab.
	 */
	RefreshContributors: (CeId) => {
		if ($('#invest-mygbs').length === 0) return; // tab not rendered

		let $detail = $('#invest-mygbs .gbprow[data-ceid="' + CeId + '"]').next('tr.gbpdetail');
		if (!$detail.length) return; // row not expanded => next open reads storage anyway

		$detail.children('td').html(Investment.BuildContributorsHtml(CeId)); // outer cell only, not the nested table's
	},


	/**
	 * Keeps the snapshot in sync with owner donations (CityMapService.updateEntity), so dropping FP on my own GB 
	 * is not reported as a change on the next load.
	 */
	UpdateSnapshotEntities: (Entities) => {
		if (!Array.isArray(Entities)) return;

		let StorageKey = 'GreatBuildingsSnapshot.' + (FH.Player?.ID || 'unknown');
		let Snapshot = null;
		try { Snapshot = JSON.parse(FH.Storage.getItem(StorageKey)); } catch (e) { }
		if (!Snapshot) return; // no baseline yet => CheckProgress seeds it on the next load

		let Changed = false;
		for (let Entity of Entities) {
			if (Entity.type !== 'greatbuilding') continue;
			if (Entity.player_id !== undefined && Entity.player_id !== FH.Player.ID) continue; // another player's GB

			let State = Entity.state || {},
				Invested = State.invested_forge_points || 0,
				Needed = State.forge_points_for_level_up || 0;

			Snapshot[Entity.cityentity_id] = {
				name: FH.Main.CityEntities?.[Entity.cityentity_id]?.name || Entity.cityentity_id,
				level: Entity.level,
				invested: Invested,
				needed: Needed
			};
			Changed = true;
			// Silent: my own donation must not show up in the icon/list. Only the baseline
			// is synced so it also isn't counted as a change on the next load.
		}

		if (Changed) FH.Storage.setItem(StorageKey, JSON.stringify(Snapshot));
	},


	/**
	 * Remembers the own GB entity from a CityMapService.updateEntity within the current
	 * batch, so the contributor rankings that follow can be tied to it. Cleared on the next microtask.
	 */
	StashOwnGB: (Entities) => {
		if (!Array.isArray(Entities)) return;

		for (let Entity of Entities) {
			if (Entity.type !== 'greatbuilding') continue;
			if (Entity.player_id !== undefined && Entity.player_id !== FH.Player.ID) continue;

			Investment.LastOwnGBEntity = { CeId: Entity.cityentity_id, Level: Entity.level };
			Promise.resolve().then(() => { Investment.LastOwnGBEntity = null; });
			break;
		}
	},


	/**
	 * Captures the contributor rankings of one of my own GBs (opened or contributed to in-game). 
	 * Stores current + previous-visit maps per cityentity_id so the breakdown can show 
	 * who contributed since the last visit; the baseline is frozen per visit.
	 */
	CaptureContributors: (Rankings, PostData) => {
		if (!Array.isArray(Rankings)) return;

		let CeId, Level;

		// Primary: the own GB entity from the updateEntity in this same batch
		if (Investment.LastOwnGBEntity) {
			CeId = Investment.LastOwnGBEntity.CeId;
			Level = Investment.LastOwnGBEntity.Level;
		}
		// Fallback: resolve the numeric map entity id carried in the request
		else if (Array.isArray(PostData)) {
			let Req = PostData.find((p) => p && p.requestClass === 'GreatBuildingsService' &&
				(p.requestMethod === 'getConstruction' || p.requestMethod === 'contributeForgePoints'));
			if (Req && Array.isArray(Req.requestData)) {
				for (let v of Req.requestData) {
					let e = FH.Main.CityMapData?.[v];
					if (e && e.type === 'greatbuilding') { CeId = e.cityentity_id; Level = e.level; break; }
				}
			}
		}

		if (CeId === undefined) return; // not one of my own GBs (e.g. another player's)

		let Players = {};
		for (let Row of Rankings) {
			let Pid = Row?.player?.player_id;
			if (Pid === undefined) continue; // "No contributor yet" placeholder slots
			// Own donations are listed here too; only the gb-change-bar ignores them (UpdateSnapshotEntities).
			Players[Pid] = { name: Row.player.name, fp: Row.forge_points || 0 };
		}

		let StorageKey = 'GreatBuildingsContributors.' + (FH.Player?.ID || 'unknown');
		let Store = {};
		try { Store = JSON.parse(FH.Storage.getItem(StorageKey)) || {}; } catch (e) { }

		let Existing = Store[CeId];
		let Prev, PrevAt;
		if (Existing && Existing.level === Level && Existing.visit === Investment.VisitTime) {
			Prev = Existing.prev || {};       // same visit => keep the frozen baseline
			PrevAt = Existing.prevCapturedAt || null;
		} else if (Existing && Existing.level === Level) {
			Prev = Existing.curr || {};       // new visit => last visit's state becomes the baseline
			PrevAt = Existing.capturedAt || null;
		} else {
			Prev = {};                        // first capture or a level-up => fresh baseline
			PrevAt = null;
		}

		Store[CeId] = {
			level: Level,
			visit: Investment.VisitTime,
			capturedAt: FH.Main.getCurrentDate(),
			prevCapturedAt: PrevAt,
			curr: Players,
			prev: Prev
		};

		FH.Storage.setItem(StorageKey, JSON.stringify(Store));

		Investment.RefreshContributors(CeId); // update the open My GBs tab, if any
	}

};
