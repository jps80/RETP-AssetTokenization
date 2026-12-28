// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.17;

import {Script} from "forge-std/Script.sol";

import {Identity} from "@onchain-id/solidity/contracts/Identity.sol";
import {ClaimIssuer} from "@onchain-id/solidity/contracts/ClaimIssuer.sol";
import {IIdentity} from "@onchain-id/solidity/contracts/interface/IIdentity.sol";

import {ClaimTopicsRegistry} from "ERC3643/contracts/registry/implementation/ClaimTopicsRegistry.sol";
import {TrustedIssuersRegistry} from "ERC3643/contracts/registry/implementation/TrustedIssuersRegistry.sol";
import {IdentityRegistryStorage} from "ERC3643/contracts/registry/implementation/IdentityRegistryStorage.sol";
import {IdentityRegistry} from "ERC3643/contracts/registry/implementation/IdentityRegistry.sol";
import {IIdentityRegistryStorage} from "ERC3643/contracts/registry/interface/IIdentityRegistryStorage.sol";
import {IClaimIssuer} from "@onchain-id/solidity/contracts/interface/IClaimIssuer.sol";

/// @notice Bootstraps one synthetic investor identity and one trusted KYC claim issuer on a local Anvil chain.
/// @dev Laboratory only. Never use Anvil keys, this issuer model, or this workflow in production.
contract BootstrapIdentityCompliance is Script {
    uint256 private constant KYC_CLAIM_TOPIC = 1;
    uint16 private constant INVESTOR_COUNTRY = 724; // Spain, ISO 3166-1 numeric

    function run() external {
        uint256 deployerKey = vm.envUint("ANVIL_PRIVATE_KEY");
        uint256 investorKey = vm.envUint("ANVIL_INVESTOR_PRIVATE_KEY");
        uint256 issuerSignerKey = vm.envUint("ANVIL_ISSUER_SIGNER_PRIVATE_KEY");

        address deployer = vm.addr(deployerKey);
        address investorWallet = vm.addr(investorKey);
        address issuerSigner = vm.addr(issuerSignerKey);

        require(investorWallet != deployer, "investor and deployer must differ");
        require(issuerSigner != deployer && issuerSigner != investorWallet, "issuer signer must be distinct");

        string memory manifest = vm.readFile("deployments/anvil-31337.json");
        address claimTopicsRegistryAddress = vm.parseJsonAddress(manifest, ".claimTopicsRegistry");
        address trustedIssuersRegistryAddress = vm.parseJsonAddress(manifest, ".trustedIssuersRegistry");
        address identityRegistryStorageAddress = vm.parseJsonAddress(manifest, ".identityRegistryStorage");
        address identityRegistryAddress = vm.parseJsonAddress(manifest, ".identityRegistry");

        ClaimTopicsRegistry claimTopicsRegistry = ClaimTopicsRegistry(claimTopicsRegistryAddress);
        TrustedIssuersRegistry trustedIssuersRegistry =
            TrustedIssuersRegistry(trustedIssuersRegistryAddress);
        IdentityRegistryStorage identityRegistryStorage =
            IdentityRegistryStorage(identityRegistryStorageAddress);
        IdentityRegistry identityRegistry = IdentityRegistry(identityRegistryAddress);

        // Configure registry authority and storage linkage using the deployer/owner account.
        vm.startBroadcast(deployerKey);
        IIdentityRegistryStorage(address(identityRegistryStorage))
            .bindIdentityRegistry(identityRegistryAddress);
        identityRegistry.addAgent(deployer);

        claimTopicsRegistry.addClaimTopic(KYC_CLAIM_TOPIC);

        ClaimIssuer issuer = new ClaimIssuer(deployer);
        issuer.addKey(keccak256(abi.encode(issuerSigner)), 3, 1);

        uint256[] memory issuerTopics = new uint256[](1);
        issuerTopics[0] = KYC_CLAIM_TOPIC;
        trustedIssuersRegistry.addTrustedIssuer(IClaimIssuer(address(issuer)), issuerTopics);

        Identity investorIdentity = new Identity(investorWallet, false);
        vm.stopBroadcast();

        // The claim is signed by the trusted issuer key and added by the investor identity manager.
        bytes memory claimData = abi.encode("KYC_APPROVED");
        bytes32 dataHash = keccak256(
            abi.encode(IIdentity(address(investorIdentity)), KYC_CLAIM_TOPIC, claimData)
        );
        bytes32 prefixedHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", dataHash)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(issuerSignerKey, prefixedHash);
        bytes memory signature = abi.encodePacked(r, s, v);

        vm.startBroadcast(investorKey);
        investorIdentity.addClaim(
            KYC_CLAIM_TOPIC,
            1,
            address(issuer),
            signature,
            claimData,
            "ipfs://retp-lab/synthetic-kyc-claim"
        );
        vm.stopBroadcast();

        // Register the identity only after its claim has been attached.
        vm.startBroadcast(deployerKey);
        identityRegistry.registerIdentity(
            investorWallet,
            IIdentity(address(investorIdentity)),
            INVESTOR_COUNTRY
        );
        require(identityRegistry.isVerified(investorWallet), "identity should be verified");
        vm.stopBroadcast();

        string memory result = vm.serializeAddress("identityCompliance", "investorWallet", investorWallet);
        result = vm.serializeAddress("identityCompliance", "investorIdentity", address(investorIdentity));
        result = vm.serializeAddress("identityCompliance", "claimIssuer", address(issuer));
        result = vm.serializeAddress("identityCompliance", "issuerSigner", issuerSigner);
        result = vm.serializeUint("identityCompliance", "requiredClaimTopic", KYC_CLAIM_TOPIC);
        result = vm.serializeUint("identityCompliance", "investorCountry", INVESTOR_COUNTRY);
        result = vm.serializeBool("identityCompliance", "isVerified", true);
        vm.writeJson(result, "deployments/anvil-31337.json", ".identityCompliance");
    }
}
