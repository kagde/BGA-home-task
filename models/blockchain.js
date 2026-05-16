const crypto = require('crypto');
const EC = require('elliptic').ec;

const ec = new EC('secp256k1');

class Block {
  /**
   * @param {number} timestamp
   * @param {Transaction[]} transactions
   * @param {string} previousHash
   */
  constructor(timestamp, transactions, previousHash = '') {
    this.timestamp = timestamp;
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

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

  mineBlock(difficulty) {
    const target = '0'.repeat(difficulty);

    while (this.hash.substring(0, difficulty) !== target) {
      this.nonce++;
      this.hash = this.calculateHash();
    }
  }

  hasValidTransactions() {
    return this.transactions.every((tx) => tx.isValid());
  }
}

class Transaction {
  /**
   * @param {string|null} fromAddress - sender public key (hex). `null` for coinbase / mining-reward tx.
   * @param {string} toAddress - recipient public key (hex)
   * @param {number} amount
   * @param {number} [timestamp] - optional explicit timestamp (used when reconstructing a client-signed tx)
   */
  constructor(fromAddress, toAddress, amount, timestamp) {
    this.fromAddress = fromAddress;
    this.toAddress = toAddress;
    this.amount = amount;
    this.timestamp = typeof timestamp === 'number' ? timestamp : Date.now();
    this.signature = '';
  }

  /**
   * SHA-256 over the canonical signable payload. The signature is computed over this hash.
   * @returns {string} hex-encoded SHA-256 digest
   */
  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(String(this.fromAddress) + String(this.toAddress) + String(this.amount) + String(this.timestamp))
      .digest('hex');
  }

  /**
   * Signs the transaction hash with the given private key.
   * @param {string} privateKeyHex - 32-byte secp256k1 private key in hex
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
   * Verifies the transaction signature against `fromAddress`.
   * @returns {boolean} true when valid (or when this is a coinbase / mining-reward tx)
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

class Blockchain {
  constructor(difficulty, miningReward) {
    this.chain = [this.createGenesisBlock()];
    this.difficulty = difficulty || 2;
    this.pendingTransactions = [];
    this.miningReward = miningReward || 100;
  }

  createGenesisBlock() {
    return new Block(0, [], '0');
  }

  getLatestBlock() {
    return this.chain[this.chain.length - 1];
  }

  /**
   * Bundles the current pending transactions plus a coinbase reward into a new mined block.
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
   * Adds a signed transaction to the pending pool. Throws if the transaction is malformed,
   * unsigned, or its signature fails verification.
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
   * Sums all confirmed credits/debits for an address across the chain.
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

  getAllTransactions() {
    return this.chain.flatMap((block) => block.transactions);
  }
}

module.exports = { Blockchain, Block, Transaction };
