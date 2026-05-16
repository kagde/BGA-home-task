const crypto = require('crypto');
const EC = require('elliptic').ec;

const ec = new EC('secp256k1');

/**
 * Generates a fresh secp256k1 key pair using Node's built-in crypto.generateKeyPairSync.
 *
 * The raw 32-byte private key is extracted via JWK export and the matching public key is
 * derived through `elliptic` so it serialises into the uncompressed `04`-prefixed hex form
 * expected by Transaction.isValid (which uses ec.keyFromPublic for verification).
 *
 * @returns {{ publicKey: string, privateKey: string }} hex-encoded key pair. The public key
 *   doubles as the wallet address. The private key MUST be kept on the client; the server
 *   does not retain it after returning.
 */
const generateWallet = () => {
  const { privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'secp256k1',
  });

  const jwk = privateKey.export({ format: 'jwk' });
  const privateKeyHex = Buffer.from(jwk.d, 'base64url').toString('hex');

  const keyPair = ec.keyFromPrivate(privateKeyHex, 'hex');
  const publicKeyHex = keyPair.getPublic('hex');

  return { publicKey: publicKeyHex, privateKey: privateKeyHex };
};

module.exports = { generateWallet };
