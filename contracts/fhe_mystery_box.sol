pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FHEMysteryBox is ZamaEthereumConfig {
    
    struct MysteryBox {
        string boxId;                    
        euint32 encryptedRarity;        
        uint256 boxType;          
        uint256 price;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedRarity; 
        bool isOpened; 
    }
    

    mapping(string => MysteryBox) public mysteryBoxes;
    
    string[] public boxIds;
    
    event MysteryBoxCreated(string indexed boxId, address indexed creator);
    event BoxOpened(string indexed boxId, uint32 rarity);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createMysteryBox(
        string calldata boxId,
        string calldata name,
        externalEuint32 encryptedRarity,
        bytes calldata inputProof,
        uint256 boxType,
        uint256 price,
        string calldata description
    ) external {
        require(bytes(mysteryBoxes[boxId].boxId).length == 0, "Box already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedRarity, inputProof)), "Invalid encrypted input");
        
        mysteryBoxes[boxId] = MysteryBox({
            boxId: name,
            encryptedRarity: FHE.fromExternal(encryptedRarity, inputProof),
            boxType: boxType,
            price: price,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedRarity: 0,
            isOpened: false
        });
        
        FHE.allowThis(mysteryBoxes[boxId].encryptedRarity);
        
        FHE.makePubliclyDecryptable(mysteryBoxes[boxId].encryptedRarity);
        
        boxIds.push(boxId);
        
        emit MysteryBoxCreated(boxId, msg.sender);
    }
    
    function openBox(
        string calldata boxId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(mysteryBoxes[boxId].boxId).length > 0, "Box does not exist");
        require(!mysteryBoxes[boxId].isOpened, "Box already opened");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(mysteryBoxes[boxId].encryptedRarity);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        mysteryBoxes[boxId].decryptedRarity = decodedValue;
        mysteryBoxes[boxId].isOpened = true;
        
        emit BoxOpened(boxId, decodedValue);
    }
    
    function getEncryptedRarity(string calldata boxId) external view returns (euint32) {
        require(bytes(mysteryBoxes[boxId].boxId).length > 0, "Box does not exist");
        return mysteryBoxes[boxId].encryptedRarity;
    }
    
    function getBoxDetails(string calldata boxId) external view returns (
        string memory name,
        uint256 boxType,
        uint256 price,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isOpened,
        uint32 decryptedRarity
    ) {
        require(bytes(mysteryBoxes[boxId].boxId).length > 0, "Box does not exist");
        MysteryBox storage box = mysteryBoxes[boxId];
        
        return (
            box.boxId,
            box.boxType,
            box.price,
            box.description,
            box.creator,
            box.timestamp,
            box.isOpened,
            box.decryptedRarity
        );
    }
    
    function getAllBoxIds() external view returns (string[] memory) {
        return boxIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}