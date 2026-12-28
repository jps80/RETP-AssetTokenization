import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createPublicClient, defineChain, getAddress, http, type Address } from 'viem';
import { ERC3643_TOKEN_READ_ABI } from './abis/erc3643-token-read.abi';

const DEFAULT_CHAIN_ID = 31337;
const DEFAULT_RPC_URL = 'http://127.0.0.1:8545';

@Injectable()
export class BlockchainService {
  private readonly rpcUrl: string;
  private readonly expectedChainId: number;
  private readonly tokenAddress?: Address;
  private readonly client: ReturnType<typeof createPublicClient>;

  constructor() {
    this.rpcUrl = process.env.BLOCKCHAIN_RPC_URL ?? DEFAULT_RPC_URL;
    this.expectedChainId = this.parseChainId(
      process.env.BLOCKCHAIN_CHAIN_ID ?? String(DEFAULT_CHAIN_ID),
    );

    const configuredTokenAddress = process.env.RETP_TOKEN_ADDRESS?.trim();
    this.tokenAddress = configuredTokenAddress
      ? getAddress(configuredTokenAddress)
      : undefined;

    const chain = defineChain({
      id: this.expectedChainId,
      name: 'RETP local EVM',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [this.rpcUrl] } },
    });

    this.client = createPublicClient({
      chain,
      transport: http(this.rpcUrl),
    });
  }

  async getStatus() {
    try {
      const [chainId, blockNumber] = await Promise.all([
        this.client.getChainId(),
        this.client.getBlockNumber(),
      ]);

      return {
        connected: true,
        chainId,
        expectedChainId: this.expectedChainId,
        chainIdMatches: chainId === this.expectedChainId,
        blockNumber,
      };
    } catch {
      return {
        connected: false,
        expectedChainId: this.expectedChainId,
        chainIdMatches: false,
        error: 'RPC_UNAVAILABLE',
      };
    }
  }

  async getTokenSnapshot() {
    if (!this.tokenAddress) {
      throw new ServiceUnavailableException(
        'RETP_TOKEN_ADDRESS is not configured.',
      );
    }

    const chainId = await this.client.getChainId();
    if (chainId !== this.expectedChainId) {
      throw new ServiceUnavailableException(
        `Unexpected chain ID: expected ${this.expectedChainId}, received ${chainId}.`,
      );
    }

    // Pin all contract reads to one block so the response is a coherent snapshot.
    const blockNumber = await this.client.getBlockNumber();
    const [
      name,
      symbol,
      decimals,
      totalSupply,
      paused,
      identityRegistry,
      compliance,
    ] = await Promise.all([
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'name',
        blockNumber,
      }),
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'symbol',
        blockNumber,
      }),
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'decimals',
        blockNumber,
      }),
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'totalSupply',
        blockNumber,
      }),
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'paused',
        blockNumber,
      }),
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'identityRegistry',
        blockNumber,
      }),
      this.client.readContract({
        address: this.tokenAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'compliance',
        blockNumber,
      }),
    ]);

    return {
      chainId,
      blockNumber,
      token: {
        address: this.tokenAddress,
        name,
        symbol,
        decimals,
        totalSupply,
        paused,
        identityRegistry,
        compliance,
      },
    };
  }

  async getWalletEligibility(walletAddress: string) {
    if (!this.tokenAddress) {
      throw new ServiceUnavailableException(
        'RETP_TOKEN_ADDRESS is not configured.',
      );
    }

    const wallet = getAddress(walletAddress);
    const chainId = await this.client.getChainId();
    if (chainId !== this.expectedChainId) {
      throw new ServiceUnavailableException(
        `Unexpected chain ID: expected ${this.expectedChainId}, received ${chainId}.`,
      );
    }

    const blockNumber = await this.client.getBlockNumber();
    const registryAddress = await this.client.readContract({
      address: this.tokenAddress,
      abi: ERC3643_TOKEN_READ_ABI,
      functionName: 'identityRegistry',
      blockNumber,
    });
    const [identityAddress, isVerified] = await Promise.all([
      this.client.readContract({
        address: registryAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'identity',
        args: [wallet],
        blockNumber,
      }),
      this.client.readContract({
        address: registryAddress,
        abi: ERC3643_TOKEN_READ_ABI,
        functionName: 'isVerified',
        args: [wallet],
        blockNumber,
      }),
    ]);

    return {
      chainId,
      blockNumber,
      walletAddress: wallet,
      identityRegistry: registryAddress,
      identityAddress,
      registered: identityAddress !== '0x0000000000000000000000000000000000000000',
      isVerified,
    };
  }

  private parseChainId(value: string): number {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      throw new Error('BLOCKCHAIN_CHAIN_ID must be a positive safe integer.');
    }
    return parsed;
  }
}
