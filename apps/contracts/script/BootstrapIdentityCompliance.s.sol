// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.17;

import {Script} from "forge-std/Script.sol";

import {Identity} from "@onchain-id/solidity/contracts/Identity.sol";
import {ClaimIssuer} from "@onchain-id/solidity/contracts/ClaimIssuer.sol";
import {IIdentity} from "@onchain-id/solidity/contracts/interface/IIdentity.sol";
import {IClaimIssuer} from "@onchain-id/solidity/contracts/interface/IClaimIssuer.sol";

import {ClaimTopicsRegistry} from "ERC3643/contracts/registry/implementation/ClaimTopicsRegistry.sol";
import {TrustedIssuersRegistry} from "ERC3643/contracts/registry/implementation/TrustedIssuersRegistry.sol";
import {IdentityRegistry} from "ERC3643/contracts/registry/implementation/IdentityRegistry.sol";
import {IIdentityRegistryStorage} from "ERC3643/contracts/registry/interface/IIdentityRegistryStorage.sol";

/// @notice Bootstraps one synthetic investor identity and one trusted KYC claim issuer on a local Anvil chain.
/// @dev Laboratory only. Never use Anvil keys, this issuer model, or this workflow in production.
contract BootstrapIdentityCompliance is Script {
    uint256 private constant KYC_CLAIM_TOPIC = 1;
    uint16 private constant INVESTOR_COUNTRY = 724; // Spain, ISO 3166-1 numeric

    struct BootstrapContext {
        uint256 deployerKey;
        uint256 investorKey;
        uint256 issuerSignerKey;
        address deployer;
        address investorWallet;
        address issuerSigner;
    }

    function run() external {
        BootstrapContext memory ctx = _loadContext();
        _validateParticipants(ctx);

        _configureIdentityRegistry(ctx);
        ClaimIssuer issuer = _configureKycIssuer(ctx);
        Identity investorIdentity = _deployInvestorIdentity(ctx);

        _issueKycClaim(ctx.investorKey, ctx.issuerSignerKey, issuer, investorIdentity);
        _registerVerifiedIdentity(ctx, investorIdentity);
        _writeDeploymentManifest(ctx, issuer, investorIdentity);
    }

    function _loadContext() internal returns (BootstrapContext memory ctx) {
        ctx.deployerKey = vm.envUint("ANVIL_PRIVATE_KEY");
        ctx.investorKey = vm.envUint("ANVIL_INVESTOR_PRIVATE_KEY");
        ctx.issuerSignerKey = vm.envUint("ANVIL_ISSUER_SIGNER_PRIVATE_KEY");

        ctx.deployer = vm.addr(ctx.deployerKey);
        ctx.investorWallet = vm.addr(ctx.investorKey);
        ctx.issuerSigner = vm.addr(ctx.issuerSignerKey);
    }

    function _validateParticipants(BootstrapContext memory ctx) internal pure {
        require(ctx.investorWallet != ctx.deployer, "investor and deployer must differ");
        require(
            ctx.issuerSigner != ctx.deployer && ctx.issuerSigner != ctx.investorWallet,
            "issuer signer must be distinct"
        );
    }

    function _configureIdentityRegistry(BootstrapContext memory ctx) internal {
        string memory manifest = vm.readFile("deployments/anvil-31337.json");
        address storageAddress = vm.parseJsonAddress(manifest, ".identityRegistryStorage");
        address registryAddress = vm.parseJsonAddress(manifest, ".identityRegistry");

        vm.startBroadcast(ctx.deployerKey);
        IIdentityRegistryStorage(storageAddress).bindIdentityRegistry(registryAddress);
        IdentityRegistry(registryAddress).addAgent(ctx.deployer);
        vm.stopBroadcast();
    }

    function _configureKycIssuer(BootstrapContext memory ctx)
        internal
        returns (ClaimIssuer issuer)
    {
        string memory manifest = vm.readFile("deployments/anvil-31337.json");
        address topicsAddress = vm.parseJsonAddress(manifest, ".claimTopicsRegistry");
        address trustedAddress = vm.parseJsonAddress(manifest, ".trustedIssuersRegistry");

        vm.startBroadcast(ctx.deployerKey);
        ClaimTopicsRegistry(topicsAddress).addClaimTopic(KYC_CLAIM_TOPIC);

        issuer = new ClaimIssuer(ctx.deployer);
        issuer.addKey(keccak256(abi.encode(ctx.issuerSigner)), 3, 1);

        uint256[] memory issuerTopics = new uint256[](1);
        issuerTopics[0] = KYC_CLAIM_TOPIC;
        TrustedIssuersRegistry(trustedAddress).addTrustedIssuer(
            IClaimIssuer(address(issuer)),
            issuerTopics
        );
        vm.stopBroadcast();
    }

    function _deployInvestorIdentity(BootstrapContext memory ctx)
        internal
        returns (Identity investorIdentity)
    {
        vm.startBroadcast(ctx.deployerKey);
        investorIdentity = new Identity(ctx.investorWallet, false);
        vm.stopBroadcast();
    }

    function _issueKycClaim(
        uint256 investorKey,
        uint256 issuerSignerKey,
        ClaimIssuer issuer,
        Identity investorIdentity
    ) internal {
        bytes memory claimData = abi.encode("KYC_APPROVED");
        bytes memory signature = _signKycClaim(
            issuerSignerKey,
            investorIdentity,
            claimData
        );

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
    }

    function _signKycClaim(
        uint256 issuerSignerKey,
        Identity investorIdentity,
        bytes memory claimData
    ) internal returns (bytes memory signature) {
        bytes32 dataHash = keccak256(
            abi.encode(IIdentity(address(investorIdentity)), KYC_CLAIM_TOPIC, claimData)
        );
        bytes32 prefixedHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", dataHash)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(issuerSignerKey, prefixedHash);
        signature = abi.encodePacked(r, s, v);
    }

    function _registerVerifiedIdentity(
        BootstrapContext memory ctx,
        Identity investorIdentity
    ) internal {
        string memory manifest = vm.readFile("deployments/anvil-31337.json");
        address registryAddress = vm.parseJsonAddress(manifest, ".identityRegistry");

        vm.startBroadcast(ctx.deployerKey);
        IdentityRegistry registry = IdentityRegistry(registryAddress);
        registry.registerIdentity(
            ctx.investorWallet,
            IIdentity(address(investorIdentity)),
            INVESTOR_COUNTRY
        );
        require(registry.isVerified(ctx.investorWallet), "identity should be verified");
        vm.stopBroadcast();
    }

    function _writeDeploymentManifest(
        BootstrapContext memory ctx,
        ClaimIssuer issuer,
        Identity investorIdentity
    ) internal {
        string memory result = vm.serializeAddress(
            "identityCompliance", "investorWallet", ctx.investorWallet
        );
        result = vm.serializeAddress(
            "identityCompliance", "investorIdentity", address(investorIdentity)
        );
        result = vm.serializeAddress(
            "identityCompliance", "claimIssuer", address(issuer)
        );
        result = vm.serializeAddress(
            "identityCompliance", "issuerSigner", ctx.issuerSigner
        );
        result = vm.serializeUint(
            "identityCompliance", "requiredClaimTopic", KYC_CLAIM_TOPIC
        );
        result = vm.serializeUint(
            "identityCompliance", "investorCountry", INVESTOR_COUNTRY
        );
        result = vm.serializeBool("identityCompliance", "isVerified", true);

        vm.writeJson(result, "deployments/anvil-31337.json", ".identityCompliance");
    }
}
