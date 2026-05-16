import React, { useState } from 'react';
import './TransactionForm.css';
import client from '../api/client';
import ENDPOINTS from '../api/endpoints';
import { signTransaction } from '../utils/crypto';

/**
 * Captures recipient + amount input, signs the transaction client-side with the active
 * wallet's private key, and submits it to `POST /api/transactions`. The private key is
 * read from props but never propagated upward or sent over the network.
 *
 * @param {object} props
 * @param {{ publicKey: string, privateKey: string } | null} props.wallet
 *   - the active wallet; when null the form is disabled with a guidance message
 * @param {() => void} [props.onTransactionAdded]
 *   - parent callback fired after a successful submission so it can refresh its view
 */
const TransactionForm = ({ wallet, onTransactionAdded }) => {
  const [formData, setFormData] = useState({ toAddress: '', amount: '' });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const walletReady = Boolean(wallet?.privateKey && wallet?.publicKey);

  /** Controlled-input change handler that also clears any lingering status message. */
  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setMessage('');
  };

  /**
   * Validates the form, builds a canonical transaction object, signs it locally with the
   * wallet's private key, and POSTs the result. The signing call is synchronous (no
   * network round-trip) so the private key never leaves the page.
   * @param {React.FormEvent<HTMLFormElement>} e
   */
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!walletReady) {
      setMessage('Create a wallet before submitting transactions.');
      return;
    }

    const amount = parseFloat(formData.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage('Amount must be a positive number.');
      return;
    }
    if (!formData.toAddress.trim()) {
      setMessage('Recipient address is required.');
      return;
    }
    if (formData.toAddress.trim() === wallet.publicKey) {
      setMessage('Cannot send to your own address.');
      return;
    }

    setLoading(true);
    setMessage('');

    const tx = {
      fromAddress: wallet.publicKey,
      toAddress: formData.toAddress.trim(),
      amount,
      timestamp: Date.now(),
    };

    try {
      const signature = signTransaction(tx, wallet.privateKey);
      await client.post(ENDPOINTS.TRANSACTIONS, { ...tx, signature });
      setMessage('Transaction signed and submitted!');
      setFormData({ toAddress: '', amount: '' });
      if (onTransactionAdded) onTransactionAdded();
    } catch (err) {
      setMessage(err.message || 'Failed to submit transaction');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="transaction-form">
      <h2 className="panel-title">Send Transaction</h2>

      {!walletReady && (
        <div className="form-message error">
          Create a wallet first — every transaction must be signed by its sender.
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="fromAddress">From (your address)</label>
          <input
            type="text"
            id="fromAddress"
            name="fromAddress"
            value={wallet?.publicKey || ''}
            readOnly
            placeholder="No wallet loaded"
          />
        </div>

        <div className="form-group">
          <label htmlFor="toAddress">To Address</label>
          <input
            type="text"
            id="toAddress"
            name="toAddress"
            value={formData.toAddress}
            onChange={handleChange}
            placeholder="recipient public key"
            disabled={!walletReady}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="amount">Amount</label>
          <input
            type="number"
            id="amount"
            name="amount"
            value={formData.amount}
            onChange={handleChange}
            placeholder="e.g., 10"
            step="0.01"
            min="0"
            disabled={!walletReady}
            required
          />
        </div>

        {message && (
          <div
            className={`form-message ${
              /signed and submitted/i.test(message) ? 'success' : 'error'
            }`}
          >
            {message}
          </div>
        )}

        <button
          type="submit"
          className="submit-button"
          disabled={loading || !walletReady}
        >
          {loading ? 'Signing…' : 'Sign & Send'}
        </button>
      </form>
    </div>
  );
};

export default TransactionForm;
