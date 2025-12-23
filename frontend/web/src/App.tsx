import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface MysteryBox {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue?: number;
  rarity?: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [boxes, setBoxes] = useState<MysteryBox[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingBox, setCreatingBox] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newBoxData, setNewBoxData] = useState({ name: "", value: "" });
  const [selectedBox, setSelectedBox] = useState<MysteryBox | null>(null);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [notifications, setNotifications] = useState<string[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageRarity: 0 });
  const [flowStep, setFlowStep] = useState(0);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
        addNotification("FHEVM initialized successfully");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
        updateStats();
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const addNotification = (message: string) => {
    setNotifications(prev => [`[${new Date().toLocaleTimeString()}] ${message}`, ...prev.slice(0, 4)]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setBoxes([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const boxesList: MysteryBox[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const rarity = businessData.isVerified ? calculateRarity(Number(businessData.decryptedValue)) : "???";
          boxesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            rarity
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setBoxes(boxesList);
      addNotification(`Loaded ${boxesList.length} mystery boxes`);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setBoxes([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = () => {
    const total = boxes.length;
    const verified = boxes.filter(b => b.isVerified).length;
    const avg = boxes.length > 0 ? boxes.reduce((sum, b) => sum + (b.decryptedValue || 0), 0) / boxes.length : 0;
    setStats({ total, verified, averageRarity: avg });
  };

  useEffect(() => {
    updateStats();
  }, [boxes]);

  const calculateRarity = (value: number): string => {
    if (value >= 90) return "Legendary";
    if (value >= 70) return "Epic";
    if (value >= 50) return "Rare";
    if (value >= 30) return "Uncommon";
    return "Common";
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing..." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createBox = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingBox(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating mystery box with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const rarityValue = Math.floor(Math.random() * 100) + 1;
      const businessId = `box-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, rarityValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newBoxData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        rarityValue,
        0,
        "Blind NFT Mystery Box"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Mystery box created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewBoxData({ name: "", value: "" });
      addNotification(`Created mystery box: ${newBoxData.name}`);
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingBox(false); 
    }
  };

  const handleOpenBox = async (boxId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to open" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(boxId);
  };

  const decryptData = async (boxId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setFlowStep(1);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(boxId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        setFlowStep(0);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(boxId);
      setFlowStep(2);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(boxId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying on-chain..." });
      setFlowStep(3);
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      setFlowStep(4);
      
      setTransactionStatus({ visible: true, status: "success", message: "Box opened successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      addNotification(`Opened mystery box: ${clearValue} rarity`);
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        setFlowStep(0);
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setFlowStep(0);
      return null; 
    }
  };

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        addNotification("Contract availability checked");
      }
    } catch (e) {
      console.error('Error checking availability:', e);
    }
  };

  const renderStats = () => {
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">📦</div>
          <div className="stat-content">
            <div className="stat-value">{stats.total}</div>
            <div className="stat-label">Total Boxes</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🔓</div>
          <div className="stat-content">
            <div className="stat-value">{stats.verified}</div>
            <div className="stat-label">Opened</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">⭐</div>
          <div className="stat-content">
            <div className="stat-value">{stats.averageRarity.toFixed(1)}</div>
            <div className="stat-label">Avg Rarity</div>
          </div>
        </div>
      </div>
    );
  };

  const renderFlowChart = () => {
    const steps = [
      { icon: "🔐", title: "Encrypt", desc: "Rarity encrypted with FHE" },
      { icon: "📦", title: "Store", desc: "Encrypted data stored on-chain" },
      { icon: "🔍", title: "Decrypt", desc: "Client-side decryption" },
      { icon: "✓", title: "Verify", desc: "On-chain verification" },
      { icon: "🎁", title: "Reveal", desc: "Rarity revealed" }
    ];

    return (
      <div className="flow-chart">
        {steps.map((step, index) => (
          <div key={index} className={`flow-step ${flowStep === index ? 'active' : ''} ${index <= flowStep ? 'completed' : ''}`}>
            <div className="step-icon">{step.icon}</div>
            <div className="step-title">{step.title}</div>
            <div className="step-desc">{step.desc}</div>
            {index < steps.length - 1 && <div className="step-connector"></div>}
          </div>
        ))}
      </div>
    );
  };

  const renderRarityChart = () => {
    const rarities = boxes.filter(b => b.isVerified).map(b => calculateRarity(b.decryptedValue || 0));
    const counts: { [key: string]: number } = { Common: 0, Uncommon: 0, Rare: 0, Epic: 0, Legendary: 0 };
    rarities.forEach(r => counts[r]++);
    const total = rarities.length || 1;

    return (
      <div className="rarity-chart">
        <h3>Rarity Distribution</h3>
        {Object.entries(counts).map(([rarity, count]) => (
          <div key={rarity} className="chart-row">
            <div className="rarity-label">{rarity}</div>
            <div className="chart-bar">
              <div 
                className="bar-fill" 
                style={{ width: `${(count / total) * 100}%` }}
              ></div>
              <div className="bar-count">{count}</div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="rainbow-spinner"></div>
      <p>Loading FHE Mystery Box...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="animated-bg"></div>
      
      <header className="app-header">
        <div className="logo">
          <h1>FHE Mystery Box</h1>
          <p>Fully Encrypted • On-chain Randomness</p>
        </div>
        
        <div className="header-actions">
          <button onClick={handleCheckAvailability} className="check-btn">
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + Create Box
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE and interact
            </div>
            <button className="banner-close" onClick={() => setShowConnectPrompt(false)}>
              ×
            </button>
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="center-radial">
          <div className="central-panel">
            <h2>Blind NFT Mystery Box</h2>
            <p className="subtitle">FHE-driven on-chain randomness with encrypted metadata</p>
            
            {renderFlowChart()}
            
            <div className="action-buttons">
              <button onClick={handleCheckAvailability} className="action-btn">
                Check Availability
              </button>
              <button 
                onClick={handleCreateClick} 
                className={`action-btn primary ${!isConnected || !isInitialized ? 'disabled' : ''}`}
              >
                Create New Box
              </button>
              <button onClick={loadData} className="action-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh Boxes"}
              </button>
            </div>
          </div>
          
          <div className="radial-sections">
            <div className="radial-section top-left">
              <div className="section-title">📊 Statistics</div>
              {renderStats()}
            </div>
            
            <div className="radial-section top-right">
              <div className="section-title">📈 Distribution</div>
              {renderRarityChart()}
            </div>
            
            <div className="radial-section bottom-left">
              <div className="section-title">🔔 Notifications</div>
              <div className="notifications-list">
                {notifications.map((note, idx) => (
                  <div key={idx} className="notification-item">
                    {note}
                  </div>
                ))}
                {notifications.length === 0 && (
                  <div className="empty-notice">No notifications yet</div>
                )}
              </div>
            </div>
            
            <div className="radial-section bottom-right">
              <div className="section-title">🎮 Quick Actions</div>
              <div className="quick-actions">
                <button onClick={() => loadData()} className="quick-btn">
                  Refresh All
                </button>
                <button onClick={handleCheckAvailability} className="quick-btn">
                  Check Contract
                </button>
                {isConnected && (
                  <button onClick={() => setShowCreateModal(true)} className="quick-btn primary">
                    Create Box
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        
        <div className="boxes-section">
          <div className="section-header">
            <h2>Mystery Box Collection</h2>
            <div className="header-info">
              <span className="info-badge">{boxes.length} boxes</span>
              <span className="info-badge">{stats.verified} opened</span>
            </div>
          </div>
          
          <div className="boxes-grid">
            {boxes.length === 0 ? (
              <div className="empty-boxes">
                <div className="empty-icon">🎁</div>
                <p>No mystery boxes found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  Create First Box
                </button>
              </div>
            ) : boxes.map((box, index) => (
              <div 
                className={`box-card ${box.isVerified ? 'opened' : 'sealed'}`} 
                key={index}
                onClick={() => setSelectedBox(box)}
              >
                <div className="box-glow"></div>
                <div className="box-header">
                  <div className="box-name">{box.name}</div>
                  <div className={`box-status ${box.isVerified ? 'opened' : 'sealed'}`}>
                    {box.isVerified ? '🔓 Opened' : '🔒 Sealed'}
                  </div>
                </div>
                <div className="box-content">
                  <div className="box-rarity">
                    Rarity: <span className="rarity-value">{box.rarity}</span>
                  </div>
                  <div className="box-creator">
                    Creator: {box.creator.substring(0, 6)}...{box.creator.substring(38)}
                  </div>
                  <div className="box-date">
                    {new Date(box.timestamp * 1000).toLocaleDateString()}
                  </div>
                </div>
                <div className="box-actions">
                  {!box.isVerified && isConnected && (
                    <button 
                      className="open-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenBox(box.id);
                      }}
                      disabled={fheIsDecrypting}
                    >
                      {fheIsDecrypting ? "Opening..." : "Open Box"}
                    </button>
                  )}
                  {box.isVerified && (
                    <div className="revealed-value">
                      Value: {box.decryptedValue}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Create Mystery Box</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Rarity value will be encrypted with FHE and stored on-chain</p>
              </div>
              
              <div className="form-group">
                <label>Box Name *</label>
                <input 
                  type="text" 
                  value={newBoxData.name} 
                  onChange={(e) => setNewBoxData({...newBoxData, name: e.target.value})} 
                  placeholder="Enter box name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Rarity Seed (1-100) *</label>
                <input 
                  type="number" 
                  min="1" 
                  max="100" 
                  value={newBoxData.value} 
                  onChange={(e) => setNewBoxData({...newBoxData, value: e.target.value})} 
                  placeholder="Enter seed..." 
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="rarity-preview">
                <div className="preview-title">Rarity Preview</div>
                <div className="rarity-levels">
                  <div className="rarity-level common">Common (1-30)</div>
                  <div className="rarity-level uncommon">Uncommon (31-50)</div>
                  <div className="rarity-level rare">Rare (51-70)</div>
                  <div className="rarity-level epic">Epic (71-90)</div>
                  <div className="rarity-level legendary">Legendary (91-100)</div>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createBox} 
                disabled={creatingBox || isEncrypting || !newBoxData.name || !newBoxData.value} 
                className="submit-btn"
              >
                {creatingBox || isEncrypting ? "Encrypting..." : "Create Box"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedBox && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Mystery Box Details</h2>
              <button onClick={() => setSelectedBox(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="box-detail">
                <div className="detail-row">
                  <span>Name:</span>
                  <strong>{selectedBox.name}</strong>
                </div>
                <div className="detail-row">
                  <span>Creator:</span>
                  <strong>{selectedBox.creator.substring(0, 6)}...{selectedBox.creator.substring(38)}</strong>
                </div>
                <div className="detail-row">
                  <span>Created:</span>
                  <strong>{new Date(selectedBox.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="detail-row">
                  <span>Status:</span>
                  <strong className={selectedBox.isVerified ? 'verified' : 'sealed'}>
                    {selectedBox.isVerified ? '✅ Verified' : '🔒 Sealed'}
                  </strong>
                </div>
                
                <div className="data-section">
                  <h3>Encrypted Rarity Data</h3>
                  
                  <div className="data-display">
                    <div className="data-label">Rarity Value:</div>
                    <div className="data-value">
                      {selectedBox.isVerified ? 
                        `${selectedBox.decryptedValue} (${selectedBox.rarity})` : 
                        "🔒 Encrypted with FHE"
                      }
                    </div>
                    {!selectedBox.isVerified && isConnected && (
                      <button 
                        className={`decrypt-btn ${fheIsDecrypting ? 'disabled' : ''}`}
                        onClick={() => handleOpenBox(selectedBox.id)}
                        disabled={fheIsDecrypting}
                      >
                        {fheIsDecrypting ? "Opening..." : "Open Box"}
                      </button>
                    )}
                    {selectedBox.isVerified && (
                      <div className="verified-badge">✅ Verified</div>
                    )}
                  </div>
                  
                  <div className="fhe-process">
                    <div className="process-step">
                      <div className="step-icon">🔐</div>
                      <div className="step-info">
                        <strong>FHE Encryption</strong>
                        <p>Rarity value encrypted on-chain</p>
                      </div>
                    </div>
                    <div className="process-step">
                      <div className="step-icon">🔍</div>
                      <div className="step-info">
                        <strong>Decryption</strong>
                        <p>Client-side FHE decryption</p>
                      </div>
                    </div>
                    <div className="process-step">
                      <div className="step-icon">✓</div>
                      <div className="step-info">
                        <strong>Verification</strong>
                        <p>On-chain proof verification</p>
                      </div>
                    </div>
                  </div>
                </div>
                
                {selectedBox.isVerified && (
                  <div className="rarity-section">
                    <h3>Rarity Revealed</h3>
                    <div className={`rarity-display ${selectedBox.rarity?.toLowerCase()}`}>
                      <div className="rarity-icon">⭐</div>
                      <div className="rarity-info">
                        <div className="rarity-name">{selectedBox.rarity}</div>
                        <div className="rarity-value">Value: {selectedBox.decryptedValue}/100</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedBox(null)} className="close-btn">Close</button>
              {!selectedBox.isVerified && isConnected && (
                <button 
                  onClick={() => handleOpenBox(selectedBox.id)}
                  disabled={fheIsDecrypting}
                  className="open-btn"
                >
                  {fheIsDecrypting ? "Processing..." : "Open Box Now"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="loading-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;