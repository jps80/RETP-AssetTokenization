import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CreateInvestorDto } from './dto/create-investor.dto';
import { CreateWalletDto } from './dto/create-wallet.dto';
import { InvestorsService } from './investors.service';

@Controller('investors')
export class InvestorsController {
  constructor(private readonly service: InvestorsService) {}

  @Post()
  create(@Body() dto: CreateInvestorDto) {
    return this.service.create(dto);
  }

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.service.findOne(id);
  }

  @Post(':id/wallets')
  addWallet(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: CreateWalletDto) {
    return this.service.addWallet(id, dto);
  }
}