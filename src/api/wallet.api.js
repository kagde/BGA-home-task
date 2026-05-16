import client from './client';
import ENDPOINTS from './endpoints';

/**
 * Requests a fresh secp256k1 wallet from the backend.
 * @returns {Promise<{ publicKey: string, privateKey: string }>}
 */
export const createWallet = () => client.post(ENDPOINTS.WALLETS);
