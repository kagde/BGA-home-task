import React, { useCallback, useState } from 'react';
import './App.css';

import BlockchainViewer from './components/BlockchainViewer';
import TransactionForm from './components/TransactionForm';
import StatsPanel from './components/StatsPanel';
import Header from './components/Header';
import Wallet from './components/Wallet';

import useBlockchain from './hooks/useBlockchain';
import { mineBlock } from './api/blockchain.api';

function App() {
  const { chain, stats, loading, error, refresh } = useBlockchain();
  const [wallet, setWallet] = useState(null);

  /**
   * Mines the pending pool into a new block. The coinbase reward is routed to the loaded
   * wallet when one is available so mining feels rewarding in the UI; otherwise we fall
   * back to a labelled placeholder address.
   */
  const handleMine = async () => {
    try {
      await mineBlock(wallet?.publicKey || 'miner1');
      await refresh();
    } catch (err) {
      console.error('Mining failed:', err.message);
    }
  };

  /**
   * Callback handed to <Wallet>. Receives the newly-created wallet (or `null` on clear)
   * and stores it in App state so <TransactionForm> can sign with it.
   * @param {{ publicKey: string, privateKey: string } | null} next
   */
  const handleWalletChange = useCallback((next) => {
    setWallet(next);
  }, []);

  if (loading) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading Blockchain...</p>
      </div>
    );
  }

  return (
    <div className="App">
      <Header />
      <div className="app-container">
        {error && (
          <div className="error-banner">
            <p>{error}</p>
          </div>
        )}

        <div className="main-content">
          <div className="left-panel">
            <StatsPanel stats={stats} onMine={handleMine} />
            <Wallet onWalletChange={handleWalletChange} />
            <TransactionForm wallet={wallet} onTransactionAdded={refresh} />
          </div>

          <div className="right-panel">
            <BlockchainViewer blockchain={chain} />
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
