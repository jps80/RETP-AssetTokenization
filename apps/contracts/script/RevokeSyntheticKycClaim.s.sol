// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.17;

import {Script} from "forge-std/Script.sol";

import {ClaimIssuer} from "@onchain-id/solidity/contracts/ClaimIssuer.sol";
import {IIdentity} from "@onchain-id/solidity/contracts/interface/IIdentity.sol";

/// @notice Revokes the synthetic KYC claim created by BootstrapIdentityCompliance.
/// @dev Local Anvil laboratory only. Uses the issuer signer key to sign the revocation
///      and the deployer key (ClaimIssuer owner) to submit it.
contract RevokeSyntheticKycClaim is Script {
    uint256 private constant KYC_CLAIM_TOPIC = 1;

    function run() external {
        uint256 deployerKey = vm.envUint("ANVIL_PRIVATE_KEY");
        uint256 issuerSignerKey = vm.envUint("ANVIL_ISSUER_SIGNER_PRIVATE_KEY");

        string memory manifest = vm.readFile("deployments/anvil-31337.json");
        address issuerAddress = vm.parseJsonAddress(
            manifest, ".identityCompliance.claimIssuer"
        );
        address identityAddress = vm.parseJsonAddress(
            manifest, ".identityCompliance.investorIdentity"
        );

        bytes memory claimData = abi.encode("KYC_APPROVED");
        bytes32 dataHash = keccak256(
            abi.encode(IIdentity(identityAddress), KYC_CLAIM_TOPIC, claimData)
        );
        bytes32 prefixedHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", dataHash)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(issuerSignerKey, prefixedHash);
        bytes memory signature = abi.encodePacked(r, s, v);

        vm.startBroadcast(deployerKey);
        ClaimIssuer(issuerAddress).revokeClaimBySignature(signature);
        vm.stopBroadcast();

        emit RevocationSubmitted(issuerAddress, identityAddress, KYC_CLAIM_TOPIC);
    }

    event RevocationSubmitted(address indexed issuer, address indexed identity, uint256 topic);
}
