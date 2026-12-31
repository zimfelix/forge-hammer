/*
 * Copyright (C) 2026 FoE-Helper team - All Rights Reserved
 * Copyright (C) 2026 Forge Hammer - All Rights Reserved
 * Licensed under AGPL - see LICENSE.md for details.
 */

// GB List: FP paid into the GB of another player
FH.proxy.addHandler('GreatBuildingsService', 'contributeForgePoints', (data, postData) => {
	let request = (Array.isArray(postData) ? postData : []).find(p => p?.requestClass === 'GreatBuildingsService' && p.requestMethod === 'contributeForgePoints')?.requestData;
	if (Array.isArray(data.responseData) && Array.isArray(request)) Calculator.PaidToPay(request[1], request[0]);
});

let Calculator = {
	ForderBonus: 90,
    PlayerName: undefined,
    LastPlayerID: 0,
    PlayInfoSound: false,
	LastRecurringQuests: undefined,
	ForderBonusPerConversation: true,
	FavoriteBonus: null,
	AutoOpen: FH.Storage.getItem('CalcAutoOpen') || false,
	OwnPartClose: false,
	DefaultButtons: { copper: [80, 90, 100, 'contribution_boost'], gold: [10, 20, 'contribution_boost_gold']},
	ClanId: null,
	ClanName: null,
	RankState: {
		NOT_POSSIBLE:    'NotPossible',
		ALREADY_CONTRIBUTED:    'AlreadyContributed',
		PROFIT:          'Profit',
		WORSE_PROFIT:    'WorseProfit',
		NEGATIVE_PROFIT: 'NegativeProfit',
		LEVEL_WARNING:   'LevelWarning',
		SELF:            'Self',
	},
	ConversationContent: null,
	ConversationContentNew: null,
	ConversationContentBeforeSend: null,
	ReadyToOpen: false,
	ToPay: [], // GB List: { line, cut: length of the part still in the message, done }

	Show: (action = "") => {
		$('.tooltip').remove();
		Calculator.ForderBonusPerConversation = (FH.Storage.getItem('CalculatorForderBonusPerConversation') !== 'false');

        let spk = FH.Storage.getItem('CalculatorTone');

		if (spk === null) {
			FH.Storage.setItem('CalculatorTone', 'false');
			Calculator.PlayInfoSound = false;

		} else {
			Calculator.PlayInfoSound = (spk !== 'false');
		}

		FH.HTML.AddCssFile('calculator');

		Calculator.CurrentPlayer = parseInt(FH.Storage.getItem('current_player_id'));		

        Calculator.ShowBody();
	},

	GetForderBonusStorageKey: (PerConversation = true) => {
		let Key = 'CalculatorForderBonus' + (FH.Main.CurrentGB.Tier === 'gold' ? '_gold' : '');
		if (PerConversation && Calculator.ForderBonusPerConversation && FH.Main.OpenConversation) Key += '_' + FH.Main.OpenConversation.id;
		return Key;
	},

	ShowBody: () => {
		let ForderBonusKey = null,
			UseOwnBoost = false;

		for (let StorageKey of [Calculator.GetForderBonusStorageKey(true), Calculator.GetForderBonusStorageKey(false)]) {
			let StorageValue = FH.Storage.getItem(StorageKey);
			if (StorageValue !== null) {
				Calculator.ForderBonus = parseFloat(StorageValue);
				ForderBonusKey = StorageKey;
				break;
			}
		}

		if (ForderBonusKey !== null) {
			UseOwnBoost = (FH.Storage.getItem(ForderBonusKey + '_OwnBoost') === 'true');
		}
		else {
			// use defaults
			UseOwnBoost = (FH.Main.CurrentGB.Tier === 'gold');
			Calculator.ForderBonus = 85;
		}

		let PlayerID = FH.Main.CurrentGB.Entity.player_id,
			IsFavorite = Parts.IsFavorite(PlayerID),
            h = [];

		if (IsFavorite && Calculator.FavoriteBonus?.Key === Parts.GetFavoriteBoostKey()) Calculator.ForderBonus = Calculator.FavoriteBonus.Value;
		else if (UseOwnBoost || IsFavorite) Calculator.ForderBonus = Parts.GetContributionBoost();

        // If the player has changed, then reset BuildingName/PlayerName
		if (PlayerID !== Calculator.LastPlayerID) {
			Calculator.PlayerName = undefined;
			Calculator.ClanId = undefined;
			Calculator.ClanName = undefined;
		}

		if (Calculator.PlayerName === undefined && FH.Players.Dict[PlayerID] !== undefined) {
			Calculator.PlayerName = FH.Players.Dict[PlayerID].PlayerName;
		}
		if (FH.Players.Dict[PlayerID] !== undefined && FH.Players.Dict[PlayerID].ClanName !== undefined) {
			Calculator.ClanId = FH.Players.Dict[PlayerID].ClanId;
			Calculator.ClanName = FH.Players.Dict[PlayerID].ClanName;
		}

        // BuildingName could not be loaded from the BuildingInfo
		let BuildingName = FH.Main.CityEntities[FH.Main.CurrentGB.Entity['cityentity_id']]['name'];
		// a finished level opened in the game: show that one, not the current level
		let Level = (FH.Main.CurrentGB.isPreviousLevel ? FH.Main.CurrentGB.FromLevel : FH.Main.CurrentGB.Entity.level) || 0;
		let MaxLevel = (FH.Main.CurrentGB.Entity.max_level || 0);
		let Tier = FH.Main.CurrentGB.Tier;

		h.push(`<div id="gbCalc" class="gbTier-${Tier}">
				<div class="header text-center dark-bg p5">
					<h1>${BuildingName}</h1>
					<div class="gbLevels">${Level} &rarr; ${(Level + 1)} &middot; ${FH.t('Boxes.Calculator.MaxLevel')}: ${MaxLevel}</div>`);
 
			if (Calculator.PlayerName) {
				h.push(`<span class="player-name">
					<span class="activity activity_${FH.Players.Dict[PlayerID]['Activity']}"></span>
					${FH.Main.GetPlayerLink(PlayerID, Calculator.PlayerName)} ${Parts.GetFavoriteButton(PlayerID)}`);

				if (Calculator.ClanName) {
					h.push(`<br> <span class="text-smaller">${FH.Main.GetGuildLink(Calculator.ClanId, Calculator.ClanName)}</span>`);
				}

				h.push(`</span></strong>`);
			}

		// different arc bonus-buttons
		let investmentSteps = Tier === 'gold' ? [10, 20, Boosts.Sums.contribution_boost_gold] : [80, 90, 100, Boosts.Sums.contribution_boost],
			customButtons =  Tier === 'gold' ? FH.Storage.getItem('CustomCalculatorGoldButtons') : FH.Storage.getItem('CustomCalculatorButtons');

		if(customButtons) {
			investmentSteps = [];
			let bonuses = Parts.GetButtonValues(customButtons, Tier === 'gold' ? 'gold' : 'copper');

			bonuses.forEach(bonus => {
				if (bonus === 'ark' || bonus === 'contribution_boost' || bonus === 'contribution_boost_gold') 
					investmentSteps.push(Parts.GetContributionBoost());
				else 
					investmentSteps.push(bonus);
			})
		}

		h.push(`<div class="costFactorWrapper">
				<div class="btn-group">`);
			investmentSteps = investmentSteps.filter((item, index) => investmentSteps.indexOf(item) === index); //Remove duplicates
			investmentSteps.sort((a, b) => a - b);
			investmentSteps.forEach(bonus => {
				h.push(`<button class="btn btn-mid btn-toggle-arc ${(bonus === Calculator.ForderBonus ? 'btn-active' : '')}${(bonus === Parts.GetContributionBoost() ? ' arkBonus' : '')}" data-value="${bonus}">${bonus}%</button>`);
			});
		
		h.push(`<span data-original-title="${FH.t('Boxes.Calculator.FriendlyInvestment')} x%">  <input type="number" id="costFactor" step="0.1" min="12" max="200" value="${Calculator.ForderBonus}"></span>`);

        h.push(`</div>
				</div>
			</div>
				
		<table id="costTableFordern" style="width:100%" class="foe-table"> </table>`);

        // how much is missing to level up?
		let rest = FH.Main.CurrentGB.Entity['state']['forge_points_for_level_up'] - FH.Main.CurrentGB.Rankings.reduce((acc,entry)=>acc+(entry?.forge_points|0),0);

		if (!FH.Main.CurrentGB.isPreviousLevel) {
			h.push('<div class="text-center dark-bg p5 text-smaller"><em>' + FH.t('Boxes.Calculator.Up2LevelUp') + ': <span id="up-to-level-up">' + FH.HTML.Format(rest) + '</span> ' + FH.t('Boxes.Calculator.FP') + '</em>');

			h.push(Calculator.GetRecurringQuestsLine(Calculator.PlayInfoSound));

			h.push('</div>');
		}

        $('#OwnPartBox').find('.tooltip').remove();

        // level is not unlocked yet
		if (FH.Main.CurrentGB.Entity['level'] === FH.Main.CurrentGB.Entity['max_level']) {
            $('#OwnPartBox').find('#OwnPartBoxBody').append($('<div />').addClass('lg-not-possible').attr('data-text', FH.t('Boxes.Calculator.LGNotOpen')));
		}

		// no street connection
		else if (FH.Main.CurrentGB.Entity['connected'] === undefined) {
            $('#OwnPartBox').find('#OwnPartBoxBody').append($('<div />').addClass('lg-not-possible').attr('data-text', FH.t('Boxes.Calculator.LGNotConnected')));
        }
		h.push('</div>');

		$('#OwnPartBoxBody').html(h.join(''));

		Calculator.BuildTable();
	},


	/**
	 * The table body with all functions
	 */
	BuildTable: ()=> {
		let h = [];

		// load different table for previous levels
		if (FH.Main.CurrentGB.isPreviousLevel) {
			h.push(Calculator.BuildTableForPrevLevel());
			
			$('#costTableFordern').html(h.join(''));

			$('[data-original-title]').tooltip({
				html: true,
				container: 'body'
			});
			return;
		}

		let bestRate = 999999,
			arcMultiplier = 1 + (Parts.GetContributionBoost() / 100),
			donorArcMultiplier = 1 + (Calculator.ForderBonus / 100);

		let selfRankIndex,
			selfContribution = 0;

		// Step through ranks, search for own contribution
		for (let i = 0; i < FH.Main.CurrentGB.Rankings.length; i++) {
			const entry = FH.Main.CurrentGB.Rankings[i];
			if (entry.player.player_id !== undefined && entry.player.player_id === FH.Player.ID) {
				selfRankIndex = i;
				selfContribution = (isNaN(parseInt(entry.forge_points))) ? 0 : parseInt(entry.forge_points);
				break;
			}
		}

		// Pre-calculate values that don't change per iteration
		const currentFP = FH.Main.CurrentGB.Rankings.reduce((acc, entry) => acc + (entry?.forge_points | 0), 0) - selfContribution;
		const totalFP = FH.Main.CurrentGB.Entity.state.forge_points_for_level_up;
		const remainingFP = totalFP - currentFP;

		const ranks = [];

		let bestProfit = -999999,
			lastSafeRankCost = undefined;

		for (let i = 0; i < FH.Main.CurrentGB.Rankings.length; i++) {
			const entry = FH.Main.CurrentGB.Rankings[i];
			if (entry.rank === undefined || entry.rank === -1) continue;
			if (entry.reward === undefined) break;

			let rankIndex = entry.rank - 1,
				isSelf = false;

			ranks[rankIndex] = {
				donorState:    undefined, // NotPossible / WorseProfit / Self / NegativeProfit / LevelWarning / Profit
				safeState:     undefined, // NotPossible / WorseProfit / Self / NegativeProfit / LevelWarning / Profit
				fpNetReward:   0,
				fpGrossReward: 0,
				bpReward:      0,
				bpTier:		   'copper',
				medalReward:   0,
				donorFpReward: 0,
				donorRankCost: undefined,
				safeRankCost:  undefined,
				contribution:  0,
				ownPaid:       selfContribution, // counts for every place
			};

			const rank = ranks[rankIndex];

			if (entry.reward.strategy_point_amount !== undefined)
				rank.fpNetReward = FH.Main.round(entry.reward.strategy_point_amount);

			rank.bpReward = Parts.GetBlueprintReward(entry.reward);
			rank.bpTier = FH.Main.CurrentGB.Tier === 'gold' ? 'gold' : 'copper';

			if (entry.reward.resources?.medals !== undefined)
				rank.medalReward = FH.Main.round(entry.reward.resources.medals);

			rank.fpGrossReward  = FH.Main.round(rank.fpNetReward * arcMultiplier);
			rank.bpReward       = FH.Main.round(rank.bpReward * arcMultiplier);
			rank.medalReward    = FH.Main.round(rank.medalReward * arcMultiplier);
			rank.donorFpReward  = FH.Main.round(rank.fpNetReward * donorArcMultiplier);

			if (selfRankIndex !== undefined && i > selfRankIndex) {
				rank.donorState = Calculator.RankState.NOT_POSSIBLE;
				rank.safeState  = Calculator.RankState.NOT_POSSIBLE;
				continue;
			}

			if (entry.player.player_id !== undefined && entry.player.player_id === FH.Player.ID)
				isSelf = true;

			if (entry.forge_points !== undefined)
				rank.contribution = entry.forge_points;

			if (isSelf) {
				rank.donorState = Calculator.RankState.SELF;
				rank.safeState  = Calculator.RankState.SELF;

				for (let j = i + 1; j < FH.Main.CurrentGB.Rankings.length; j++) {
					// Self or deleted player? 
					const nextEntry = FH.Main.CurrentGB.Rankings[j];
					if (nextEntry.rank !== undefined && nextEntry.rank !== -1 && nextEntry.forge_points !== undefined) {
						rank.safeRankCost = FH.Main.round((nextEntry.forge_points + remainingFP) / 2);
						break;
					}
				}

				if (rank.safeRankCost === undefined)
					rank.safeRankCost = FH.Main.round(remainingFP / 2); // No contribution found => remaining / 2

				rank.donorRankCost = Math.max(rank.donorFpReward, rank.safeRankCost);
			}
			else {
				rank.safeRankCost  = FH.Main.round((rank.contribution + remainingFP) / 2);
				rank.donorRankCost = Math.max(rank.donorFpReward, rank.safeRankCost);
				rank.donorRankCost = Math.min(rank.donorRankCost, remainingFP); // Cap at remainingFP to avoid levelling the building

				// Rank already taken
				if (rank.safeRankCost <= rank.contribution) {
					rank.donorState    = Calculator.RankState.NOT_POSSIBLE;
					rank.safeState     = Calculator.RankState.NOT_POSSIBLE;
					rank.donorRankCost = 0;
					rank.safeRankCost  = 0;
					continue;
				}

				if (rank.donorRankCost === remainingFP)
					rank.donorState = Calculator.RankState.LEVEL_WARNING;
				else if (rank.donorRankCost <= rank.donorFpReward)
					rank.donorState = Calculator.RankState.PROFIT;
				else
					rank.donorState = Calculator.RankState.NEGATIVE_PROFIT;

				if (rank.safeRankCost === remainingFP)
					rank.safeState = Calculator.RankState.LEVEL_WARNING;
				else if (rank.fpGrossReward < rank.safeRankCost)
					rank.safeState = Calculator.RankState.NEGATIVE_PROFIT;
				else
					rank.safeState = Calculator.RankState.PROFIT;

				// Same cost as previous rank => not claimable
				if (lastSafeRankCost !== undefined && rank.safeRankCost === lastSafeRankCost) {
					rank.donorState    = Calculator.RankState.NOT_POSSIBLE;
					rank.donorRankCost = undefined;
					rank.safeState     = Calculator.RankState.NOT_POSSIBLE;
					rank.safeRankCost  = undefined;
					continue;
				}
				else {
					lastSafeRankCost = rank.safeRankCost;
				}

				const currentProfit = rank.fpGrossReward - rank.safeRankCost;
				if (currentProfit > bestProfit) {
					if (rank.safeState !== Calculator.RankState.LEVEL_WARNING)
						bestProfit = currentProfit;
				}
				else {
					rank.safeState  = Calculator.RankState.WORSE_PROFIT;
					rank.donorState = Calculator.RankState.WORSE_PROFIT;
				}
			}
		}

		h.push(`<thead><tr>
			<th>#</th>
			<th><span class="forgepoints" title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.Commitment'))}"></span></th>
			<th><b title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.SafeCost'))}">${FH.t('Boxes.Calculator.SafeShort')}</b></th>
			<th><b title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.ResultDesc'))}">+/-</b></th>
			<th><b title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.TotalDesc'))}">Σ</b></th>`);
			h.push('<th><b title="' + FH.HTML.Tooltip(FH.t('Boxes.Calculator.RatioDesc')) + '">%</b></th>');
			h.push('<th><span class="blueprint" title="' + FH.HTML.Tooltip(FH.t('Boxes.Calculator.BPs')) + '"></span></th>');
		h.push('</tr></thead>');

		for (let rankIndex = 0; rankIndex < ranks.length; rankIndex++) {
			const rank = ranks[rankIndex];

			let donorCosts = (rank.donorState === Calculator.RankState.SELF ? rank.contribution : rank.donorFpReward),
				safeCosts  = (rank.safeState  === Calculator.RankState.SELF ? rank.contribution : rank.safeRankCost);

			let donorProfit   = rank.fpGrossReward - donorCosts,
				donorRankDiff = (rank.donorRankCost !== undefined ? rank.donorRankCost - rank.donorFpReward : 0),
				rate          = (rank.fpNetReward > 0 ? FH.Main.round(safeCosts / rank.fpNetReward * 1000) / 10 : 0);

			if (rank.safeState !== Calculator.RankState.SELF && rate > 0) {
				if (rate < bestRate) {
					bestRate = rate;
					let bestRateNetFP  = rank.fpNetReward,
						bestRateInvest = rank.safeRankCost;
				}
			}

			let rowClass,
				rankText    = rankIndex + 1,
				rankTooltip = [],

				contributionClass   = (rank.donorFpReward - selfContribution > StrategyPoints.AvailableFP ? 'error' : ''),
				contributionText    = FH.HTML.Format(rank.donorFpReward) + (donorRankDiff < 0 ? Calculator.FormatForderRankDiff(donorRankDiff) : ''),
				contributionTooltip = [FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTForderCosts'), { 'nettoreward': rank.fpNetReward, 'forderfactor': (100 + Calculator.ForderBonus), 'costs': rank.donorFpReward })],

				profitTooltip;

			if (rank.donorFpReward - selfContribution > StrategyPoints.AvailableFP) {
				contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTForderFPStockLow'), { 'fpstock': StrategyPoints.AvailableFP, 'costs': rank.donorFpReward - selfContribution, 'tooless': (rank.donorFpReward - selfContribution - StrategyPoints.AvailableFP) }));
			}

			if (donorProfit >= 0) {
				profitTooltip = [FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTProfit'), { 'nettoreward': rank.fpNetReward, 'arcfactor': (100 + Parts.GetContributionBoost()), 'bruttoreward': rank.fpGrossReward, 'safe': rank.safeRankCost, 'costs': rank.donorFpReward, 'profit': donorProfit })]
			}
			else {
				profitTooltip = [FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTLoss'), { 'nettoreward': rank.fpNetReward, 'arcfactor': (100 + Parts.GetContributionBoost()), 'bruttoreward': rank.fpGrossReward, 'safe': rank.safeRankCost, 'costs': rank.donorFpReward, 'loss': 0 - donorProfit })]
			}

			if (rank.donorState === Calculator.RankState.SELF) {
				// same colours as a place without own FP: they only tell whether it pays off
				if (rank.contribution < rank.donorFpReward) {
					contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTPaidTooLess'), { 'paid': rank.contribution, 'topay': rank.donorFpReward, 'tooless': rank.donorFpReward - rank.contribution }));
				}
				else if (rank.contribution > rank.donorFpReward) {
					contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTPaidTooMuch'), { 'paid': rank.contribution, 'topay': rank.donorFpReward, 'toomuch': rank.contribution - rank.donorFpReward }));
				}

				if (donorRankDiff > 0 && rank.contribution < rank.donorRankCost) {
					contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTForderNegativeProfit'), { 'fpcount': donorRankDiff, 'totalfp': rank.donorRankCost }));
				}
				else if (donorRankDiff < 0) {
					contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTLevelWarning'), { 'fpcount': (0 - donorRankDiff), 'totalfp': rank.donorRankCost }));
				}

			}
			else if (rank.donorState === Calculator.RankState.NEGATIVE_PROFIT) {
				contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTForderNegativeProfit'), { 'fpcount': donorRankDiff, 'totalfp': rank.donorRankCost }));
			}
			else if (rank.donorState === Calculator.RankState.LEVEL_WARNING) {
				contributionTooltip.push(FH.t('Boxes.Calculator.LevelWarning'));

				if (donorRankDiff < 0) {
					Calculator.PlaySound();
					contributionTooltip.push(FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTLevelWarning'), { 'fpcount': (0 - donorRankDiff), 'totalfp': rank.donorRankCost }));
				}
			}
			else if (rank.donorState === Calculator.RankState.PROFIT) {
				Calculator.PlaySound();
			}
			else {
				contributionText = FH.HTML.Format(rank.donorFpReward);
				profitTooltip = [];
			}

			// background: grey = cannot be taken, red / green = result from now on, yellow = pays off but levels the building,
			// blue = own place is safe, nothing left to decide
			let result = Calculator.Result(rank);
			if (!result)
				rowClass = 'text-grey';
			else if (result.missing === 0)
				rowClass = 'place-safe';
			else if (result.profit < 0)
				rowClass = 'bg-red';
			else
				rowClass = (rank.safeState === Calculator.RankState.LEVEL_WARNING ? 'bg-yellow' : 'bg-green');
			if (rank.safeState === Calculator.RankState.SELF)
				rowClass += ' own-place';

			h.push(`<tr class="text-center ${rowClass}">
				<td class="rank-number">${rankText}</td>
				<td>
					<strong class="${contributionClass} td-tooltip copy-fp clickable" data-copy="${rank.donorFpReward}" data-original-title="${FH.HTML.Tooltip(contributionTooltip.join('<br>'))}">${contributionText}</strong>
				</td>
				${Calculator.BuildSafeCostCell(rank)}
				${Calculator.BuildProfitCell(rank, profitTooltip.join('<br>'))}
				${Calculator.BuildTotalCell(rank)}
				${Calculator.BuildRatioCell(rank)}
				<td class="bpTier ${rank.bpTier}"><strong>${FH.HTML.Format(rank.bpReward)}</strong></td>
			</tr>`);
		}

		$('#costTableFordern').html(h.join(''));

		$('[data-original-title]').tooltip({
			html: true,
			container: 'body'
		});
	},


	/**
	 * Result of a place, seen from now on: cost = FP still to pay until it is safe, profit = reward - cost.
	 * Own FP already in the building are gone either way and do not count. Once it is safe the result is final,
	 * then the paid FP are the cost. Undefined if the place cannot be taken.
	 */
	Result: (rank) => {
		if (!rank.safeRankCost) return undefined;
		let missing = Math.max(rank.safeRankCost - rank.ownPaid, 0),
			cost = missing || rank.ownPaid;
		return { cost: cost, missing: missing, profit: rank.fpGrossReward - cost, percent: (rank.fpGrossReward - cost) * 100 / cost };
	},


	/**
	 * Reward minus the FP still to pay. The tooltip also has the total with the FP already paid.
	 */
	BuildProfitCell: (rank, supportTooltip) => {
		let result = Calculator.Result(rank);
		if (!result) return '<td>-</td>';

		let signed = n => (n > 0 ? '+' : '') + (n === 0 ? '0' : FH.HTML.Format(n)),
			tooltip = rank.ownPaid > 0
				? FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTOwnPlace'), {
					'reward': rank.fpGrossReward, 'paid': rank.ownPaid, 'missing': result.missing,
					'now': signed(rank.fpGrossReward - result.missing), 'total': signed(rank.fpGrossReward - rank.ownPaid - result.missing)
				})
				: FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTSafeCost'), { 'safe': rank.safeRankCost, 'bruttoreward': rank.fpGrossReward, 'profit': result.profit })
					+ (supportTooltip ? `<br><br>${FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTSupport'), { 'factor': Calculator.ForderBonus })}<br>${supportTooltip}` : '');

		return `<td><strong class="${result.profit >= 0 ? 'success' : 'error'} td-tooltip copy-fp" data-copy="${result.profit}" data-original-title="${FH.HTML.Tooltip(tooltip)}">${signed(result.profit)}</strong></td>`;
	},


	/**
	 * Fork: result of the whole investment when the place is made safe: reward - (FP already paid + FP still missing)
	 * (wish of the user, 20.12.2026). Without own FP it equals +/- and is shown pale.
	 */
	BuildTotalCell: (rank) => {
		let result = Calculator.Result(rank);
		if (!result) return '<td>-</td>';
		let total = rank.fpGrossReward - rank.ownPaid - result.missing,
			text = (total > 0 ? '+' : '') + (total === 0 ? '0' : FH.HTML.Format(total)),
			tip = FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTTotal'), { 'reward': rank.fpGrossReward, 'paid': rank.ownPaid, 'missing': result.missing, 'total': text });
		return `<td class="calc-total${rank.ownPaid > 0 ? '' : ' same'}"><strong class="${total >= 0 ? 'success' : 'error'} td-tooltip" data-original-title="${FH.HTML.Tooltip(tip)}">${text}</strong></td>`;
	},


	/**
	 * Finished level: every place with its reward (like the current level: with the bonus chosen above), what was paid
	 * there and the difference. The game only sends the places somebody took, the reward of the others comes from the
	 * level table (GreatBuildings.Levels), their blueprints and medals are unknown.
	 */
	BuildTableForPrevLevel: () => {
		let gb = FH.Main.CurrentGB,
			ownBoost = 1 + Parts.GetContributionBoost() / 100,
			base = GreatBuildings.Levels[gb.Entity.cityentity_id] ? GreatBuildings.GetLevelRewards(gb.Entity.cityentity_id, gb.FromLevel) : [],
			taken = {};

		for (let entry of gb.Rankings) {
			if (entry.player?.player_id === gb.Entity.player_id || !(entry.rank > 0)) continue;
			taken[entry.rank] = entry;
		}

		let places = Math.max(base.length, ...Object.keys(taken).map(Number)),
			output = `<thead>
				<tr>
				<th>#</th>
				<th><span class="forgepoints" title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.PrevReward'))}"></span></th>
				<th><b title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.PrevPaidDesc'))}">${FH.t('Boxes.Calculator.PrevPaid')}</b></th>
				<th><b title="${FH.t('Boxes.Calculator.Profit')}">+/-</b></th>
				<th><span class="blueprint" title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.BPs'))}"></span></th>
				<th><span class="medal" title="${FH.HTML.Tooltip(FH.t('Boxes.Calculator.Meds'))}"></span></th>
				</tr>
				</thead>
			<tbody>`;

		for (let place = 1; place <= places; place++) {
			let entry = taken[place],
				net = entry?.reward ? (entry.reward.strategy_point_amount || 0) : (base[place - 1] || 0),
				reward = FH.Main.round(net * (100 + Calculator.ForderBonus) / 100),
				paid = entry?.forge_points || 0,
				diff = paid - reward,
				blueprints = entry?.reward ? FH.Main.round(Parts.GetBlueprintReward(entry.reward) * ownBoost) : 0,
				medals = entry?.reward?.resources?.medals ? FH.Main.round(entry.reward.resources.medals * ownBoost) : 0;

			output += `<tr class="text-center ${entry ? (diff < 0 ? 'bg-red' : '') : 'text-grey'}">
					<td>${place}</td>
					<td><strong>${FH.HTML.Format(reward)}</strong></td>
					<td>${FH.HTML.Format(paid)}</td>
					<td>${entry ? `<strong class="${diff < 0 ? 'error' : 'success'}">${diff > 0 ? '+' : ''}${diff === 0 ? 0 : FH.HTML.Format(diff)}</strong>` : '-'}</td>
					<td>${FH.HTML.Format(blueprints)}</td>
					<td><small>${FH.HTML.Format(medals)}</small></td>
				</tr>`;
		}
		return output + `</tbody>`;
	},


	GetRecurringQuestsLine: (PlaySound) => {
		let h = [],
			RecurringQuests = 0;
		
		h.push(`<div class="text-center flex gap" style="margin:3px 0"><span class="donequests-icon"></span>`);

		for (let Quest of FH.Main.Quests) {
			if (Quest.id >= 900000 && Quest.id < 1000000) {
				for (let cond of Quest.successConditions) {
					let CurrentProgress = cond.currentProgress || 0;
					let MaxProgress = cond.maxProgress;
					if (cond.iconType=="icon_quest_alchemie" && ((FH.CurrentEraID <= 3 && MaxProgress >= 3) || (MaxProgress > 15 && FH.CurrentEraID <=15) || MaxProgress>=100)) { // Unterscheidung Buyquests von UseQuests: Bronze/Eiszeit haben nur UseQuests, Rest hat Anzahl immer >15, Buyquests immer <=15
						let RecurringQuestString;
						if (MaxProgress - CurrentProgress !== 0) {
							RecurringQuestString = FH.HTML.Format(MaxProgress - CurrentProgress) + FH.t('Boxes.Calculator.FP');
							RecurringQuests += 1;
						}
						else {
							RecurringQuestString = FH.t('Boxes.Calculator.Done');
						}

						h.push(`<span class="rq" title="${FH.t('Boxes.Calculator.ActiveRecurringQuest')}"> 
							<em class="recurringquests copy-fp clickable" data-copy="${(MaxProgress - CurrentProgress)}">${RecurringQuestString}</em>
							</span>`);
					}
				}
			}
		}
		h.push(`</div>`);

		if (Calculator.LastRecurringQuests !== undefined && RecurringQuests !== Calculator.LastRecurringQuests) { 
			if (PlaySound) {
				FH.helper.sounds.play("Calculator");
			}
        }

		Calculator.LastRecurringQuests = RecurringQuests;

		if (h.length > 2)
			return h.join('');

		return '';
	},


	/**
	 * Formats the +/- display next to the yield (if present)
	 *
	 * @param ForderRankDiff
	 */
	/**
	 * Profit in percent of the cost: +1.3% = 316 FP back for 312, 0% = everything back.
	 */
	BuildRatioCell: (rank) => {
		let percent = Calculator.Result(rank)?.percent;
		if (percent === undefined) return '<td>-</td>';
		// one decimal for small values, else +4 FP would look like 0%
		let text = percent.toLocaleString(FH.t('Local'), { maximumFractionDigits: Math.abs(percent) < 10 ? 1 : 0, signDisplay: 'exceptZero' });
		return `<td><strong class="${percent >= 0 ? 'success' : 'error'}">${text}%</strong></td>`;
	},


	/**
	 * FP needed to lock a place for sure, with the profit at that amount.
	 * With own FP in the building: only the FP still missing, ✓ once the own place is safe.
	 */
	BuildSafeCostCell: (rank) => {
		if (!rank.safeRankCost) return '<td>-</td>';

		let safe = rank.safeRankCost,
			profit = rank.fpGrossReward - safe,
			cls = (profit >= 0 ? 'success' : 'error'),
			text = FH.HTML.Format(safe),
			tooltip = FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTSafeCost'), { 'safe': safe, 'bruttoreward': rank.fpGrossReward, 'profit': profit });

		if (rank.ownPaid > 0) {
			let { missing, profit } = Calculator.Result(rank);
			cls = (profit >= 0 ? 'success' : 'error');
			text = (missing > 0 ? '+' + FH.HTML.Format(missing) : '✓');
			tooltip = FH.helper.str.Replacer(FH.t('Boxes.Calculator.TTSafeCostSelf'), { 'safe': safe, 'paid': rank.ownPaid, 'missing': missing });
		}
		if (rank.safeState === Calculator.RankState.LEVEL_WARNING) {
			cls = 'warning';
			tooltip += '<br>' + FH.t('Boxes.Calculator.LevelWarning');
		}

		return `<td class="safe-cost"><strong class="${cls} td-tooltip" data-original-title="${FH.HTML.Tooltip(tooltip)}">${text}</strong></td>`;
	},


	FormatForderRankDiff: (ForderRankDiff) => {
		if (ForderRankDiff < 0) {
			return ' <small class="text-success">' + FH.HTML.Format(ForderRankDiff) + '</small>';
		}
		else if (ForderRankDiff === 0) {
			return '';
		}
		else { // > 0
			return ' <small class="error">+' + FH.HTML.Format(ForderRankDiff) + '</small>';
		}
	},

		
    PlaySound: () => {
        if (Calculator.PlayInfoSound) {
			FH.helper.sounds.play("Calculator");
        }
    },


	ShowCalculatorSettings: ()=> {
		let c = [],
			buttons, goldButtons,
			defaults = Calculator.DefaultButtons,
			sB = FH.Storage.getItem('CustomCalculatorButtons'),
			sBG = FH.Storage.getItem('CustomCalculatorGoldButtons'),
			allGB = JSON.parse(FH.Storage.getItem('ShowOwnPartOnAllGBs'));

		function nV(tier = '') {
			return `<p class="new-row"><label>${FH.t('Boxes.Calculator.Settings.newValue')}:</label> <input type="number" class="settings-values ${tier}" style="width:30px"> <span class="btn btn-green btn-slim" onclick="Calculator.SettingsInsertNewRow('${tier}')">+</span></p>`
		}

		buttons = Parts.GetButtonValues(sB, 'copper');
		goldButtons = Parts.GetButtonValues(sBG, 'gold');

		c.push('<section id="copperTierValues" class="flex gap p2">');
		buttons.forEach(bonus => {
			if(bonus === 'ark' || bonus === 'contribution_boost') {
				c.push(`<span class="btn-group"><input type="hidden" class="settings-values" value="contribution_boost"> <button class="btn btn-slim br">${Boosts.Sums.contribution_boost}%</button></span>`);
			}
			else {
				c.push(`<span class="btn-group flex"><button class="btn btn-slim">${bonus}%</button> <input type="hidden" class="settings-values" value="${bonus}"> <span class="btn btn-delete btn-slim" onclick="Calculator.SettingsRemoveRow(this)">x</span> </span>`);
			}
		});
		c.push(nV());
		c.push('</section>');

		c.push('<section id="goldTierValues" class="flex gap p2">');
		goldButtons.forEach(bonus => {
			if(bonus === 'contribution_boost_gold') {
				c.push(`<span class="btn-group"><input type="hidden" class="settings-values gold" value="contribution_boost_gold"> <button class="btn btn-slim br">${Boosts.Sums.contribution_boost_gold}%</button></span>`);
			}
			else {
				c.push(`<span class="btn-group flex"><button class="btn btn-slim">${bonus}%</button> <input type="hidden" class="settings-values gold" value="${bonus}"> <span class="btn btn-delete btn-slim" onclick="Calculator.SettingsRemoveRow(this)">x</span> </span>`);
			}
		});
		c.push(nV('gold'));
		c.push('</section>');


		c.push(`<p class="bbd p5">
			<label for="CalcAutoOpen"><input id="CalcAutoOpen" class="CalcAutoOpen game-cursor" ${(Calculator.AutoOpen ? 'checked' : '')} type="checkbox"> ${FH.t('Settings.ShowOwnPartAutoOpen.Desc')}</label><br/>
			<label for="openonaliengb"><input type="checkbox" id="openonaliengb" class="openonaliengb game-cursor" ${((!allGB) ? 'checked' : '')}> ${FH.t('Settings.ShowOwnPartOnAllGBs.Desc')}</label><br>
			<label for="forderbonusperconversation"><input id="forderbonusperconversation" class="forderbonusperconversation game-cursor" ${(Calculator.ForderBonusPerConversation ? 'checked' : '')} type="checkbox">${FH.t('Boxes.Calculator.ForderBonusPerConversation')}</label><br/>
			<label for="CalculatorTone"><input id="CalculatorTone" class="CalculatorTone game-cursor" ${(Calculator.PlayInfoSound ? 'checked' : '')} type="checkbox"> ${FH.t('Boxes.Calculator.PlayInfoSound')}</label>
			<br/><a href="#" class="change-sound-link" onclick="Settings.OpenModuleSoundSettings(); return false;">${FH.t('Settings.ModuleSounds.ChangeSoundLink')}</a>
		</p>`);

		c.push(`<p class="text-center"><button id="save-calculator-settings" class="btn btn-green" onclick="Calculator.SettingsSaveValues()">${FH.t('Boxes.Calculator.Settings.Save')}</button></p>`);

		$('#OwnPartBoxSettingsBox').html(c.join(''));
	},


	SettingsInsertNewRow: (tier = '')=> {
		let nV = `<p class="new-row">${FH.t('Boxes.Calculator.Settings.newValue')}: <input type="number" class="settings-values ${tier}" style="width:30px"> <span class="btn btn-green btn-slim br" onclick="Calculator.SettingsInsertNewRow('${tier}')">+</span></p>`;

		$(nV).insertAfter( $((tier==='gold'? '#goldTierValues' : '#copperTierValues') + ' .new-row:eq(-1)') );
	},


	SettingsRemoveRow: ($this)=> {
		$($this).closest('.btn-group').fadeToggle('fast', function(){
			$(this).remove();
		});
	},


	SettingsSaveValues: ()=> {
		let values = [], goldValues = [];

		$('.settings-values').each(function() {
			let v = $(this).val().trim();

			if ($(this).hasClass('gold') && v) {
				if (v !== 'ark' && !v.includes('contribution_boost')) goldValues.push( parseFloat(v) );
				else goldValues.push(v);
			}
			else if (v) {
				if (v !== 'ark' && !v.includes('contribution_boost')) values.push( parseFloat(v) );
				else values.push(v);
			}
		});
		FH.Storage.setItem('CustomCalculatorButtons', JSON.stringify(values));
		FH.Storage.setItem('CustomCalculatorGoldButtons', JSON.stringify(goldValues));

		Calculator.AutoOpen = $('.CalcAutoOpen').prop('checked');
		FH.Storage.setItem('CalcAutoOpen', Calculator.AutoOpen);
		
		Calculator.ForderBonusPerConversation = $('.forderbonusperconversation').prop('checked');
		FH.Storage.setItem('CalculatorForderBonusPerConversation', Calculator.ForderBonusPerConversation);

		Calculator.PlayInfoSound = $('#CalculatorTone').prop('checked');
		FH.Storage.setItem('CalculatorTone', Calculator.PlayInfoSound);

		let openforeignGB = false;
		if ($("#openonaliengb").is(':not(:checked)')) openforeignGB = true;
		FH.Storage.setItem('ShowOwnPartOnAllGBs',openforeignGB);


		$(`#OwnPartBoxSettingsBox`).fadeToggle('fast', function(){
			$(this).remove();
			Parts.CalcBody();
		});
	},


	/** GB List */

	// ReadyToOpen: a message was just sent, take over its changed lines and open the list (once per message)
	// manual: the icon, ignores the message threshold and the auto open setting
	// otherwise (a GB was opened) an open list is only drawn again
	showToPay: (ReadyToOpen = Calculator.ReadyToOpen, manual = false) => {

		let isOpen = $('#calcReminder').length > 0,
			isNew = false;

		if (ReadyToOpen && !manual) {
			Calculator.ReadyToOpen = false;
			isNew = Calculator.CollectToPay();
		}

		let open = Calculator.ToPay.filter(x => !x.done).length;
		$('#OwnPartBox .window-showToPay').toggleClass('inactive', open === 0);

		if (open === 0) {
			Calculator.ToPay = [];
			if (isOpen) $('#calcReminder').remove();
			return;
		}

		if (!isOpen) {
			if (!manual && (!isNew || !Settings.GetSetting('CalcGBReminder') || open < Calculator.GetToPayThreshold())) return;

			FH.HTML.Box({
				id: 'calcReminder',
				title: FH.t('Boxes.Calculator.GBList'),
				auto_close: true,
				dragdrop: true,
				settings: Calculator.showToPaySettings,
			});
			$('#calcReminder').append('<div class="content" />');
			$('#calcReminder').on('click', '.gbEntry', function() {
				Calculator.TickToPay(Number($(this).attr('data-index')));
			});
		}

		$('#calcReminder .content').html(Calculator.ToPay.map((x, i) => {
			let info = FH.HTML.escapeHtml(x.line.slice(0, x.cut).trimEnd()),
				highlight = FH.HTML.escapeHtml(x.line.slice(x.cut).trimStart());
			return `<div class="gbEntry clickable${x.done ? ' done' : ''}" data-index="${i}">${highlight ? `${info} <b>${highlight}</b>` : info}</div>`;
		}).join('\n'));
	},

	// lines removed or changed by the sent message; lines still open from earlier messages stay on top, ticked ones go
	CollectToPay: () => {
		if (!Calculator.ConversationContentBeforeSend || !Calculator.ConversationContentNew) return false;

		let entriesBefore = Calculator.ConversationContentBeforeSend.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => l),
			entriesAfter  = Calculator.ConversationContentNew.split(/\r\n|\r|\n/).map(l => l.trim()).filter(l => l),
			changed = [...new Set(entriesBefore)].filter(before => !entriesAfter.includes(before));

		if (changed.length === 0) return false;

		let list = Calculator.ToPay.filter(x => !x.done);
		for (let line of changed) {
			if (list.some(x => x.line === line)) continue;
			let match = entriesAfter.find(after => line.includes(after));
			list.push({ line: line, cut: match ? match.length : line.length, done: false });
		}
		Calculator.ToPay = list;
		return true;
	},

	// tick a line off or take it back, the list closes with the last one
	TickToPay: (index, done = !Calculator.ToPay[index]?.done) => {
		if (!Calculator.ToPay[index]) return;
		Calculator.ToPay[index].done = done;
		Calculator.showToPay(false);
	},

	// the player paid into a GB: tick its line off, but only if exactly one line starts with this player and this GB
	PaidToPay: (playerId, entityId) => {
		let gb = FH.Main.CurrentGB?.Entity;
		if (!Calculator.ToPay.length || playerId == FH.Player.ID || gb?.player_id != playerId || gb?.id != entityId) return;

		let player = FH.Players.Dict[playerId]?.PlayerName,
			building = FH.Main.CityEntities[gb.cityentity_id]?.name;
		if (!player || !building) return;

		let escape = s => s.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
			fits = (line, name) => new RegExp(`^[^\\p{L}\\p{N}]*${escape(name)}[^\\p{L}\\p{N}]+${escape(building)}(?![\\p{L}\\p{N}])`, 'iu').test(line),
			hits = Calculator.ToPay.filter(x => fits(x.line, player));
		if (hits.length !== 1) return;

		// names that differ only in special characters
		for (let id in FH.Players.Dict) {
			let name = FH.Players.Dict[id]?.PlayerName;
			if (id != playerId && name && fits(hits[0].line, name)) return;
		}
		Calculator.TickToPay(Calculator.ToPay.indexOf(hits[0]), true);
	},

	// minimum number of entries to open the list automatically (default 1)
	GetToPayThreshold: () => {
		let v = parseInt(FH.Storage.getItem('CalcGBReminderThreshold'));
		return (isNaN(v) || v < 1) ? 1 : v;
	},

	GetToPayAutoClose: () => {
		return JSON.parse(FH.Storage.getItem('CalcGBReminderAutoClose') || 'false') === true;
	},

	CloseToPayWithCalculator: () => {
		if (!Calculator.GetToPayAutoClose() || Calculator.ToPay.some(x => !x.done)) return; // not before all lines are ticked off
		FH.HTML.CloseOpenBox('calcReminder');
	},

	showToPaySettings: () => {
		let autoOpen = Settings.GetSetting('CalcGBReminder');
		let autoClose = Calculator.GetToPayAutoClose();
		let threshold = Calculator.GetToPayThreshold();

		let h = [];
		h.push(`<p><label><input id="CalcGBReminderAutoOpen" type="checkbox" ${(autoOpen === true) ? ' checked="checked"' : ''} />${FH.t('Boxes.Settings.Autostart')}</label></p>`);
		h.push(`<p><label><input id="CalcGBReminderAutoClose" type="checkbox" ${autoClose ? ' checked="checked"' : ''} />${FH.t('Boxes.Calculator.GBListAutoClose')}</label></p>`);
		h.push(`<p><label>${FH.t('Boxes.Calculator.GBListThreshold')} <input id="CalcGBReminderThreshold" type="number" min="1" step="1" value="${threshold}" style="width:50px" /></label></p>`);
		h.push(`<p><button class="btn btn-green" onclick="Calculator.SaveToPaySettings()" id="save-calcreminder-settings" class="btn saveSettings">${FH.t('Boxes.Settings.Save')}</button></p>`);

		$('#calcReminderSettingsBox').html(h.join(''));
	},

	SaveToPaySettings: () => {
		FH.Storage.setItem('CalcGBReminder', $("#CalcGBReminderAutoOpen").is(':checked'));
		FH.Storage.setItem('CalcGBReminderAutoClose', $("#CalcGBReminderAutoClose").is(':checked'));

		let threshold = parseInt($('#CalcGBReminderThreshold').val());
		if (isNaN(threshold) || threshold < 1) threshold = 1;
		FH.Storage.setItem('CalcGBReminderThreshold', threshold);

		$(`#calcReminderSettingsBox`).remove();
	},
};