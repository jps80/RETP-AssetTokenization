import { IsInt, IsString, Matches, Min } from 'class-validator';

export class CreateWalletDto {
  @IsInt()
  @Min(1)
  chainId!: number;

  @IsString()
  @Matches(/^0x[a-fA-F0-9]{40}$/)
  address!: string;
}