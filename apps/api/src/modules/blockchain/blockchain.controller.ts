import { Controller, Get, Param } from '@nestjs/common';
import { BlockchainService } from './blockchain.service';

@Controller('blockchain')
export class BlockchainController {
  constructor(private readonly blockchainService: BlockchainService) {}

  @Get('status')
  getStatus() {
    return this.blockchainService.getStatus();
  }

  @Get('identity/:walletAddress')
  getWalletEligibility(@Param('walletAddress') walletAddress: string) {
    return this.blockchainService.getWalletEligibility(walletAddress);
  }

  @Get('token')
  getTokenSnapshot() {
    return this.blockchainService.getTokenSnapshot();
  }
}
