'use strict';
// House bots fill empty seats so a round is worth playing at any hour. They are labelled as bots, they see only what players see
// (never anybody's move, never which tiles go next), and they can never win a prize.
const { DIRS, GONE, SOLID, tileAt, living } = require('../shared/game');
const NAMES = ['Moth', 'Lint', 'Tassel', 'Fringe', 'Bobbin', 'Selvage', 'Burlap', 'Doily', 'Thimble', 'Felt', 'Crumb', 'Hoover', 'Slipper', 'Dustpan', 'Ottoman', 'Tack'];

function botMove(s, me, rnd = Math.random) {
  const near = DIRS.map(([dx, dy], d) => ({ d, x: me.x + dx, y: me.y + dy })), folk = living(s).filter((p) => p !== me), on = (x, y) => folk.find((p) => p.x === x && p.y === y);
  const solid = near.filter((n) => tileAt(s, n.x, n.y) === SOLID), safe = tileAt(s, me.x, me.y) === SOLID;
  const open = solid.filter((n) => !on(n.x, n.y)), room = (n) => DIRS.filter(([dx, dy]) => tileAt(s, n.x + dx, n.y + dy) === SOLID).length + rnd() * 1.5;
  open.sort((a, b) => room(b) - room(a));
  if (!safe) return open.length ? { a: 'step', d: open[0].d } : solid.length ? { a: 'step', d: solid[0].d } : { a: 'shove', d: Math.floor(rnd() * 4) };
  const foes = near.filter((n) => on(n.x, n.y)), r = rnd();
  if (foes.length) {
    const kill = foes.filter((n) => [1, 2].some((k) => tileAt(s, n.x + DIRS[n.d][0] * k, n.y + DIRS[n.d][1] * k) !== SOLID));
    if (kill.length && r < 0.6) return { a: 'shove', d: kill[0].d };
    if (r < 0.3) return { a: 'shove', d: foes[0].d };
    if (r < 0.7) return { a: 'brace' };
  } else if (r < 0.25) return null;
  return open.length ? { a: 'step', d: open[0].d } : { a: 'brace' };
}
module.exports = { botMove, NAMES };
