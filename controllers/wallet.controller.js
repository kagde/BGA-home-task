const { generateWallet } = require('../services/wallet.service');
const { sendCreated, sendError } = require('../utils/response');
const logger = require('../utils/logger');

/**
 * POST /api/wallets
 * Generates a new secp256k1 key pair and returns it to the caller.
 *
 * The private key is included in the response exactly once and is never persisted on the
 * server. Callers are responsible for storing it securely on the client side.
 */
const createWallet = (req, res) => {
  try {
    const { publicKey, privateKey } = generateWallet();
    logger.info(`Wallet created for publicKey ${publicKey.slice(0, 16)}…`);
    return sendCreated(res, { publicKey, privateKey });
  } catch (err) {
    logger.error(`Wallet generation failed: ${err.message}`);
    return sendError(res, 'Failed to generate wallet', 500);
  }
};

module.exports = { createWallet };
