import { $, el, link, sol } from './ui.js';
import { replay } from '../shared/game.js';
fetch('/api/state').then((r) => r.json()).then(({ pot: p, cluster }) => {
  if (!p.address) return $('prizeFacts').append(el('li', '', 'There is no prize wallet yet, so rounds are played for fun.'));
  $('prizeFacts').append(el('li', '', 'Each winner gets ' + Math.round(p.share * 100) + '% of the pot. The rest starts the next one.'), el('li', '', 'A round pays when at least ' + p.need + ' signed-in wallets play and the prize is ' + sol(p.min) + ' SOL or more. Otherwise the pot rolls over.'), el('li', '', p.mode === 'auto' ? 'Prizes are sent automatically, straight after the round.' : p.mode === 'review' ? 'The owner checks each round before its prize is sent.' : 'Payouts are switched off at the moment.'), el('li', '', 'Everything in and out is public: ', link('see the prize wallet', 'https://explorer.solana.com/address/' + p.address + (cluster === 'mainnet' ? '' : '?cluster=devnet')), cluster === 'mainnet' ? '.' : ' (test SOL).'));
}).catch(() => {});
$('check').addEventListener('click', async () => {
  const out = $('result'); out.textContent = 'Checking\u2026';
  try {
    const last = (await (await fetch('/api/rounds')).json())[0]; if (!last) { out.textContent = 'No round has finished yet.'; return; } const r = await (await fetch('/api/round/' + last.n)).json();
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(r.seed)))].map((b) => b.toString(16).padStart(2, '0')).join(''), again = replay(r.seed, r.people.length, r.log).ranking;
    const ok = h === r.commit && again.join() === r.rank.join(); out.textContent = ok ? 'Round ' + r.n + ' checks out. The fingerprint matches the draw, and replaying all ' + r.turns + ' turns gives the same winner: ' + r.people[r.winner ?? r.rank[0]].name + '.' : 'Round ' + r.n + ' does NOT match. ' + (h === r.commit ? 'The replay gives a different result.' : 'The draw is not the one that was promised.');
  } catch (e) { out.textContent = 'That could not be checked just now. Try again.'; }
});
