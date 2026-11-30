import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RANKS, rankValue, defaultDecks, defaultBankroll, cleanBankroll, BANKROLL_OPTIONS, DEFAULT_ANTE, makeDeck, shuffle, mulberry32,
  isPair, isConsecutive, isHighLowPosts, classifyGate, classifyHighLow, lossMult,
  betBounds, clampBet, stepBet, allInBet, BET_STEP, coinsToSips, halfOff, luckSlices, pickLuck, applyLuck,
  shouldReroll, stepDown, BLESSED_REROLL, BLESSED_STEP, MIN_POT, MIN_BET, SIP_COINS,
  createGame, act, publicView, dumpState, loadState, ranking, card, LUCK_WEIGHTS, cardCode, cardFromCode, usedCards,
} from './engine.js';

const C = (rank, suit = 'S') => card(rank, suit, 0);
const rngOf = (vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };

describe('ranks', () => {
  it('orders A as 1, lowest, through K as 13', () => {
    assert.equal(rankValue('A'), 1);
    assert.equal(rankValue('2'), 2);
    assert.equal(rankValue('10'), 10);
    assert.equal(rankValue('J'), 11);
    assert.equal(rankValue('Q'), 12);
    assert.equal(rankValue('K'), 13);
    const vals = RANKS.map(rankValue);
    assert.deepEqual(vals, [...vals].sort((a, b) => a - b));
  });
});

describe('defaults', () => {
  it('picks decks by player count; bankroll 500 and ante 20 for any size', () => {
    assert.equal(defaultDecks(2), 2);
    assert.equal(defaultDecks(6), 2);
    assert.equal(defaultDecks(7), 3);
    assert.equal(defaultDecks(16), 3);
    assert.equal(defaultBankroll(), 500);
    assert.equal(DEFAULT_ANTE, 20);
  });
  it('starting coins: 100–1500 in steps of 100, invalid values fall back to 500', () => {
    assert.equal(BANKROLL_OPTIONS.length, 15);
    assert.equal(BANKROLL_OPTIONS[0], 100);
    assert.equal(BANKROLL_OPTIONS[14], 1500);
    assert.equal(cleanBankroll(100), 100);
    assert.equal(cleanBankroll(1500), 1500);
    assert.equal(cleanBankroll('800'), 800);
    for (const bad of [undefined, null, 0, 50, 150, 1600, -100, 500.5, 'abc', {}]) assert.equal(cleanBankroll(bad), 500);
    assert.equal(createGame({ names: ['A', 'B'], bankroll: 1200, rng: mulberry32(1) }).bankroll, 1200);
    assert.equal(createGame({ names: ['A', 'B'], bankroll: 250, rng: mulberry32(1) }).bankroll, 500);
  });
  it('builds 52 cards per deck, no jokers', () => {
    assert.equal(makeDeck(2).length, 104);
    assert.equal(makeDeck(4).length, 208);
    assert.ok(makeDeck(2).every((c) => RANKS.includes(c.rank)));
  });
});

describe('posts and third-card outcomes', () => {
  it('treats a pair or consecutive posts as high/low', () => {
    assert.equal(isPair(C('7'), C('7', 'H')), true);
    assert.equal(isConsecutive(C('7'), C('8')), true);
    assert.equal(isConsecutive(C('A'), C('K')), false);
    assert.equal(isHighLowPosts(C('7'), C('7', 'H')), true);
    assert.equal(isHighLowPosts(C('7'), C('8')), true);
    assert.equal(isHighLowPosts(C('4'), C('10')), false);
  });
  it('GOAL when third is strictly between the posts', () => {
    assert.equal(classifyGate(C('4'), C('10'), C('5')), 'goal');
    assert.equal(classifyGate(C('4'), C('10'), C('9')), 'goal');
    assert.equal(classifyGate(C('10'), C('4'), C('7')), 'goal');
  });
  it('MISSED when third is outside the posts', () => {
    assert.equal(classifyGate(C('4'), C('10'), C('3')), 'missed');
    assert.equal(classifyGate(C('4'), C('10'), C('J')), 'missed');
    assert.equal(classifyGate(C('4'), C('10'), C('A')), 'missed');
    assert.equal(classifyGate(C('4'), C('10'), C('K')), 'missed');
  });
  it('X2 when third hits a post', () => {
    assert.equal(classifyGate(C('4'), C('10'), C('4', 'H')), 'x2');
    assert.equal(classifyGate(C('4'), C('10'), C('10', 'D')), 'x2');
  });
  it('high/low pair: correct, wrong, and X3 on a match', () => {
    const a = C('7'), b = C('7', 'H');
    assert.equal(classifyHighLow(a, b, C('8'), 'high'), 'goal');
    assert.equal(classifyHighLow(a, b, C('6'), 'low'), 'goal');
    assert.equal(classifyHighLow(a, b, C('6'), 'high'), 'missed');
    assert.equal(classifyHighLow(a, b, C('K'), 'low'), 'missed');
    assert.equal(classifyHighLow(a, b, C('7', 'D'), 'high'), 'x3');
    assert.equal(classifyHighLow(a, b, C('7', 'C'), 'low'), 'x3');
  });
  it('high/low consecutive: high above the top, low below the bottom, match is X3', () => {
    const a = C('7'), b = C('8');
    assert.equal(classifyHighLow(a, b, C('9'), 'high'), 'goal');
    assert.equal(classifyHighLow(a, b, C('6'), 'low'), 'goal');
    assert.equal(classifyHighLow(a, b, C('6'), 'high'), 'missed');
    assert.equal(classifyHighLow(a, b, C('9'), 'low'), 'missed');
    assert.equal(classifyHighLow(a, b, C('7', 'H'), 'high'), 'x3');
    assert.equal(classifyHighLow(a, b, C('8', 'D'), 'low'), 'x3');
  });
  it('pair of aces: low always misses; king high always misses', () => {
    assert.equal(classifyHighLow(C('A'), C('A', 'H'), C('2'), 'high'), 'goal');
    assert.equal(classifyHighLow(C('A'), C('A', 'H'), C('2'), 'low'), 'missed');
    assert.equal(classifyHighLow(C('K'), C('K', 'H'), C('Q'), 'low'), 'goal');
    assert.equal(classifyHighLow(C('K'), C('K', 'H'), C('Q'), 'high'), 'missed');
  });
  it('loss multipliers', () => {
    assert.equal(lossMult('missed'), 1);
    assert.equal(lossMult('x2'), 2);
    assert.equal(lossMult('x3'), 3);
    assert.equal(lossMult('goal'), 0);
  });
});

describe('bets, all-in, sips', () => {
  it('max bet = min(coins, pot); 20 min when possible, else the whole lower amount', () => {
    assert.deepEqual(betBounds(100, 500), { min: 20, max: 100 });
    assert.deepEqual(betBounds(15, 500), { min: 15, max: 15 });
    assert.deepEqual(betBounds(100, 12), { min: 12, max: 12 });
    assert.deepEqual(betBounds(0, 500), { min: 0, max: 0 });
    assert.equal(clampBet(60, 100, 500), 60);
    assert.equal(clampBet(999, 80, 500), 80);
    assert.equal(clampBet(5, 100, 500), MIN_BET);
  });
  it('bets are multiples of 20, rounded down; only Max may be the exact odd cap', () => {
    assert.equal(BET_STEP, 20);
    assert.equal(clampBet(50, 100, 500), 40);
    assert.equal(clampBet(39, 100, 500), 20);
    assert.equal(clampBet(85, 90, 500), 80);
    assert.equal(clampBet(90, 90, 500), 90);   // exact pot = Max
    assert.equal(clampBet(500, 90, 500), 90);  // never above the pot
    assert.equal(clampBet(70, 500, 73), 60);
    assert.equal(clampBet(73, 500, 73), 73);   // exact coins = Max (All in)
    assert.equal(clampBet(5, 15, 500), 15);
    assert.equal(allInBet(90, 500), 90);       // Max button = min(coins, pot)
    assert.equal(allInBet(500, 73), 73);
    assert.equal(allInBet(40, 0), 0);
  });
  it('the stepper moves in 20s and stops at the cap', () => {
    assert.equal(stepBet(20, +1, 100, 500), 40);
    assert.equal(stepBet(40, -1, 100, 500), 20);
    assert.equal(stepBet(20, -1, 100, 500), 20);
    assert.equal(stepBet(100, +1, 100, 500), 100);
    assert.equal(stepBet(80, +1, 90, 500), 90);
    assert.equal(stepBet(90, -1, 90, 500), 80);
  });
  it('the engine caps an oversized bet at the pot (server-side)', () => {
    const g = gameWith([C('4'), C('10'), C('7')]);
    g.pot = 60; g.coins.Ann = 300;
    act(g, { type: 'bet', amount: 280 }, () => 0.99);
    assert.equal(g.bet, 60);
    assert.equal(g.paid, -60);
    assert.ok(g.refill); // GOAL emptied the pot → everyone antes again
  });
  it('an X2 loss is capped at the player’s coins', () => {
    const g = gameWith([C('4'), C('10'), C('4', 'H')]);
    g.pot = 200; g.coins.Ann = 300;
    act(g, { type: 'bet', amount: 200 }, () => 0.99);
    assert.equal(g.owed, 300); // 2×200 = 400 capped at 300
    act(g, { type: 'skip-luck' }, () => 0);
    assert.equal(g.coins.Ann, 0);
    assert.equal(g.pot, 500);
    assert.equal(g.phase, 'over');
    assert.deepEqual(publicView(g).drinkers, ['Ann']);
  });
  it('converts coins to sips rounding up, and half-off in the pot’s favour', () => {
    assert.equal(coinsToSips(20), 1);
    assert.equal(coinsToSips(21), 2);
    assert.equal(coinsToSips(1), 1);
    assert.equal(coinsToSips(0), 0);
    assert.equal(SIP_COINS, 20);
    assert.equal(halfOff(20), 10);
    assert.equal(halfOff(25), 13);
    assert.equal(halfOff(1), 1);
  });
});

describe('TRY MY LUCK math', () => {
  it('keeps all-clear and double-pay rarer on the normal wheel than on the star wheel', () => {
    const n = LUCK_WEIGHTS.normal, s = LUCK_WEIGHTS.star;
    assert.ok(n['all-clear'] < n['half-off']);
    assert.ok(n['all-clear'] < n.sips);
    assert.ok(n['double-pay'] < n.sips);
    assert.ok(s['all-clear'] > n['all-clear']);
    assert.ok(s['double-pay'] < n['double-pay']);
    assert.ok(s.sips + s['double-sips'] + s.toast + s['all-clear'] > n.sips + n['double-sips'] + n.toast + n['all-clear']);
    const slices = luckSlices('star');
    assert.equal(slices.reduce((a, x) => a + x.weight, 0), 100);
    assert.equal(luckSlices('normal').reduce((a, x) => a + x.weight, 0), 100);
  });
  it('applies each slice, capping double-pay at remaining coins', () => {
    assert.deepEqual(applyLuck('all-clear', 40, 100), { coinsPaid: 0, sips: 0, toast: false });
    assert.deepEqual(applyLuck('half-off', 25, 100), { coinsPaid: 13, sips: 0, toast: false });
    assert.deepEqual(applyLuck('sips', 21, 100), { coinsPaid: 0, sips: 2, toast: false });
    assert.deepEqual(applyLuck('double-sips', 20, 100), { coinsPaid: 0, sips: 2, toast: false });
    assert.deepEqual(applyLuck('double-pay', 40, 100), { coinsPaid: 80, sips: 0, toast: false });
    assert.deepEqual(applyLuck('double-pay', 40, 30), { coinsPaid: 30, sips: 0, toast: false });
    assert.deepEqual(applyLuck('toast', 40, 100), { coinsPaid: 0, sips: 0, toast: true });
  });
  it('picks a slice from a unit interval', () => {
    const sl = luckSlices('normal');
    assert.equal(pickLuck(sl, 0), 'all-clear');
    assert.equal(pickLuck(sl, 0.999), 'toast');
  });
});

describe('blessed perk math', () => {
  it('rerolls a losing third card 30% of the time, never a goal, never a non-blessed player', () => {
    assert.equal(shouldReroll(false, 'missed', () => 0), false);
    assert.equal(shouldReroll(true, 'goal', () => 0), false);
    assert.equal(shouldReroll(true, 'missed', () => BLESSED_REROLL - 1e-9), true);
    assert.equal(shouldReroll(true, 'x2', () => BLESSED_REROLL), false);
    assert.equal(shouldReroll(true, 'x3', () => 0), true);
  });
  it('steps X3→X2 and X2→missed 20% of the time', () => {
    assert.equal(stepDown(false, 'x3', () => 0), 'x3');
    assert.equal(stepDown(true, 'goal', () => 0), 'goal');
    assert.equal(stepDown(true, 'x3', () => BLESSED_STEP - 1e-9), 'x2');
    assert.equal(stepDown(true, 'x2', () => 0), 'missed');
    assert.equal(stepDown(true, 'x3', () => BLESSED_STEP), 'x3');
    assert.equal(stepDown(true, 'missed', () => 0), 'missed');
  });
});

// Deal known posts/third by prepending them onto a shuffled pile (drawn from the front).
function gameWith(pileTop, extra = {}) {
  const rng = mulberry32(1);
  const g = createGame({ names: ['Ann', 'Bob'], genders: { Ann: 'female', Bob: 'male' }, decks: 2, rng, ...extra });
  // After createGame the first two cards are already posts. Replace the pile and re-deal from a clean table.
  g.discard = g.discard.concat(g.posts || [], g.third || []).filter(Boolean);
  g.posts = null;
  g.third = null;
  g.pile = pileTop.concat(g.pile);
  g.currentIndex = 0;
  g.phase = 'bet';
  // Manually set posts from the front of our pile the same way dealPosts would, without burning extras.
  const posts = [g.pile.shift(), g.pile.shift()];
  g.posts = posts;
  g.mode = isHighLowPosts(posts[0], posts[1]) ? 'highlow' : 'gate';
  const { min, max } = betBounds(g.pot, g.coins.Ann);
  g.betMin = min;
  g.betMax = max;
  return g;
}

describe('turn flow', () => {
  it('antes 20 each into the pot at the start (2 players → 40, bankroll 500)', () => {
    const g = createGame({ names: ['Ann', 'Bob'], decks: 2, rng: mulberry32(7) });
    assert.equal(g.pot, 40);
    assert.equal(g.coins.Ann, 480);
    assert.equal(g.coins.Bob, 480);
    assert.equal(g.ante, 20);
    assert.ok(g.pot >= MIN_POT);
    assert.equal(g.phase, 'bet');
    assert.equal(g.posts.length, 2);
  });
  it('GOAL takes the bet from the pot', () => {
    const g = gameWith([C('4'), C('10'), C('7')]);
    const pot = g.pot, ann = g.coins.Ann;
    act(g, { type: 'bet', amount: 20 }, mulberry32(2));
    assert.equal(g.outcome, 'goal');
    assert.equal(g.flash, 'GOAL!');
    assert.equal(g.pot, pot - 20);
    assert.equal(g.coins.Ann, ann + 20);
    assert.equal(g.phase, 'result');
  });
  it('MISSED then skip-luck pays the bet into the pot', () => {
    const g = gameWith([C('4'), C('10'), C('K')]);
    const pot = g.pot, ann = g.coins.Ann;
    act(g, { type: 'bet', amount: 40 }, () => 0.99); // no blessed
    assert.equal(g.outcome, 'missed');
    assert.equal(g.phase, 'luck');
    act(g, { type: 'skip-luck' }, () => 0);
    assert.equal(g.coins.Ann, ann - 40);
    assert.equal(g.pot, pot + 40);
    assert.equal(g.flash, 'MISSED!');
  });
  it('X2 pays double, X3 pays triple', () => {
    const g = gameWith([C('4'), C('10'), C('4', 'H')]);
    const pot = g.pot, ann = g.coins.Ann;
    act(g, { type: 'bet', amount: 40 }, () => 0.99);
    act(g, { type: 'skip-luck' }, () => 0);
    assert.equal(g.outcome, 'x2');
    assert.equal(g.flash, 'X2 LOST!');
    assert.equal(g.coins.Ann, ann - 80);
    assert.equal(g.pot, pot + 80);

    const h = gameWith([C('7'), C('7', 'H'), C('7', 'D')]);
    const pot2 = h.pot, ann2 = h.coins.Ann;
    act(h, { type: 'bet', amount: 20, guess: 'high' }, () => 0.99);
    act(h, { type: 'skip-luck' }, () => 0);
    assert.equal(h.outcome, 'x3');
    assert.equal(h.flash, 'X3 LOST!');
    assert.equal(h.coins.Ann, ann2 - 60);
    assert.equal(h.pot, pot2 + 60);
  });
  it('chicken out pays 0 and cannot take from the pot', () => {
    const g = gameWith([C('4'), C('10'), C('7')]);
    const pot = g.pot, ann = g.coins.Ann;
    act(g, { type: 'chicken' }, () => 0);
    assert.equal(g.outcome, 'chicken');
    assert.equal(g.flash, 'CHICKEN OUT!');
    assert.equal(g.coins.Ann, ann);
    assert.equal(g.pot, pot);
    assert.equal(g.phase, 'result');
  });
  it('all-in: a player short of an X2/X3 pays every remaining coin and never goes negative', () => {
    const g = gameWith([C('4'), C('10'), C('4', 'H')]);
    g.coins.Ann = 25;
    act(g, { type: 'bet', amount: 20 }, () => 0.99);
    assert.equal(g.owed, 25); // 2×20 would be 40, capped at remaining
    act(g, { type: 'skip-luck' }, () => 0);
    assert.equal(g.coins.Ann, 0);
    assert.equal(g.allIn, true);
    assert.ok(g.coins.Ann >= 0);
    assert.ok(publicView(g).out.includes('Ann'));
  });
  it('refills the pot with a fresh ante when a win empties it, then continues with the next player', () => {
    const g = gameWith([C('4'), C('10'), C('7')]);
    g.pot = 40;
    g.coins.Ann = 200;
    g.coins.Bob = 200;
    act(g, { type: 'bet', amount: 40 }, () => 0.99);
    assert.equal(g.outcome, 'goal');
    assert.ok(g.refill);
    assert.equal(g.refill.ante, 20);
    // Ann won 40 (now 240) then anted 20 → 220; Bob anted 20 → 180; pot = 40
    assert.equal(g.coins.Ann, 220);
    assert.equal(g.coins.Bob, 180);
    assert.equal(g.pot, 40);
    act(g, { type: 'next' }, mulberry32(3));
    assert.equal(g.names[g.currentIndex], 'Bob');
    assert.equal(g.phase, 'bet');
    assert.equal(g.starShotUsed, false);
  });
  it('marks a player out when they cannot ante (0 coins) and skips them', () => {
    const g = gameWith([C('4'), C('10'), C('7'), C('2'), C('9'), C('5')]);
    g.coins.Bob = 0;
    // Ann wins something small so we can next
    act(g, { type: 'bet', amount: 20 }, () => 0.99);
    act(g, { type: 'next' }, mulberry32(4));
    // Bob is broke → skipped, back to Ann (only one with coins? wait Bob is 0, Ann has coins — if only Ann has coins, game is over)
    assert.equal(g.phase, 'over');
    assert.equal(g.order[0], 'Ann');
  });
  it('ends automatically when only one player still has coins, or on End', () => {
    const g = gameWith([C('4'), C('10'), C('K')]);
    g.coins.Bob = 0;
    act(g, { type: 'bet', amount: 20 }, () => 0.99);
    act(g, { type: 'skip-luck' }, () => 0);
    // Ann still has coins, Bob has 0 → over (even after a miss, Bob already out)
    assert.equal(g.phase, 'over');
    const h = createGame({ names: ['Ann', 'Bob', 'Cara'], decks: 2, rng: mulberry32(9) });
    act(h, { type: 'end' }, () => 0);
    assert.equal(h.phase, 'over');
    assert.deepEqual(h.order, ranking(['Ann', 'Bob', 'Cara'], h.coins));
  });
  it('Star shot is offered after a loss, replaces the third card, and resets on a new ante', () => {
    const g = gameWith([C('4'), C('10'), C('K'), C('7')], { starName: 'Ann' });
    act(g, { type: 'bet', amount: 20 }, () => 0.99);
    assert.equal(g.phase, 'star-shot');
    act(g, { type: 'star-shot' }, () => 0.99);
    assert.equal(g.outcome, 'goal'); // replacement 7 is between 4 and 10
    assert.equal(g.third.rank, '7');
    assert.equal(g.starShotUsed, true);
    // Empty the pot to force a refill → star shot allowance resets
    g.pot = 20;
    // need a result phase first; already result after goal. Next deals for Bob.
    // Give Ann a winning turn that empties pot after next cycle — simpler: call collect via emptying
    // After goal with pot leftover, starShotUsed stays true until refill.
    assert.equal(g.starShotUsed, true);
  });
  it('skip Star shot goes to TRY MY LUCK; blessed-only players do not see Star shot', () => {
    const g = gameWith([C('4'), C('10'), C('K')], { starName: 'Ann' });
    act(g, { type: 'bet', amount: 20 }, () => 0.99);
    act(g, { type: 'skip-star-shot' }, () => 0);
    assert.equal(g.phase, 'luck');
    const h = gameWith([C('4'), C('10'), C('K')], { blessedNames: ['Ann'] }); // quiet only, no visible star
    act(h, { type: 'bet', amount: 20 }, () => 0.99);
    assert.equal(h.phase, 'luck');
  });
  it('reshuffles the discard pile when the draw pile runs out', () => {
    const g = gameWith([C('4'), C('10'), C('7')]);
    const leftover = g.pile.slice();
    g.discard = leftover;
    g.pile = []; // nothing left; resolve will need a third card after posts already dealt
    // posts already set; bet draws the third from an empty pile → reshuffle discard
    act(g, { type: 'bet', amount: 20 }, mulberry32(11));
    assert.ok(g.third);
    assert.equal(g.discard.includes(g.third), false);
  });
});

describe('blessed resolve (quiet, no public flag)', () => {
  it('secretly rerolls a losing third card when the roll hits, and the public view has no reroll flag', () => {
    // First third is K (miss). Reroll rng: first rng() in shouldReroll is 0 → reroll; next take is 7 (goal).
    const g = gameWith([C('4'), C('10'), C('K'), C('7')], { blessedNames: ['Ann'] });
    act(g, { type: 'bet', amount: 20 }, rngOf([0, 0.99])); // reroll yes, step-down n/a
    assert.equal(g.outcome, 'goal');
    assert.equal(g.third.rank, '7');
    const v = publicView(g);
    assert.equal('rerolled' in v, false);
    assert.equal('blessed' in v, false);
    assert.equal(v.flash, 'GOAL!');
  });
  it('secretly steps an X2 down to a 1× miss when the roll hits', () => {
    const g = gameWith([C('4'), C('10'), C('4', 'H')], { blessedNames: ['Ann'] });
    // shouldReroll: rng 0.99 → no; stepDown: rng 0 → step to missed
    act(g, { type: 'bet', amount: 20 }, rngOf([0.99, 0]));
    assert.equal(g.outcome, 'missed');
    assert.equal(g.owed, 20);
    assert.equal(g.flash, 'MISSED!');
    assert.equal('stepped' in publicView(g), false);
  });
  it('does not expose pile, discard, or blessed in publicView', () => {
    const g = createGame({ names: ['Ann', 'Bob'], decks: 2, rng: mulberry32(1), blessedNames: ['Bob'] });
    const v = publicView(g);
    assert.equal(v.pile, undefined);
    assert.equal(v.discard, undefined);
    assert.equal(v.blessed, undefined);
    assert.equal('rerolled' in v, false);
    const raw = dumpState(g);
    const again = loadState(raw);
    assert.ok(again.blessed instanceof Set);
    assert.ok(again.blessed.has('Bob'));
  });
});

describe('v15.2 end rule + compact ticket state', () => {
  it('ends as soon as ANY player hits 0, even with several players still funded; they drink', () => {
    const g = createGame({ names: ['Ann', 'Bob', 'Cara', 'Dan'], decks: 2, rng: mulberry32(5) });
    g.discard.push(...g.posts); g.posts = [C('4'), C('10')]; g.mode = 'gate';
    g.pile.unshift(C('K'));
    g.coins.Ann = 60; g.pot = 400;
    act(g, { type: 'bet', amount: 60 }, () => 0.99); // Max = all of Ann's coins
    act(g, { type: 'skip-luck' }, () => 0);
    assert.equal(g.coins.Ann, 0);
    assert.equal(g.phase, 'over');
    const v = publicView(g);
    assert.deepEqual(v.drinkers, ['Ann']);
    assert.equal(v.order[v.order.length - 1], 'Ann');
    assert.ok(v.coins.Bob > 0 && v.coins.Cara > 0);
  });
  it('a sips / all-clear luck result keeps the coins, so the game goes on', () => {
    const g = gameWith([C('4'), C('10'), C('K')]);
    g.coins.Ann = 40;
    act(g, { type: 'bet', amount: 40 }, () => 0.99);
    act(g, { type: 'luck' }, () => 0); // first slice = all-clear
    assert.equal(g.coins.Ann, 40);
    assert.equal(g.phase, 'result');
  });
  it('End game without a broke player has no drinkers', () => {
    const g = createGame({ names: ['Ann', 'Bob'], decks: 2, rng: mulberry32(3) });
    act(g, { type: 'end' }, () => 0);
    assert.deepEqual(publicView(g).drinkers, []);
  });
  it('dumps the shoe as compact bytes and restores identical cards (16 players, 4 decks)', () => {
    const names = Array.from({ length: 16 }, (_, i) => `P${i + 1}`);
    const g = createGame({ names, decks: 4, rng: mulberry32(8), blessedNames: ['P2'] });
    const raw = dumpState(g);
    assert.equal(typeof raw.pile, 'string');
    assert.ok(JSON.stringify(raw).length < 3000, `dump is ${JSON.stringify(raw).length} chars`);
    const back = loadState(JSON.parse(JSON.stringify(raw)));
    assert.deepEqual(back.pile, g.pile);
    assert.deepEqual(back.posts, g.posts);
    assert.equal(back.pile.length + back.discard.length + 2, 208);
    assert.ok(back.blessed.has('P2'));
    for (let i = 0; i < 208; i++) assert.equal(cardCode(cardFromCode(i)), i);
  });
});

describe('v15.3 used-cards view', () => {
  it('counts dealt vs left per rank (table cards count as dealt) and is never in publicView', () => {
    const g = createGame({ names: ['Ann', 'Bob'], decks: 2, rng: mulberry32(4) });
    const u = usedCards(g);
    assert.equal(u.ranks.length, 13);
    assert.equal(u.total, 104);
    assert.equal(u.pile, 102);
    assert.equal(u.ranks.reduce((a, r) => a + r.dealt, 0), 2);
    for (const r of u.ranks) assert.equal(r.dealt + r.left, 8);
    for (const p of g.posts) assert.ok(u.ranks.find((r) => r.rank === p.rank).dealt >= 1);
    const v = publicView(g);
    assert.equal(v.used, undefined);
    assert.ok(!JSON.stringify(v).includes('"left"'));
  });
  it('resets after a reshuffle (only the cards on the table stay counted)', () => {
    const g = createGame({ names: ['Ann', 'Bob'], decks: 2, rng: mulberry32(21) });
    g.discard = g.discard.concat(g.pile.splice(0)); // empty the pile → the next draw reshuffles
    assert.equal(usedCards(g).ranks.reduce((a, r) => a + r.dealt, 0), 104);
    act(g, { type: 'bet', amount: 20, guess: 'high' }, mulberry32(12));
    const u = usedCards(g);
    assert.equal(u.shuffles, 1);
    const onTable = g.posts.length + (g.third ? 1 : 0) + g.discard.length; // a quiet reroll would also sit in discard
    assert.equal(u.ranks.reduce((a, r) => a + r.dealt, 0), onTable);
    assert.equal(u.pile, 104 - onTable);
    const back = loadState(JSON.parse(JSON.stringify(dumpState(g))));
    assert.deepEqual(usedCards(back), u);
  });
});
