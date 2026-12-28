import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getAddress } from 'viem';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CreateInvestorDto } from './dto/create-investor.dto';
import { CreateWalletDto } from './dto/create-wallet.dto';

@Injectable()
export class InvestorsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateInvestorDto) {
    try {
      return await this.prisma.investor.create({
        data: {
          reference: dto.reference,
          investorType: dto.investorType,
          status: 'DRAFT',
        },
        include: { wallets: true, identities: { include: { claims: true } } },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An investor with this reference already exists');
      }
      throw error;
    }
  }

  findAll() {
    return this.prisma.investor.findMany({
      orderBy: { createdAt: 'desc' },
      include: { wallets: true, identities: { include: { claims: true } } },
    });
  }

  async findOne(id: string) {
    const investor = await this.prisma.investor.findUnique({
      where: { id },
      include: { wallets: true, identities: { include: { claims: true } } },
    });
    if (!investor) throw new NotFoundException('Investor not found');
    return investor;
  }

  async addWallet(investorId: string, dto: CreateWalletDto) {
    await this.findOne(investorId);
    let address: string;
    try {
      address = getAddress(dto.address);
    } catch {
      throw new ConflictException('Wallet address is not a valid EVM address');
    }
    try {
      return await this.prisma.wallet.create({
        data: { investorId, chainId: dto.chainId, address, status: 'PENDING' },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This wallet is already associated with an investor on this chain');
      }
      throw error;
    }
  }
}