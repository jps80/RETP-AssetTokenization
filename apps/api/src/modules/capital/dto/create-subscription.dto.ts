import { IsString, Matches, IsUUID } from 'class-validator';

export class CreateSubscriptionDto {
  @IsUUID()
  investorId!: string;

  @IsString()
  @Matches(/^[1-9][0-9]{0,18}$/)
  requestedUnits!: string;
}
