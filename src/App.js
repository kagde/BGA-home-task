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

  const handleMine = async () => {
    try {
      // Reward miners that have a loaded wallet; otherwise fall back to a labelled address.
      await mineBlock(wallet?.publicKey || 'miner1');
      await refresh();
    } catch (err) {
      console.error('Mining failed:', err.message);
    }
  };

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
