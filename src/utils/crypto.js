import { ec as EC } from 'elliptic';
import hash from 'hash.js';

const ec = new EC('secp256k1');

/**
 * Computes the SHA-256 hex digest of the canonical signable payload for a transaction.
 * Must produce the byte-identical hash as the backend's Transaction.calculateHash().
 *
 * @param {{ fromAddress: string, toAddress: string, amount: number|string, timestamp: number }} tx
 * @returns {string} hex digest
 */
export const computeTransactionHash = ({ fromAddress, toAddress, amount, timestamp }) => {
  const payload = String(fromAddress) + String(toAddress) + String(amount) + String(timestamp);
  return hash.sha256().update(payload).digest('hex');
};

/**
 * Signs a transaction hash with the caller's private key.
 *
 * @param {{ fromAddress, toAddress, amount, timestamp }} tx
 * @param {string} privateKeyHex - 32-byte secp256k1 private key in hex
 * @returns {string} DER-encoded ECDSA signature in hex
 * @throws {Error} when the private key does not derive the same public key as `fromAddress`
 */
export const signTransaction = (tx, privateKeyHex) => {
  const keyPair = ec.keyFromPrivate(privateKeyHex, 'hex');
  if (keyPair.getPublic('hex') !== tx.fromAddress) {
    throw new Error('Private key does not match fromAddress');
  }
  const digest = computeTransactionHash(tx);
  return keyPair.sign(digest, 'hex').toDER('hex');
};
