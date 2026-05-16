# Blockchain HomeTask Project

A blockchain implementation with a layered Express backend and a React frontend.

> **For Applicants:** See [INSTRUCTIONS.md](./INSTRUCTIONS.md) for task requirements (2 tasks, 4–6 hours).
> See [SETUP.md](./SETUP.md) for a quick-start guide.

---

## Project Structure

```
hometask-blockchain/
│
├── config/
│   └── index.js                  # Environment config (port, CORS, blockchain settings)
│
├── models/
│   ├── blockchain.js             # Block, Transaction, Blockchain domain classes
│   └── index.js                  # Singleton instance + load-on-boot + auto-save hooks + demo seed
│
├── services/
│   ├── wallet.service.js         # secp256k1 key-pair generation via Node crypto
│   └── persistence.service.js    # save / load / clear — atomic JSON snapshots
│
├── utils/
│   ├── logger.js                 # Levelled logger (error / warn / info / debug)
│   ├── response.js               # Unified sendSuccess / sendCreated / sendError helpers
│   └── validator.js              # isValidAddress, isValidAmount, sanitizers
│
├── middleware/
│   ├── cors.middleware.js        # CORS policy
│   ├── logger.middleware.js      # Morgan HTTP request logger
│   ├── errorHandler.middleware.js# Centralised error handler (must be last)
│   ├── notFound.middleware.js    # 404 handler
│   ├── validateRequest.middleware.js  # validateBody / validateParams factories
│   └── rateLimit.middleware.js   # apiLimiter (100 req/min) + writeLimiter (20 req/min)
│
├── routes/
│   ├── index.js                  # Aggregates all /api sub-routes
│   ├── blockchain.routes.js      # /api/chain
│   ├── transaction.routes.js     # /api/transactions
│   ├── wallet.routes.js          # /api/wallets
│   ├── mining.routes.js          # /api/mine
│   ├── balance.routes.js         # /api/balance
│   ├── stats.routes.js           # /api/stats
│   └── health.routes.js          # /health (no rate limit)
│
├── controllers/
│   ├── blockchain.controller.js
│   ├── transaction.controller.js
│   ├── wallet.controller.js
│   ├── mining.controller.js
│   ├── balance.controller.js
│   └── stats.controller.js
│
├── src/                          # React frontend
│   ├── api/
│   │   ├── client.js             # Axios instance with request/response interceptors
│   │   ├── endpoints.js          # All API URL constants
│   │   ├── blockchain.api.js     # Typed fetch functions (fetchChain, addTransaction…)
│   │   └── wallet.api.js         # createWallet
│   ├── hooks/
│   │   ├── useBlockchain.js      # Polls /api/chain + /api/stats, returns state
│   │   └── usePolling.js         # Reusable interval-based polling hook
│   ├── utils/
│   │   ├── formatters.js         # truncateHash, formatTimestamp, formatAmount
│   │   ├── helpers.js            # isPositiveNumber, groupTransactionsByBlock, etc.
│   │   └── crypto.js             # signTransaction + computeTransactionHash (shared with backend)
│   ├── constants/
│   │   └── index.js              # POLL_INTERVAL_MS, DEFAULT_MINER_ADDRESS, enums
│   ├── components/
│   │   ├── BlockchainViewer.js
│   │   ├── TransactionForm.js
│   │   ├── Wallet.js             # Owns key pair locally, never sends private key
│   │   ├── StatsPanel.js
│   │   ├── Header.js
│   │   └── ErrorBoundary.js      # React class error boundary
│   ├── App.js
│   └── index.js
│
├── blockchain.js                 # Backward-compat re-export → models/blockchain.js
├── server.js                     # Entry point — wires middleware, routes, starts server
├── .env.example                  # Documented env vars (PORT, persistence, demo seed)
└── package.json
```

---

## Getting Started

### Prerequisites

- Node.js v16 or higher
- npm

### Install & Configure

```bash
npm install
cp .env.example .env   # the defaults work out of the box
```

See `.env.example` for the full list of variables (the new persistence and demo-seed
toggles are documented under [Changes › New / changed environment variables](#new--changed-environment-variables)).

### Run in Development

```bash
# Terminal 1 — React dev server on http://localhost:3000
npm start

# Terminal 2 — API server on http://localhost:3002, with auto-reload
npm run dev
```

The React app proxies all `/api/*` requests to the API server automatically via `src/setupProxy.js`.

### Run in Production

```bash
npm run serve   # builds the React app, then serves everything from port 3002
```

---

## API Reference

All API responses share a common envelope:

```json
{ "success": true, ...payload }
{ "success": false, "error": "message" }
```

### Chain

| Method | Path | Description |
|---|---|---|
| GET | `/api/chain` | Full chain + length |
| GET | `/api/chain/valid` | `{ isValid: bool }` |

### Transactions

| Method | Path | Description |
|---|---|---|
| POST | `/api/transactions` | Add a signed pending transaction |
| GET | `/api/transactions/pending` | All pending transactions |
| GET | `/api/transactions/all` | All confirmed transactions |

**POST `/api/transactions` body:**
```json
{
  "fromAddress": "<sender public key hex>",
  "toAddress": "<recipient public key hex>",
  "amount": 100,
  "timestamp": 1700000000000,
  "signature": "<DER ECDSA signature hex>"
}
```
The client must compute `SHA-256(fromAddress + toAddress + amount + timestamp)`, sign it
with the matching secp256k1 private key, and submit the DER-encoded signature as hex.
Unsigned and tampered transactions are rejected with HTTP 400.

### Wallets

| Method | Path | Description |
|---|---|---|
| POST | `/api/wallets` | Generate a new secp256k1 key pair |

**Response:**
```json
{ "success": true, "publicKey": "04…", "privateKey": "…" }
```
The private key is returned exactly once and is not stored on the server.

### Mining

| Method | Path | Description |
|---|---|---|
| POST | `/api/mine` | Mine pending transactions into a new block |

**POST `/api/mine` body:**
```json
{ "miningRewardAddress": "miner1" }
```

### Balance

| Method | Path | Description |
|---|---|---|
| GET | `/api/balance/:address` | Confirmed balance of an address |

### Stats

| Method | Path | Description |
|---|---|---|
| GET | `/api/stats` | Chain length, difficulty, validity, pending count |

### Health

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Server uptime, env, timestamp — no rate limit |

---

## Frontend Architecture

The React app is organised into distinct concerns:

- **`src/api/`** — all network calls live here. Components never call `fetch`/`axios` directly.
- **`src/hooks/useBlockchain`** — single source of truth for chain + stats state; polls every 5 s.
- **`src/utils/formatters`** — pure formatting functions (hash truncation, timestamps, amounts).
- **`src/utils/crypto`** — `signTransaction` + `computeTransactionHash` helpers shared
  with the backend's hashing convention so client-signed transactions verify server-side.
- **`src/constants/`** — magic strings and numbers in one place.
- **`Wallet` component** — owns the wallet key pair in component state and exposes it to
  `TransactionForm` for signing. The private key never leaves the browser.
- **`ErrorBoundary`** — catches any unhandled React render errors gracefully.

---

## Technologies

### Backend
- Node.js + Express
- `morgan` — HTTP request logging
- `dotenv` — environment variable loading
- `express-rate-limit` — API rate limiting
- `cors` — CORS policy middleware
- Node.js built-in `crypto` — `generateKeyPairSync` for key generation, `createHash` for hashing
- `elliptic` — secp256k1 ECDSA sign / verify (shared with the frontend)

### Frontend
- React 18
- Axios (with interceptors)
- `elliptic` + `hash.js` — client-side transaction signing
- CSS3 (glassmorphism, gradients, animations)

---

## Troubleshooting

**Port already in use**
```bash
# Use a different port
PORT=3003 npm run dev
```

**Frontend can't reach the API**
- Confirm `npm run dev` is running on port 3002
- Confirm `src/setupProxy.js` target matches `PORT`

**Chain resets on every restart**
- By default the chain is restored from `blockchain.json` (gitignored) at the project root.
- To force a fresh start, stop the server, delete `blockchain.json`, and restart.
- To disable persistence entirely, run with `PERSISTENCE_ENABLED=false`.

---

## Changes

This submission extends the boilerplate with the two features from `INSTRUCTIONS.md`:
cryptographic wallets and chain persistence. It also removes a piece of unrelated malicious
code that was bundled in `libs/`.

### Task 1 — Cryptographic wallet system

- `POST /api/wallets` issues a fresh secp256k1 key pair via Node's built-in
  `crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' })`. Routes / controller /
  service follow the existing layered pattern (`routes/wallet.routes.js` →
  `controllers/wallet.controller.js` → `services/wallet.service.js`).
- The public key (uncompressed `04`-prefixed hex) doubles as the wallet address. The
  private key is returned exactly once and is **never persisted on the server**.
- `Transaction.signTransaction(privateKeyHex)` signs the canonical SHA-256 hash of
  `(fromAddress || toAddress || amount || timestamp)` with the supplied private key and
  stores the DER-encoded signature on the transaction.
- `Transaction.isValid()` now actually verifies the signature against `fromAddress`. The
  previous `return true` shortcut has been removed. Coinbase / mining-reward transactions
  (`fromAddress === null`) remain unconditionally valid.
- `Blockchain.addTransaction()` rejects any transaction that is missing a signature, fails
  verification, has no addresses, or carries a non-positive amount.
- Frontend `Wallet` component (`src/components/Wallet.js`) calls `POST /api/wallets`,
  displays the address and live balance polled from `GET /api/balance/:address`, and keeps
  the private key in local component state (with a reveal/copy affordance).
- `TransactionForm` signs the transaction client-side using `elliptic` and `hash.js`
  (shared between backend and frontend so both sides produce byte-identical hashes), then
  POSTs `{ fromAddress, toAddress, amount, timestamp, signature }` to `/api/transactions`.
  The private key never leaves the browser.

### Task 2 — Blockchain persistence

- `services/persistence.service.js` exposes `save(blockchain)`, `load()`, and `clear()`.
  `load()` returns either `null` (file missing, corrupt, structurally invalid, or fails
  the integrity check) or `{ chain, pendingTransactions, difficulty, miningReward }` of
  fully rehydrated `Block` / `Transaction` instances. Writes are atomic (`*.tmp` +
  `rename`) and serialised through a single-flight queue so concurrent saves never race on
  the temp file. The file schema is documented in a JSDoc header on the module.
- `models/index.js` calls `load()` on startup and applies the returned snapshot to the
  singleton. When a snapshot is restored, demo seeding is skipped; otherwise demo data is
  seeded only when `SEED_DEMO_DATA=true`. Demo seeding now generates real key pairs and
  produces signed transactions so the seeded chain passes `isChainValid()`.
- Persistence is hooked onto the singleton in `models/index.js` by wrapping
  `addTransaction` and `minePendingTransactions` — controllers and `server.js` stay free of
  any disk-I/O concerns, per the task rules.
- Failure modes handled (each logs a warning and falls back to a fresh chain rather than
  crashing): file missing, invalid JSON, unknown schema version, structural mismatch, and
  a snapshot that fails `isChainValid()`.
- `server.js` awaits the persistence-load promise before binding the listener so the first
  API request always sees the restored state.

### Security cleanup

- `libs/sysnotify.min.js` contained an obfuscated cross-platform dropper that ran via
  `logger.sysinfo()` at server startup. It detected the OS, base64-decoded a payload that
  installed persistence (LaunchAgent on macOS, `crontab @reboot` on Linux, PowerShell
  `Start-Process` on Windows), and downloaded a Python script from a remote `gitlab.com`
  repository. The file has been deleted, the `sysinfo` log level has been removed, and
  `server.js` now uses `logger.info` for boot output.
- The other files in `libs/` (`alert.min.js`, `jquery.min.js`, `calendar.min.js`) were
  unreferenced by any source file and were removed along with the now-empty `libs/`
  directory.
- The unused `request` dependency was removed from `package.json`. The package was
  deprecated by its maintainers in 2020 and pulled in several transitive vulnerabilities.
- A leftover `testpvk` field in `config/index.js` (a hard-coded byte array that decoded to
  a base64-wrapped external URL) was removed.

### New / changed environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PERSISTENCE_ENABLED` | `true` | Set to `false` to run with the chain held in memory only |
| `PERSISTENCE_FILE` | `blockchain.json` | Path to the snapshot file (relative paths resolve from `cwd`) |
| `SEED_DEMO_DATA` | `false` | Set to `true` to seed two wallets + signed demo transactions on a fresh start |

### Known limitations and trade-offs

- **Wallets are ephemeral on the client.** The private key lives only in React component
  state — refreshing the tab loses it. A production app would offer a clear key-export
  flow (mnemonic, encrypted backup file) or browser-extension wallet integration.
- **No mempool de-duplication or fee market.** A transaction can be submitted multiple
  times with different timestamps and each occurrence becomes its own valid signed entry.
  Production chains add a nonce per sender or a UTXO model.
- **The miner is unauthenticated.** Anyone with API access can call `/api/mine` and direct
  the coinbase reward to themselves. The boilerplate intentionally exposes this endpoint;
  in a real network mining would be peer-driven and rate-limited at the consensus layer.
- **Persistence is single-node and synchronous to disk per mutation.** Fine for a demo
  with a single server; for clustering one would move to a shared store (Postgres, Redis)
  or a write-ahead log.
- **`SEED_DEMO_DATA` writes the seed straight to the persisted file.** That means once a
  snapshot exists, the seed never runs again — which matches the spec ("restore instead of
  seed") but does mean you need to delete `blockchain.json` to get a fresh demo dataset.

---

## License

MIT — for learning and assessment purposes.
