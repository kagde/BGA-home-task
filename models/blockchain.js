/**
 * Domain model for the in-memory blockchain.
 *
 * Three classes:
 *   - Block        — header (timestamp, previousHash, nonce, hash) + an ordered list of
 *                    Transaction instances.
 *   - Transaction  — value transfer between two secp256k1 public keys, signed by the sender.
 *   - Blockchain   — append-only ledger of Blocks with proof-of-work mining and signature
 *                    enforcement on every non-coinbase transaction.
 *
 * Cryptography: secp256k1 ECDSA via the `elliptic` package. Public keys are stored in their
 * uncompressed `04`-prefixed hex form (130 chars) and serve as wallet addresses.
 */

const crypto = require('crypto');
const EC = require('elliptic').ec;

const ec = new EC('secp256k1');

/**
 * A single block in the chain. Once `mineBlock` has set the hash, the block is immutable in
 * spirit — any field mutation will be caught by `Blockchain.isChainValid`.
 */
class Block {
  /**
   * @param {number} timestamp - block creation time in ms since epoch (0 for the genesis block)
   * @param {Transaction[]} transactions - ordered list of transactions to include
   * @param {string} [previousHash=''] - hex hash of the prior block (`'0'` for genesis)
   */
  constructor(timestamp, transactions, previousHash = '') {
    this.timestamp = timestamp;
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

  /**
   * Computes the SHA-256 over the canonical block payload (previousHash + timestamp +
   * JSON-serialised transactions + nonce). Any mutation invalidates the chain.
   * @returns {string} hex digest
   */
  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(
        this.previousHash +
          this.timestamp +
          JSON.stringify(this.transactions) +
          this.nonce
      )
      .digest('hex');
  }

  /**
   * Proof-of-work loop. Increments `nonce` until `hash` starts with `difficulty` zero
   * nibbles.
   * @param {number} difficulty - number of leading hex `0` characters required
   */
  mineBlock(difficulty) {
    const target = '0'.repeat(difficulty);

    while (this.hash.substring(0, difficulty) !== target) {
      this.nonce++;
      this.hash = this.calculateHash();
    }
  }

  /**
   * @returns {boolean} true when every transaction in the block individually passes
   *   `Transaction.isValid`
   */
  hasValidTransactions() {
    return this.transactions.every((tx) => tx.isValid());
  }
}

/**
 * A value transfer signed by the sender's private key. Coinbase transactions (mining
 * rewards) use `fromAddress === null` and skip signature checks — they are minted by the
 * protocol rather than authorised by a user.
 */
class Transaction {
  /**
   * @param {string|null} fromAddress - sender public key (hex). `null` for coinbase / mining-reward tx.
   * @param {string} toAddress - recipient public key (hex)
   * @param {number} amount - positive number; rejected by `Blockchain.addTransaction` if not > 0
   * @param {number} [timestamp] - optional explicit timestamp (used when reconstructing a
   *   client-signed tx so the server hashes the exact same bytes the client signed)
   */
  constructor(fromAddress, toAddress, amount, timestamp) {
    this.fromAddress = fromAddress;
    this.toAddress = toAddress;
    this.amount = amount;
    this.timestamp = typeof timestamp === 'number' ? timestamp : Date.now();
    this.signature = '';
  }

  /**
   * SHA-256 over the canonical signable payload (`fromAddress + toAddress + amount +
   * timestamp`). The signature is computed over this hash. Both the backend and the
   * browser-side signer must produce byte-identical input here, which is why every field is
   * `String(...)`-coerced.
   * @returns {string} hex-encoded SHA-256 digest
   */
  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(String(this.fromAddress) + String(this.toAddress) + String(this.amount) + String(this.timestamp))
      .digest('hex');
  }

  /**
   * Signs the transaction hash with the supplied private key. Refuses to sign for a
   * different sender than `this.fromAddress` to prevent accidental impersonation.
   * @param {string} privateKeyHex - 32-byte secp256k1 private key in hex
   * @throws {Error} when the derived public key doesn't match `fromAddress`
   */
  signTransaction(privateKeyHex) {
    const keyPair = ec.keyFromPrivate(privateKeyHex, 'hex');

    if (keyPair.getPublic('hex') !== this.fromAddress) {
      throw new Error('Cannot sign transactions for another wallet');
    }

    const sig = keyPair.sign(this.calculateHash(), 'hex');
    this.signature = sig.toDER('hex');
  }

  /**
   * Verifies the ECDSA signature against `fromAddress`. Returns `true` unconditionally for
   * coinbase transactions (`fromAddress === null`) since they have no sender to sign them.
   * @returns {boolean} true when the signature is valid (or when this is a coinbase tx)
   */
  isValid() {
    if (this.fromAddress === null) return true;

    if (!this.signature || this.signature.length === 0) return false;

    try {
      const keyPair = ec.keyFromPublic(this.fromAddress, 'hex');
      return keyPair.verify(this.calculateHash(), this.signature);
    } catch {
      return false;
    }
  }
}

/**
 * Append-only ledger. Maintains a chain of mined Blocks plus a pool of pending
 * transactions that are bundled into the next mined block.
 */
class Blockchain {
  /**
   * @param {number} [difficulty=2] - proof-of-work difficulty in leading hex zeros
   * @param {number} [miningReward=100] - coinbase amount granted to each successful miner
   */
  constructor(difficulty, miningReward) {
    this.chain = [this.createGenesisBlock()];
    this.difficulty = difficulty || 2;
    this.pendingTransactions = [];
    this.miningReward = miningReward || 100;
  }

  /**
   * Builds the deterministic genesis block. Using a fixed timestamp (0) keeps the genesis
   * hash deterministic across runs so different processes can compare chains directly.
   * @returns {Block}
   */
  createGenesisBlock() {
    return new Block(0, [], '0');
  }

  /** @returns {Block} the most recently mined block */
  getLatestBlock() {
    return this.chain[this.chain.length - 1];
  }

  /**
   * Bundles the current pending transactions plus a coinbase reward into a new mined block,
   * appends it to the chain, and clears the pending pool.
   * @param {string} miningRewardAddress - public key that should receive the coinbase reward
   * @returns {Block} the freshly mined block
   * @throws {Error} when `miningRewardAddress` is missing
   */
  minePendingTransactions(miningRewardAddress) {
    if (!miningRewardAddress) {
      throw new Error('Mining reward address is required');
    }

    const rewardTx = new Transaction(null, miningRewardAddress, this.miningReward);
    this.pendingTransactions.push(rewardTx);

    const block = new Block(
      Date.now(),
      this.pendingTransactions,
      this.getLatestBlock().hash
    );
    block.mineBlock(this.difficulty);

    this.chain.push(block);
    this.pendingTransactions = [];

    return block;
  }

  /**
   * Adds a signed transaction to the pending pool. Rejects any tx that is malformed,
   * unsigned, fails signature verification, or carries a non-positive amount.
   * @param {Transaction} transaction
   * @returns {Transaction} the accepted transaction
   * @throws {Error} with a human-readable message for each rejection reason
   */
  addTransaction(transaction) {
    if (!transaction.fromAddress || !transaction.toAddress) {
      throw new Error('Transaction must include from and to address');
    }

    if (!transaction.signature || transaction.signature.length === 0) {
      throw new Error('Transaction must be signed before it can be added to the chain');
    }

    if (!transaction.isValid()) {
      throw new Error('Cannot add invalid transaction to chain');
    }

    if (!(transaction.amount > 0)) {
      throw new Error('Transaction amount must be greater than zero');
    }

    this.pendingTransactions.push(transaction);
    return transaction;
  }

  /**
   * Sums all confirmed credits and debits for the given address across the whole chain.
   * Pending (un-mined) transactions are intentionally NOT included — they are only
   * effective once mined into a block.
   * @param {string} address - public key (hex) to look up
   * @returns {number}
   */
  getBalanceOfAddress(address) {
    let balance = 0;

    for (const block of this.chain) {
      for (const tx of block.transactions) {
        if (tx.fromAddress === address) balance -= tx.amount;
        if (tx.toAddress === address) balance += tx.amount;
      }
    }

    return balance;
  }

  /**
   * Walks the chain confirming three invariants per block:
   *   1. Every transaction in the block individually verifies (`hasValidTransactions`).
   *   2. The block's stored hash equals a fresh recomputation of its hash.
   *   3. The block's `previousHash` equals the prior block's hash.
   * @returns {boolean}
   */
  isChainValid() {
    for (let i = 1; i < this.chain.length; i++) {
      const current = this.chain[i];
      const previous = this.chain[i - 1];

      if (!current.hasValidTransactions()) return false;
      if (current.hash !== current.calculateHash()) return false;
      if (current.previousHash !== previous.hash) return false;
    }

    return true;
  }

  /**
   * @returns {Transaction[]} a flat list of every confirmed transaction across all blocks,
   *   in chain order. Pending transactions are not included.
   */
  getAllTransactions() {
    return this.chain.flatMap((block) => block.transactions);
  }
}

module.exports = { Blockchain, Block, Transaction };
