const { blockchain, Transaction } = require('../models');
const { sendSuccess, sendCreated, sendError } = require('../utils/response');
const {
  isValidAddress,
  isValidAmount,
  sanitizeAddress,
  sanitizeAmount,
} = require('../utils/validator');
const logger = require('../utils/logger');

/**
 * POST /api/transactions
 * Body: { fromAddress, toAddress, amount, timestamp, signature }
 *
 * The client is expected to have already signed the transaction with the matching private
 * key. The server reconstructs the Transaction, verifies the signature, and only then
 * adds it to the pending pool.
 */
const addTransaction = (req, res, next) => {
  try {
    const { fromAddress, toAddress, amount, timestamp, signature } = req.body;

    if (!isValidAddress(fromAddress) || !isValidAddress(toAddress)) {
      return sendError(res, 'Invalid wallet address format', 400);
    }
    if (!isValidAmount(amount)) {
      return sendError(res, 'Amount must be a positive number', 400);
    }
    if (typeof signature !== 'string' || signature.length === 0) {
      return sendError(res, 'Transaction signature is required', 400);
    }
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) {
      return sendError(res, 'Transaction timestamp must be a number', 400);
    }

    const transaction = new Transaction(
      sanitizeAddress(fromAddress),
      sanitizeAddress(toAddress),
      sanitizeAmount(amount),
      timestamp
    );
    transaction.signature = signature;

    blockchain.addTransaction(transaction);

    return sendCreated(res, {
      message: 'Transaction added to pending pool',
      transaction,
    });
  } catch (err) {
    if (err && /signed|invalid|address|amount/i.test(err.message || '')) {
      logger.warn(`Transaction rejected: ${err.message}`);
      return sendError(res, err.message, 400);
    }
    return next(err);
  }
};

/**
 * GET /api/transactions/pending
 * Lists every transaction currently waiting to be mined into the next block.
 */
const getPendingTransactions = (req, res) => {
  sendSuccess(res, {
    pendingTransactions: blockchain.pendingTransactions,
    count: blockchain.pendingTransactions.length,
  });
};

/**
 * GET /api/transactions/all
 * Lists every confirmed transaction across the chain, in chain order.
 */
const getAllTransactions = (req, res) => {
  const transactions = blockchain.getAllTransactions();
  sendSuccess(res, { transactions, count: transactions.length });
};

module.exports = { addTransaction, getPendingTransactions, getAllTransactions };
