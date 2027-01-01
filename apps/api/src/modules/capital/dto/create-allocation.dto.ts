import { IsString, Matches } from 'class-validator';

export class CreateAllocationDto {
  @IsString()
  @Matches(/^[1-9][0-9]{0,18}$/)
  allocatedUnits!: string;
}
