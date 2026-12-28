import { IsIn, IsString, Matches, MaxLength } from 'class-validator';

export class CreateInvestorDto {
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]{2,63}$/)
  reference!: string;

  @IsString()
  @IsIn(['INDIVIDUAL', 'LEGAL_ENTITY'])
  investorType!: string;
}