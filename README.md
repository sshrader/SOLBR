# SOLBR

**Last one standing.** A battle royale shooter on an island of fields, forests and villages, in the browser, on computers and phones. Free to play, and the coin's creator fees are the prize.

Everybody parachutes in with a Blaster. Search the houses, barns and camps for a Rapid, a Scatter or a Rail, use the trees and walls, watch for supply drops, stay inside the closing ring, outlast the rest. Up to 24 players by default, two to three minutes a round. Every round is a new island, 160 to 224 metres across depending on how many play.

Earlier versions are on their own branches: `neon-rooftops` (the same shooter on a small city roof) and `last-one-on-the-rug` (turn-based).

## Try it on your own computer

Works on Windows, Mac and Linux. Needs [Node.js](https://nodejs.org) 20 or newer. Nothing here costs anything.

```
npm install
npm run demo
```

**`npm run demo`** needs no Solana at all. A pretend chain runs inside the program: fees arrive every few seconds, get claimed each minute, and winners get "paid" in pretend SOL. Open http://localhost:3000, sign in with Phantom and win a round. The office is at `/office`, with any password.

**`npm run dev`** is the same site on devnet, with real transactions in test SOL. Run `npm run wallet` first; it finds `prize-wallet.json` by itself. Other settings go in a file called `.env`, one `NAME=value` a line:

```
DEVNET_RPC_URL=https://your-devnet-rpc
```

To get some fees to claim, launch a coin in `/office` and press **Test trade** beside it. That buys and sells it a few times from your own wallet (devnet only). Fees from your first buy at launch go to the launch wallet, not the pot, because they come before the split.

Both need only one signed-in wallet for a round to pay, so you can test alone. Neither will ever run on mainnet. Delete `data` to start over.

## Put it on Railway

1. New Project, Deploy from GitHub repo, `sshrader/SOLBR`. The build and start commands are in `railway.json`. **Run one replica only**, because rounds live in memory. Pick the region nearest your players: ping matters in this one.
2. Add a **volume** at `/data`. Without it, prizes waiting to be paid are forgotten on every deploy.
3. On your own computer, run `npm run wallet`. It makes a new prize wallet in `prize-wallet.json`. Back that file up and never commit it.
4. Set the variables below, then Settings, Networking, Generate Domain, and set `PUBLIC_URL` to that address.

### Test on devnet first

You can do all of this on your own computer with `npm run dev` and save the hosting. Or on Railway:

Set `ADMIN_TOKEN`, `PRIZE_WALLET_KEY`, `PUBLIC_URL` and `DEVNET_RPC_URL`. Then:

1. Send the prize wallet about 0.5 devnet SOL. The pot shows up on the front page.
2. In `/office`, launch a test coin on pump.fun from a different wallet, press **Test trade** beside it, and then **Claim fees now**. The pot should grow.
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
| `PRIZE_DAMAGE` | Damage somebody must do in a round to win its prize. Default 30. Stops idle wallets collecting |
| `LOBBY_SECONDS`, `FILL_TO`, `MAX_PLAYERS` | Defaults 25, 12, 24 (at most 32). `BOTS=off` waits for two people instead |
| `PINATA_JWT`, `PINATA_GATEWAY` | Pins the coin's picture and details to IPFS. Without it they are served from `/data` |

## Where the prize comes from

- **pump.fun (recommended).** The launch writes the prize wallet into the coin's own fee split. Anybody may trigger that split, so the server claims without ever having your launch wallet's key. It works on the curve and after graduation.
- **Raydium LaunchLab.** The platform account made in the office names the prize wallet as the one that collects its platform fee. The server claims that until the coin graduates. Fees from the Raydium pool afterwards are not claimed.
- **A coin launched elsewhere** feeds the pot only if the prize wallet is in its fee split, or launched it.

Each claim is tried on the network first and sent only if it adds to the wallet.

## How a prize is paid

The prize is fixed when the round starts. At the end it goes to the best placed signed-in wallet. The signed transaction is written to `/data` before it is sent, and a new one is made only when the first can no longer land, so a crash or a bad RPC does not pay anybody twice. `test/treasury.test.js` tries that against a node that drops transactions, loses replies and goes away mid-payment.

## How it stays quick

- The server plays the round thirty times a second and has the last word on every step and hit. Pages only say which buttons are down.
- Your own character moves at once: the page runs the same movement code (`shared/sim.js`) and checks itself against the server's answer. `test/lag.test.js` measures the two at pings up to 250 ms.
- Everybody else is shown a tenth of a second late, so they glide instead of jumping.
- 24 players and 100 people watching took under a tenth of one CPU core and about 100 MB in a local test, and each page received about 3 KB a second.
- A slow graphics card gets a plainer picture by itself. `SOLBR.stats` in the browser's console shows your ping.

## Cheating

The server gives a changed page nothing extra: no faster running or shooting, and no positions of people out of sight range (it does include people nearby behind trees and rocks, but not people inside a house you can't see into). People who only watch see the round four seconds late.

What it can't stop is a script that aims, or friends teaming up, or one person with several aged wallets and connections. So mainnet starts in `review`, and the office shows each winner's shots, hit rate and knockouts next to the button that pays them.

## Before real money

Giving away money by playing a game is regulated in many places, and the rules turn on things like whether entry is free, how much is luck, and where players live. Entry here is free and never needs the coin, on purpose. If you charge for entry or require holding the coin, that changes. Ask a lawyer before going live.

## Where things are

| Path | What |
|---|---|
| `shared/sim.js` | The rules: map, movement, guns, ring. Guns and speeds to tune are at the top |
| `shared/wire.js` | The packed messages between page and server |
| `server/arena.js`, `bots.js` | Lobby, the thirty-a-second loop, results, house bots |
| `server/treasury.js` | The prize wallet: claiming, the pot, paying. The only file that touches the key |
| `server/index.js`, `launch.js`, `core.js` | Routes and live updates, the launcher's server side, settings and sessions |
| `src/game/` | The page: `world.js` (the island), `soldier.js` (soldiers, guns, animation), `scene.js` (camera, light, effects), `fight.js` and `predict.js` (network), `input.js`, `sound.js`, `main.js` |
| `src/office.js`, `src/launch/` | The office, and the launch code from Degen4 with its checks before signing |

`npm test` runs the simulation, lag, prize wallet and server tests. `npm run test:guard` checks the launch guards against the real SDKs.
