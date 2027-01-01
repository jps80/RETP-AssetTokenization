import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CapitalService } from './capital.service';
import { CreateAllocationDto } from './dto/create-allocation.dto';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';

@Controller('capital')
export class CapitalController {
  constructor(private readonly service: CapitalService) {}

  @Get('events')
  findEvents() {
    return this.service.findEvents();
  }

  @Post('events/:eventId/subscriptions')
  createSubscription(
    @Param('eventId', new ParseUUIDPipe()) eventId: string,
    @Body() dto: CreateSubscriptionDto,
  ) {
    return this.service.createSubscription(eventId, dto);
  }

  @Post('subscriptions/:subscriptionId/allocation')
  createAllocation(
    @Param('subscriptionId', new ParseUUIDPipe()) subscriptionId: string,
    @Body() dto: CreateAllocationDto,
  ) {
    return this.service.createAllocation(subscriptionId, dto);
  }

  @Patch('allocations/:id')
  updateAllocation(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateAllocationDto,
  ) {
    return this.service.updateAllocation(id, dto);
  }

  @Post('allocations/:id/approve')
  approveAllocation(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.service.approveAllocation(id);
  }

  @Post('events/:eventId/validate')
  validateEvent(@Param('eventId', new ParseUUIDPipe()) eventId: string) {
    return this.service.validateEvent(eventId);
  }
}
