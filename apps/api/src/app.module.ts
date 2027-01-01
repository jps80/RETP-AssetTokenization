import { Module } from '@nestjs/common';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { BigIntSerializationInterceptor } from './infrastructure/http/bigint-serialization.interceptor';
import { HealthModule } from './modules/health/health.module';
import { SpvsModule } from './modules/spvs/spvs.module';
import { BlockchainModule } from './modules/blockchain/blockchain.module';
import { InvestorsModule } from './modules/investors/investors.module';
import { CapitalModule } from './modules/capital/capital.module';

@Module({
  imports: [PrismaModule, HealthModule, SpvsModule, BlockchainModule, InvestorsModule, CapitalModule],
  providers: [BigIntSerializationInterceptor],
})
export class AppModule {}