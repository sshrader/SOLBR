# SOLBR

**Last one on the rug.** A Solana battle royale on a flying rug that keeps getting pulled. Free to play, and the coin's creator fees are the prize.

Every turn, everybody secretly picks one move: **step**, **shove** or **brace**. All the moves happen at once, then the striped tiles go, with anybody still on them. A shove sends your neighbour two tiles. A brace sends the shover flying instead. Stepping dodges both. Up to 48 players, two to three minutes a round.

It is built on turns so that ping doesn't matter: the page sends one tiny message a turn and the server answers with one. It also means fast reflexes, human or scripted, win nothing.

## Try it

```
npm install
npm run dev
```

Open http://localhost:3000. Bots fill the empty seats. `/office` takes any password in `npm run dev`. Delete `data` to start over.

## Put it on Railway

1. New Project, Deploy from GitHub repo, `sshrader/SOLBR`. The build and start commands are in `railway.json`. **Run one replica only**, because rounds live in memory.
2. Add a **volume** at `/data`. Without it, prizes waiting to be paid are forgotten on every deploy.
3. On your own computer, run `npm run wallet`. It makes a new prize wallet in `prize-wallet.json`. Back that file up and never commit it.
4. Set the variables below, then Settings, Networking, Generate Domain, and set `PUBLIC_URL` to that address.

### Test on devnet first

Set `ADMIN_TOKEN`, `PRIZE_WALLET_KEY`, `PUBLIC_URL` and `DEVNET_RPC_URL`. Then:

1. Send the prize wallet about 0.5 devnet SOL. The pot shows up on the front page.
2. In `/office`, launch a test coin on pump.fun from a different wallet, trade it a little, and press **Claim fees now**. The pot should grow.
3. Set `MIN_WALLETS=2`, play a round from two browsers with two wallets, and check that the winner was paid.

### Go live

Set `CLUSTER=mainnet` and `RPC_URL` (a private one). Use a **new** prize wallet and give it about 0.03 SOL for network fees. Launch from `/office`. Payouts wait for your yes in the office until you set `PAYOUT=auto`. Watch a few rounds before you do.

| Variable | Meaning |
|---|---|
| `ADMIN_TOKEN` | Unlocks `/office`. Make it long and random: it can approve prizes |
| `PRIZE_WALLET_KEY` | The prize wallet's private key. Whoever has it has the pot. Keep nothing else in that wallet |
| `CLUSTER` | `mainnet`, anything else is devnet |
| `RPC_URL`, `DEVNET_RPC_URL` | Private RPC addresses, kept on the server |
| `PUBLIC_URL` | The site's https address, used in the coin's details and the sign-in message |
| `PAYOUT` | `auto` sends prizes by itself, `review` waits for you, `off` pays nothing. Default: `review` on mainnet, `auto` on devnet |
| `PRIZE_PCT` | Share of the pot each winner gets. Default 80. The rest starts the next pot |
| `MIN_PRIZE_SOL`, `MAX_PRIZE_SOL` | Below the first the pot rolls over; no round ever pays more than the second. Defaults 0.05 and 5 |
| `MIN_WALLETS` | Signed-in wallets a round needs before it pays. Default 4 |
| `MIN_WALLET_TX` | Transactions a wallet needs in its past to win prizes. Default 5 on mainnet, 0 on devnet |
| `PER_IP` | Players from one connection. Default 2 |
| `BLOCKED_WALLETS` | Wallets that can play but not win, such as yours and your team's |
| `PRIZE_SHARE_BPS` | Prize wallet's share of the creator fees of a pump.fun coin launched here. Default 10000 (all of it). You keep the rest |
| `CLAIM_MINUTES`, `MIN_CLAIM_SOL` | How often to claim, and the least worth claiming. Defaults 5 and 0.01. `CLAIM=off` stops it |
| `RESERVE_SOL` | Kept back for network fees. Default 0.02 |
| `PLATFORM_ID`, `DEVNET_PLATFORM_ID` | LaunchLab only. Create it in the office |
| `TOKEN_CA`, `TOKEN_SYMBOL` | The coin, if it was launched somewhere else |
| `TURN_SECONDS`, `LOBBY_SECONDS`, `FILL_TO`, `MAX_PLAYERS` | Defaults 5, 25, 12, 48. `BOTS=off` waits for two people instead |
| `PINATA_JWT`, `PINATA_GATEWAY` | Pins the coin's picture and details to IPFS. Without it they are served from `/data` |

## Where the prize comes from

- **pump.fun (recommended).** The launch writes the prize wallet into the coin's own fee split. Anybody may trigger that split, so the server claims without ever having your launch wallet's key. It works on the curve and after graduation.
- **Raydium LaunchLab.** The platform account made in the office names the prize wallet as the one that collects its platform fee. The server claims that until the coin graduates. Fees from the Raydium pool afterwards are not claimed.
- **A coin launched elsewhere** feeds the pot only if the prize wallet is in its fee split, or launched it.

Each claim is tried on the network first and sent only if it adds to the wallet.

## How a prize is paid

The prize is fixed when the round starts. At the end it goes to the best placed signed-in wallet. The signed transaction is written to `/data` before it is sent, and a new one is made only when the first can no longer land, so a crash or a bad RPC does not pay anybody twice. `test/treasury.test.js` tries that against a node that drops transactions, loses replies and goes away mid-payment.

## Fairness

A fingerprint of the round's random draw is published before the round and the draw itself after it. `/rules` replays a finished round in the browser and compares. The server does see everybody's picks before the turn is played, so players trust you with that.

Four people who know each other can still team up, and so can one person with several aged wallets and connections. That is why mainnet starts in `review`.

## Before real money

Giving away money by playing a game is regulated in many places, and the rules turn on things like whether entry is free, how much is luck, and where players live. Entry here is free and never needs the coin, on purpose. If you charge for entry or require holding the coin, that changes. Ask a lawyer before going live.

## Where things are

| Path | What |
|---|---|
| `shared/game.js` | The rules. Pure and replayable, used by the server, the page and the tests |
| `server/arena.js`, `bots.js` | Lobby, turns, results, house bots |
| `server/treasury.js` | The prize wallet: claiming, the pot, paying. The only file that touches the key |
| `server/index.js`, `launch.js`, `core.js` | Routes and live updates, the launcher's server side, settings and sessions |
| `src/game/` | The page: `draw.js` (the rug), `sound.js`, `main.js` |
| `src/office.js`, `src/launch/` | The office, and the launch code from Degen4 with its checks before signing |

`npm test` runs the rules, prize wallet and server tests. `npm run test:guard` checks the launch guards against the real SDKs.
