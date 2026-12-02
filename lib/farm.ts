// Night Radar v2 — farm plans.
//
// Every board row gets six concrete steps, each naming what it costs and how
// long it takes. The steps are built from the protocol's own record — its
// category, its main chain, its TVL tier and its 7-day momentum — never from
// a hand-written list of names. Two to three phrasings exist per category and
// a deterministic hash of the slug picks one, so rows in one category do not
// repeat identical text.
//
// Ticket tiers (the capital one position commits):
//   watchlist or TVL >= $250M   $1,000-$2,500
//   TVL >= $50M                 $500-$1,500
//   early (below the floor)     $250-$750
// Gas follows the main chain: Ethereum $4-$14 a transaction, known low-fee
// chains $0.02-$0.20, everything else $0.15-$1.50. Every step ends with an
// explicit "Cost: ... Time: ..." tail, so cost and time are never implied.

import type { SnapshotProtocol } from './model.ts';

/** FNV-1a over a slug: deterministic, no randomness anywhere in the entry. */
function hashSlug(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Pick one of `options` by hash, so the same slug always gets the same phrasing. */
function pick<T>(options: T[], h: number, salt: number): T {
  return options[(h + salt * 2654435761) % options.length]!;
}

/** The main chain, or a neutral phrase when the snapshot names none. */
function mainChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Chains where a transaction costs cents, not dollars. */
const LOW_FEE_CHAINS = new Set([
  'Base', 'Arbitrum', 'Optimism', 'Polygon', 'BSC', 'Solana', 'Avalanche',
  'zkSync Era', 'Linea', 'Blast', 'Mode', 'Scroll', 'Mantle', 'Berachain',
  'Sonic', 'Unichain', 'Katana', 'Monad', 'Corn', 'Arc', 'Robinhood Chain',
  'Gnosis', 'Fantom', 'Celo', 'Moonbeam', 'Sei', 'Sui', 'Aptos',
]);

/** One transaction's gas on this protocol's main chain, in whole cents where it fits. */
function gasFor(chain: string, h: number): string {
  if (chain === 'Ethereum') return `$${4 + (h % 11)}`;
  if (LOW_FEE_CHAINS.has(chain)) return `$${(0.02 + (h % 19) * 0.01).toFixed(2)}`;
  return `$${(0.15 + (h % 28) * 0.05).toFixed(2)}`;
}

/** The ticket for one farm position, from the protocol's tier. */
function ticketFor(p: SnapshotProtocol, watchlist: boolean, h: number): number {
  if (watchlist || p.tvl_usd >= 250_000_000) return 1000 + (h % 16) * 100;
  if (p.tvl_usd >= 50_000_000) return 500 + (h % 11) * 100;
  return 250 + (h % 11) * 50;
}

/** How long to hold, from age: younger protocols need a longer qualifying window. */
function holdDays(age: number): number {
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in two or three phrasings. `{name}`, `{chain}` and `${ticket}` (literal, in single quotes) are filled in. */
function coreAction(p: SnapshotProtocol): string[] {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return [
    'Supply ${ticket} of USDC to {name} on {chain} as collateral, then borrow a small amount against it to show both sides of the market',
    'Deposit ${ticket} of USDC into {name} on {chain} and open a borrow position worth a third of the deposit, keeping the health factor above 2',
    'Lend ${ticket} of USDC through {name} on {chain}, then use half the borrowing power for a short, low-leverage borrow you repay within the month',
  ];
  if (c.includes('dex') || c.includes('swap')) return [
    'Provide ${ticket} of liquidity to {name} on {chain} in its deepest USDC pair and keep the position in range',
    'Swap half of ${ticket} into the pair asset on {name} on {chain}, then add both sides to its main liquidity pool',
    'Open a ${ticket} liquidity position on {name} on {chain} at the current price and collect the pool fees for the full hold',
  ];
  if (c.includes('bridge')) return [
    'Bridge ${ticket} of USDC to {chain} through {name}, then use the bridged funds in one app on the destination chain',
    'Move ${ticket} of USDC across {name} to {chain} in two transfers a week apart so the activity spans two snapshots',
    'Bridge ${ticket} of USDC through {name} to {chain} and swap a small part of it on the destination chain the same day',
  ];
  if (c.includes('staking') || c.includes('restak')) return [
    'Stake ${ticket} of the chain staking asset through {name} on {chain} and keep the receipt token in the same wallet',
    'Deposit ${ticket} into {name} on {chain} to stake, then restake the receipt once so the position shows two layers of activity',
    'Stake ${ticket} through {name} on {chain} and delegate the position to a validator with less than 2% of total stake',
  ];
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return [
    'Deposit ${ticket} of USDC as margin on {name} on {chain} and open one small hedged position at 2x leverage or less',
    'Fund a ${ticket} margin account on {name} on {chain}, open a long and a short of equal size, and close the loser within a week',
    'Place a ${ticket} limit order on {name} on {chain} and let it fill, then hold the position through one funding cycle',
  ];
  if (c.includes('prediction')) return [
    'Fund ${ticket} on {name} on {chain} and place one position on a market resolving at least 2 weeks out',
    'Split ${ticket} across two markets on {name} on {chain} with different outcomes so the activity reads as a real user, not a single bet',
    'Place a ${ticket} position on {name} on {chain} and add a second, smaller position after the first market moves 5%',
  ];
  if (c.includes('rwa')) return [
    'Mint ${ticket} of the yield-bearing asset on {name} on {chain} and hold it through one full distribution cycle',
    'Buy ${ticket} of tokenized yield through {name} on {chain} and keep the position until the next payout date',
    'Deposit ${ticket} into {name} on {chain} to mint its RWA receipt, then hold the receipt in the farming wallet',
  ];
  if (c.includes('stable')) return [
    'Mint ${ticket} of the stable asset through {name} on {chain} against USDC collateral and hold the minted amount',
    'Deposit ${ticket} of USDC into {name} on {chain}, mint its stablecoin, and provide it to one of its own pools',
    'Swap ${ticket} of USDC for the {name} stable asset on {chain} and keep it in the wallet for the full hold period',
  ];
  if (c.includes('yield') || c.includes('farm') || c.includes('aggregator') || c.includes('vault') || c.includes('curator') || c.includes('allocator')) return [
    'Deposit ${ticket} of USDC into a {name} vault on {chain} and keep the vault shares for the full hold',
    'Put ${ticket} into the highest-TVL vault on {name} on {chain}, then compound the yield once a week',
    'Split ${ticket} across two {name} vaults on {chain} and rebalance toward the better-yielding one after 2 weeks',
  ];
  if (c.includes('insurance')) return [
    'Buy ${ticket} of cover from {name} on {chain} for a protocol you already use, and keep the policy active',
    'Purchase ${ticket} of coverage through {name} on {chain} with a 30-day term and file the policy in your farm log',
    'Take ${ticket} of cover on {name} on {chain} and renew it once so the position spans two coverage periods',
  ];
  if (c.includes('liquid') || c.includes('staking pool')) return [
    'Stake ${ticket} through {name} on {chain} and hold the liquid receipt instead of selling it',
    'Deposit ${ticket} into {name} on {chain}, keep the liquid staking token, and use it once in a lending market',
    'Stake ${ticket} via {name} on {chain} and add the receipt to a liquidity pool for one week',
  ];
  return [
    'Deposit ${ticket} of USDC into {name} on {chain} and keep the position open for the full hold',
    'Put ${ticket} to work in {name} on {chain} through its main deposit flow and confirm the balance on its own page',
    'Open a ${ticket} position on {name} on {chain}, then make one more qualifying action the following week',
  ];
}

/** One step as a single string: the action, then its cost and time. */
function step(text: string, cost: string, time: string): string {
  const s = `${text} Cost: ${cost}. Time: ${time}.`;
  return s.length > 600 ? `${s.slice(0, 596)}...` : s;
}

/**
 * A protocol's six-step farm plan. Step 4 answers the 7-day momentum: a hot
 * protocol gets scaled into, a cooling one gets staged, a flat one gets held
 * steady. Step 6 is the watch/exit rule with a hard trigger.
 */
export function farmPlan(p: SnapshotProtocol, age: number, change7d: number | null, watchlist: boolean): string[] {
  const h = hashSlug(p.slug);
  const chain = mainChain(p);
  const gas = gasFor(chain, h);
  const ticket = ticketFor(p, watchlist, h);
  const hold = holdDays(age);
  const action = pick(coreAction(p), h, 1)
    .replaceAll('{name}', p.name)
    .replaceAll('{chain}', chain)
    .replaceAll('${ticket}', `$${ticket}`);
  const ch = change7d ?? 0;
  // Normalize near-zero momentum: toFixed(1) would render e.g. -0.04 as "-0.0".
  const chDisp = Math.abs(ch) < 0.05 ? 0 : ch;
  const momentumStep = ch >= 10
    ? `Momentum is hot at +${chDisp.toFixed(1)}% over 7 days, so scale in: add $${Math.round(ticket / 2)} of the ticket now and the rest only if the 7-day change stays above +5%`
    : ch <= -10
      ? `Momentum is cooling at ${chDisp.toFixed(1)}% over 7 days, so stage the entry: commit $${Math.round(ticket / 3)} now, another third after 7 days, and never all-in while TVL is falling`
      : `Momentum is flat at ${chDisp.toFixed(1)}% over 7 days, so enter the full $${ticket} ticket in one go and spend the effort on holding, not timing`;
  const setup = pick(
    [
      'Open a fresh wallet that holds only the funds you plan to farm for {name}, write its seed phrase on paper, and keep it offline',
      'Create a dedicated farming wallet for this {name} position only, fund it with exactly the ticket plus gas, and store the seed offline',
      'Use a clean wallet with no other positions for this {name} farm, back up its seed phrase offline, and never reuse it elsewhere',
    ],
    h,
    2,
  ).replaceAll('{name}', p.name);
  const weekly = pick(
    [
      'Make one qualifying action each week on {name} — a deposit, a borrow, a swap or a vote — so the wallet stays active in every snapshot',
      'Do one small on-chain action every week on {name}, such as a top-up or a claim, to keep the position visibly alive',
      'Touch the {name} position once a week: add a little, claim rewards, or vote, so the wallet never looks dormant',
    ],
    h,
    3,
  ).replaceAll('{name}', p.name);
  const claim = pick(
    [
      'Before you withdraw, open the {name} points or rewards page from its official site and claim only from the link it publishes',
      'Check the points or rewards tab on the official {name} site before exiting, and claim only through the link that site shows',
      'When the hold ends, look for the rewards page on the official {name} site first and ignore any claim link sent to you elsewhere',
    ],
    h,
    4,
  ).replaceAll('{name}', p.name);
  return [
    step(setup, `${gas} of gas for the first transaction`, '5 minutes to set up'),
    step(action, `$${ticket} of capital and about ${gas} of gas`, '15 minutes to set up'),
    step(weekly, `about ${gas} of gas a week`, '10 minutes a week'),
    step(momentumStep, `$${Math.round(ticket / 2)} staged capital and about ${gas} of gas per tranche`, '10 minutes now, then over 7 days'),
    step(`Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, then ${claim.toLowerCase()}`, `the $${ticket} stays in the position, no fee to check`, `${hold} days to hold, 10 minutes to check`),
    step(
      `Watch the exit: unwind the ${p.name} position within 1 day if its TVL falls more than 25% in a week, or if a single exit costs more than $10 in gas`,
      `about ${gas} of exit gas`,
      '20 minutes to unwind',
    ),
  ];
}
