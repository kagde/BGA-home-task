/**
 * Blockchain persistence layer.
 *
 * Persists the in-memory Blockchain singleton to a plain JSON file so that chain state
 * survives a server restart. All file I/O is wrapped in try/catch — a persistence failure
 * must never crash the process.
 *
 * File shape (blockchain.json):
 * {
 *   "version": 1,                  // schema version, increment on breaking changes
 *   "savedAt": 1700000000000,      // ms since epoch when the snapshot was written
 *   "difficulty": 2,
 *   "miningReward": 100,
 *   "chain": [
 *     {
 *       "timestamp": 0,
 *       "previousHash": "0",
 *       "hash": "...",
 *       "nonce": 0,
 *       "transactions": [
 *         { "fromAddress": "...", "toAddress": "...", "amount": 100,
 *           "timestamp": 1700000000000, "signature": "..." }
 *       ]
 *     }
 *   ],
 *   "pendingTransactions": [ ...same shape as transactions... ]
 * }
 */

const fs = require('fs/promises');
const path = require('path');

const config = require('../config');
const logger = require('../utils/logger');
const { Block, Transaction } = require('../models/blockchain');

const SCHEMA_VERSION = 1;

// Serialises concurrent save() calls so two writers never race on the same tmp file.
let saveQueue = Promise.resolve();

/**
 * Resolves the configured snapshot path. Relative paths are anchored at the current
 * working directory (i.e. the project root when started via the npm scripts).
 * @returns {string} absolute path to the snapshot file
 */
const resolveFilePath = () => {
  const configured = config.persistence.filePath;
  return path.isAbsolute(configured)
    ? configured
    : path.join(process.cwd(), configured);
};

/**
 * Serialises the blockchain to a JSON file. Writes atomically via a temp file + rename so
 * a crash mid-write cannot leave a half-written snapshot on disk.
 *
 * @param {import('../models/blockchain').Blockchain} blockchain
 * @returns {Promise<boolean>} true if the snapshot was written, false on any failure
 */
const save = (blockchain) => {
  const snapshot = {
    version: SCHEMA_VERSION,
    savedAt: Date.now(),
    difficulty: blockchain.difficulty,
    miningReward: blockchain.miningReward,
    chain: blockchain.chain.map(serialiseBlock),
    pendingTransactions: blockchain.pendingTransactions.map(serialiseTransaction),
  };

  const next = saveQueue.then(() => writeSnapshot(snapshot));
  // keep the queue alive even on rejection so subsequent saves still run
  saveQueue = next.catch(() => {});
  return next;
};

/**
 * Performs the actual atomic write: serialise → write to `*.tmp` → rename onto the final
 * path. The rename is atomic on POSIX filesystems, so the snapshot file is never observed
 * in a half-written state. Errors are logged and swallowed so persistence failures cannot
 * crash the server.
 * @param {object} snapshot - already-serialised snapshot, matching the file shape doc
 * @returns {Promise<boolean>} true on success, false on any error
 */
const writeSnapshot = async (snapshot) => {
  const filePath = resolveFilePath();
  const tmpPath = `${filePath}.tmp`;
  try {
    await fs.writeFile(tmpPath, JSON.stringify(snapshot), 'utf8');
    await fs.rename(tmpPath, filePath);
    logger.debug(`Persisted blockchain snapshot (${snapshot.chain.length} blocks)`);
    return true;
  } catch (err) {
    logger.error(`Failed to persist blockchain: ${err.message}`);
    try {
      await fs.unlink(tmpPath);
    } catch {
      // tmp file may not exist – ignore
    }
    return false;
  }
};

/**
 * Loads a previously persisted snapshot and returns rehydrated Block/Transaction instances
 * alongside the difficulty / miningReward.
 *
 * Returns `null` (and logs a warning) for any of the recoverable failure modes:
 *   - file does not exist
 *   - file contains invalid JSON
 *   - snapshot is structurally invalid
 *   - rehydrated chain fails isChainValid()
 *
 * Callers are responsible for applying the returned state onto a Blockchain instance.
 *
 * @returns {Promise<null | {
 *   chain: import('../models/blockchain').Block[],
 *   pendingTransactions: import('../models/blockchain').Transaction[],
 *   difficulty: number,
 *   miningReward: number
 * }>}
 */
const load = async () => {
  const filePath = resolveFilePath();

  let raw;
  try {
    raw = await fs.readFile(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') {
      logger.info('No persisted blockchain found, starting fresh');
    } else {
      logger.warn(`Failed to read persisted blockchain (${err.message}), starting fresh`);
    }
    return null;
  }

  let snapshot;
  try {
    snapshot = JSON.parse(raw);
  } catch (err) {
    logger.warn(`Persisted blockchain is corrupt (${err.message}), starting fresh`);
    return null;
  }

  if (!isStructurallyValid(snapshot)) {
    logger.warn('Persisted blockchain failed structural validation, starting fresh');
    return null;
  }

  let chain;
  let pendingTransactions;
  try {
    chain = snapshot.chain.map(deserialiseBlock);
    pendingTransactions = snapshot.pendingTransactions.map(deserialiseTransaction);
  } catch (err) {
    logger.warn(`Failed to rehydrate blockchain (${err.message}), starting fresh`);
    return null;
  }

  // Integrity-check the chain using the same logic the live Blockchain uses. We borrow a
  // throw-away instance rather than duplicate the validation here so the rules stay in
  // one place.
  const { Blockchain } = require('../models/blockchain');
  const probe = new Blockchain(snapshot.difficulty, snapshot.miningReward);
  probe.chain = chain;
  probe.pendingTransactions = pendingTransactions;
  if (!probe.isChainValid()) {
    logger.warn('Persisted blockchain failed integrity check, starting fresh');
    return null;
  }

  logger.info(
    `Restored blockchain (${chain.length} blocks, ${pendingTransactions.length} pending)`
  );

  return {
    chain,
    pendingTransactions,
    difficulty: snapshot.difficulty,
    miningReward: snapshot.miningReward,
  };
};

/**
 * Deletes the persisted snapshot. Useful for tests / resetting state.
 * @returns {Promise<boolean>}
 */
const clear = async () => {
  const filePath = resolveFilePath();
  try {
    await fs.unlink(filePath);
    logger.info('Cleared persisted blockchain snapshot');
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return true;
    logger.error(`Failed to clear blockchain snapshot: ${err.message}`);
    return false;
  }
};

/**
 * Reduces a Transaction instance to its on-disk shape (only the persisted fields, none of
 * the prototype methods).
 * @param {import('../models/blockchain').Transaction} tx
 */
const serialiseTransaction = (tx) => ({
  fromAddress: tx.fromAddress,
  toAddress: tx.toAddress,
  amount: tx.amount,
  timestamp: tx.timestamp,
  signature: tx.signature,
});

/**
 * Reduces a Block instance to its on-disk shape, including its serialised transactions.
 * @param {import('../models/blockchain').Block} block
 */
const serialiseBlock = (block) => ({
  timestamp: block.timestamp,
  previousHash: block.previousHash,
  hash: block.hash,
  nonce: block.nonce,
  transactions: block.transactions.map(serialiseTransaction),
});

/**
 * Reconstructs a Transaction instance from a serialised snapshot entry. The constructor's
 * optional `timestamp` arg is used so the rehydrated tx hashes identically to the original,
 * which is what makes signature verification work after a restart.
 * @returns {import('../models/blockchain').Transaction}
 */
const deserialiseTransaction = (raw) => {
  const tx = new Transaction(raw.fromAddress, raw.toAddress, raw.amount, raw.timestamp);
  tx.signature = raw.signature || '';
  return tx;
};

/**
 * Reconstructs a Block instance. The constructor would normally recompute `hash` from the
 * fresh payload; we overwrite `nonce` and `hash` from the stored values so chain integrity
 * checks see the same hash that was originally mined.
 * @returns {import('../models/blockchain').Block}
 */
const deserialiseBlock = (raw) => {
  const txs = (raw.transactions || []).map(deserialiseTransaction);
  const block = new Block(raw.timestamp, txs, raw.previousHash);
  block.nonce = raw.nonce;
  block.hash = raw.hash;
  return block;
};

/**
 * Shallow shape validation for a parsed snapshot. Catches the easy mistakes (missing
 * fields, wrong types, unknown schema version) before we attempt to rehydrate. A snapshot
 * that passes this check can still fail the full integrity check inside `load`.
 * @param {unknown} snapshot
 * @returns {boolean}
 */
const isStructurallyValid = (snapshot) =>
  snapshot &&
  typeof snapshot === 'object' &&
  snapshot.version === SCHEMA_VERSION &&
  Array.isArray(snapshot.chain) &&
  Array.isArray(snapshot.pendingTransactions) &&
  typeof snapshot.difficulty === 'number' &&
  typeof snapshot.miningReward === 'number';

module.exports = { save, load, clear, SCHEMA_VERSION };
