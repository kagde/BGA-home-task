/**
 * Process-wide Blockchain singleton plus its boot lifecycle:
 *   1. construct an empty Blockchain (genesis only)
 *   2. await `persistence.load()` and apply the snapshot if one exists
 *   3. install the auto-save wrappers on the singleton
 *   4. seed demo data only when nothing was restored AND `SEED_DEMO_DATA=true`
 *
 * The exported `ready` promise resolves once steps 1–4 complete so callers (notably
 * `server.js`) can defer accepting requests until the chain is fully bootstrapped.
 */

const config = require('../config');
const logger = require('../utils/logger');
const persistence = require('../services/persistence.service');
const { generateWallet } = require('../services/wallet.service');
const { Blockchain, Block, Transaction } = require('./blockchain');

/** The single Blockchain instance shared across the API process. */
const blockchain = new Blockchain(
  config.blockchain.difficulty,
  config.blockchain.miningReward
);

/**
 * Wraps `addTransaction` and `minePendingTransactions` on the singleton so each successful
 * mutation triggers a non-blocking persist. The model itself stays oblivious to disk I/O.
 */
const installPersistenceHooks = () => {
  if (!config.persistence.enabled) return;

  const originalAdd = blockchain.addTransaction.bind(blockchain);
  blockchain.addTransaction = (tx) => {
    const result = originalAdd(tx);
    persistence.save(blockchain).catch((err) =>
      logger.error(`Persist after addTransaction failed: ${err.message}`)
    );
    return result;
  };

  const originalMine = blockchain.minePendingTransactions.bind(blockchain);
  blockchain.minePendingTransactions = (address) => {
    const block = originalMine(address);
    persistence.save(blockchain).catch((err) =>
      logger.error(`Persist after mine failed: ${err.message}`)
    );
    return block;
  };
};

/**
 * Seeds a minimal demo dataset (two wallets + signed transactions + one mined block).
 * Only runs when explicitly enabled and no persisted state was restored.
 */
const seedDemoData = () => {
  if (!config.demoData.enabled) return;

  const alice = generateWallet();
  const bob = generateWallet();

  const tx1 = new Transaction(alice.publicKey, bob.publicKey, 100);
  tx1.signTransaction(alice.privateKey);
  blockchain.addTransaction(tx1);

  const tx2 = new Transaction(bob.publicKey, alice.publicKey, 50);
  tx2.signTransaction(bob.privateKey);
  blockchain.addTransaction(tx2);

  blockchain.minePendingTransactions(config.blockchain.initialMinerAddress);
  logger.info('Seeded demo blockchain data with two fresh wallets');
};

/**
 * Boots the singleton: try to restore from disk first, otherwise optionally seed demo data.
 * Persistence hooks are installed AFTER the initial load so loading does not trigger a save.
 */
const bootstrap = async () => {
  if (config.persistence.enabled) {
    const restored = await persistence.load();
    if (restored) {
      blockchain.chain = restored.chain;
      blockchain.pendingTransactions = restored.pendingTransactions;
      blockchain.difficulty = restored.difficulty;
      blockchain.miningReward = restored.miningReward;
    }
    installPersistenceHooks();
    if (restored) return;
  }
  seedDemoData();
};

const ready = bootstrap().catch((err) => {
  logger.error(`Blockchain bootstrap failed: ${err.message}`);
});

module.exports = {
  blockchain,
  Blockchain,
  Block,
  Transaction,
  ready,
};
