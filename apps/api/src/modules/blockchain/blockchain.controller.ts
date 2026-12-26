import { Controller, Get } from '@nestjs/common';
import { BlockchainService } from './blockchain.service';

@Controller('blockchain')
export class BlockchainController {
  constructor(private readonly blockchainService: BlockchainService) {}

  @Get('status')
  getStatus() {
    return this.blockchainService.getStatus();
  }

  @Get('token')
  getTokenSnapshot() {
    return this.blockchainService.getTokenSnapshot();
  }
}
