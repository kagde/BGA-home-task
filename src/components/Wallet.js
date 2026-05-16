import React, { useCallback, useEffect, useState } from 'react';
import './Wallet.css';
import { createWallet } from '../api/wallet.api';
import { fetchBalance } from '../api/blockchain.api';
import { truncateHash } from '../utils/formatters';

const COPY_FEEDBACK_MS = 1500;

const Wallet = ({ onWalletChange }) => {
  const [wallet, setWallet] = useState(null);
  const [balance, setBalance] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revealKey, setRevealKey] = useState(false);
  const [copiedField, setCopiedField] = useState('');

  const refreshBalance = useCallback(async (address) => {
    try {
      const data = await fetchBalance(address);
      setBalance(data.balance);
    } catch (err) {
      // balance failures are non-fatal — keep the prior value
      console.error('Balance fetch failed:', err.message);
    }
  }, []);

  // Surface the current wallet (or its absence) to the parent.
  useEffect(() => {
    if (onWalletChange) onWalletChange(wallet);
  }, [wallet, onWalletChange]);

  // Poll the balance while a wallet is active.
  useEffect(() => {
    if (!wallet) return undefined;
    refreshBalance(wallet.publicKey);
    const id = setInterval(() => refreshBalance(wallet.publicKey), 5000);
    return () => clearInterval(id);
  }, [wallet, refreshBalance]);

  const handleCreate = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await createWallet();
      setWallet({ publicKey: data.publicKey, privateKey: data.privateKey });
      setBalance(0);
      setRevealKey(false);
    } catch (err) {
      setError(err.message || 'Failed to create wallet');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setWallet(null);
    setBalance(null);
    setRevealKey(false);
  };

  const handleCopy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(''), COPY_FEEDBACK_MS);
    } catch {
      // clipboard may be blocked in non-secure contexts; ignore
    }
  };

  if (!wallet) {
    return (
      <div className="wallet">
        <h2 className="panel-title">Wallet</h2>
        <p className="wallet-empty">
          No wallet loaded. Create one to sign and submit transactions.
        </p>
        <button
          type="button"
          className="wallet-primary-button"
          onClick={handleCreate}
          disabled={loading}
        >
          {loading ? 'Generating…' : 'Create Wallet'}
        </button>
        {error && <div className="wallet-error">{error}</div>}
      </div>
    );
  }

  return (
    <div className="wallet">
      <h2 className="panel-title">Wallet</h2>

      <div className="wallet-row">
        <div className="wallet-label">Address</div>
        <div className="wallet-value mono">{truncateHash(wallet.publicKey, 12)}</div>
        <button
          type="button"
          className="wallet-link"
          onClick={() => handleCopy('address', wallet.publicKey)}
        >
          {copiedField === 'address' ? 'Copied!' : 'Copy'}
        </button>
      </div>

      <div className="wallet-row">
        <div className="wallet-label">Balance</div>
        <div className="wallet-value">{balance === null ? '…' : balance}</div>
      </div>

      <div className="wallet-row wallet-key-row">
        <div className="wallet-label">Private key</div>
        <div className="wallet-value mono wallet-private-key">
          {revealKey ? wallet.privateKey : '•'.repeat(24)}
        </div>
        <button
          type="button"
          className="wallet-link"
          onClick={() => setRevealKey((v) => !v)}
        >
          {revealKey ? 'Hide' : 'Reveal'}
        </button>
        <button
          type="button"
          className="wallet-link"
          onClick={() => handleCopy('private', wallet.privateKey)}
        >
          {copiedField === 'private' ? 'Copied!' : 'Copy'}
        </button>
      </div>

      <div className="wallet-warning">
        Never share your private key. It lives only in this browser tab and is lost on refresh.
      </div>

      <div className="wallet-actions">
        <button type="button" className="wallet-secondary-button" onClick={handleClear}>
          Clear
        </button>
        <button
          type="button"
          className="wallet-secondary-button"
          onClick={handleCreate}
          disabled={loading}
        >
          {loading ? 'Generating…' : 'New Wallet'}
        </button>
      </div>
    </div>
  );
};

export default Wallet;
