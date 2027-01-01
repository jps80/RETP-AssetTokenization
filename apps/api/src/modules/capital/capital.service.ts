import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CreateAllocationDto } from './dto/create-allocation.dto';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';

const MAX_BIGINT = 9223372036854775807n;

function parseUnits(value: string, field: string): bigint {
  let units: bigint;
  try { units = BigInt(value); } catch { throw new ConflictException(`${field} must be a positive integer`); }
  if (units <= 0n || units > MAX_BIGINT) throw new ConflictException(`${field} must fit a positive PostgreSQL BIGINT`);
  return units;
}

@Injectable()
export class CapitalService {
  constructor(private readonly prisma: PrismaService) {}

  findEvents() {
    return this.prisma.capitalEvent.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        spv: true,
        capitalClass: true,
        subscriptions: {
          orderBy: { createdAt: 'asc' },
          include: { investor: true, allocation: true },
        },
      },
    });
  }

  async createSubscription(eventId: string, dto: CreateSubscriptionDto) {
    const requestedUnits = parseUnits(dto.requestedUnits, 'requestedUnits');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const event = await tx.capitalEvent.findUnique({ where: { id: eventId } });
        if (!event) throw new NotFoundException('Capital event not found');
        if (event.status !== 'DRAFT') throw new ConflictException('Subscriptions can only be added to a DRAFT capital event');
        const investor = await tx.investor.findUnique({ where: { id: dto.investorId } });
        if (!investor) throw new NotFoundException('Investor not found');
        return tx.capitalSubscription.create({
          data: { capitalEventId: eventId, investorId: dto.investorId, requestedUnits },
          include: { investor: true, allocation: true },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This investor already has a subscription for this capital event');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Concurrent capital event change detected; refresh and retry');
      }
      throw error;
    }
  }

  async createAllocation(subscriptionId: string, dto: CreateAllocationDto) {
    const allocatedUnits = parseUnits(dto.allocatedUnits, 'allocatedUnits');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const subscription = await tx.capitalSubscription.findUnique({
          where: { id: subscriptionId },
          include: { capitalEvent: true, allocation: true },
        });
        if (!subscription) throw new NotFoundException('Capital subscription not found');
        if (subscription.capitalEvent.status !== 'DRAFT') throw new ConflictException('Allocations can only be created for a DRAFT capital event');
        if (subscription.allocation) throw new ConflictException('An allocation already exists for this subscription');
        if (allocatedUnits > subscription.requestedUnits) {
          throw new ConflictException('Allocated units cannot exceed the subscribed units');
        }
        return tx.capitalAllocation.create({
          data: { subscriptionId, allocatedUnits, status: 'DRAFT' },
          include: { subscription: { include: { investor: true } } },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('An allocation already exists for this subscription');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Concurrent capital event change detected; refresh and retry');
      }
      throw error;
    }
  }

  async updateAllocation(allocationId: string, dto: CreateAllocationDto) {
    const allocatedUnits = parseUnits(dto.allocatedUnits, 'allocatedUnits');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const allocation = await tx.capitalAllocation.findUnique({
          where: { id: allocationId },
          include: { subscription: { include: { capitalEvent: true } } },
        });
        if (!allocation) throw new NotFoundException('Capital allocation not found');
        if (allocation.status !== 'DRAFT') throw new ConflictException('Only DRAFT allocations can be changed');
        if (allocation.subscription.capitalEvent.status !== 'DRAFT') {
          throw new ConflictException('Allocations can only be changed for a DRAFT capital event');
        }
        if (allocatedUnits > allocation.subscription.requestedUnits) {
          throw new ConflictException('Allocated units cannot exceed the subscribed units');
        }
        return tx.capitalAllocation.update({
          where: { id: allocationId },
          data: { allocatedUnits },
          include: { subscription: { include: { investor: true } } },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Concurrent allocation change detected; refresh and retry');
      }
      throw error;
    }
  }

  async approveAllocation(allocationId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const allocation = await tx.capitalAllocation.findUnique({
          where: { id: allocationId },
          include: { subscription: { include: { capitalEvent: true, investor: true } } },
        });
        if (!allocation) throw new NotFoundException('Capital allocation not found');
        if (allocation.status === 'APPROVED') return allocation;
        if (allocation.status !== 'DRAFT') throw new ConflictException('Only DRAFT allocations can be approved');
        const event = allocation.subscription.capitalEvent;
        if (event.status !== 'DRAFT') throw new ConflictException('Allocations can only be approved for a DRAFT capital event');

        const aggregate = await tx.capitalAllocation.aggregate({
          where: {
            status: 'APPROVED',
            subscription: { capitalEventId: event.id },
          },
          _sum: { allocatedUnits: true },
        });
        const alreadyApproved = aggregate._sum.allocatedUnits ?? 0n;
        if (alreadyApproved + allocation.allocatedUnits > event.legallyCreatedUnits) {
          throw new ConflictException('Approved allocations would exceed the legally created units for this event');
        }
        return tx.capitalAllocation.update({
          where: { id: allocationId },
          data: { status: 'APPROVED' },
          include: { subscription: { include: { investor: true } } },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Concurrent allocation approval detected; refresh and retry');
      }
      throw error;
    }
  }

  async validateEvent(eventId: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const event = await tx.capitalEvent.findUnique({
          where: { id: eventId },
          include: { subscriptions: { include: { allocation: true } } },
        });
        if (!event) throw new NotFoundException('Capital event not found');
        if (event.status === 'VALIDATED') return event;
        if (event.status !== 'DRAFT') throw new ConflictException('Only DRAFT capital events can be validated');
        if (event.subscriptions.some((subscription) => !subscription.allocation)) {
          throw new ConflictException('Every submitted subscription must have an allocation before event validation');
        }
        if (event.subscriptions.some((subscription) => subscription.allocation?.status === 'DRAFT')) {
          throw new ConflictException('All draft allocations must be approved or rejected before validation');
        }
        const allocatedUnits = event.subscriptions.reduce(
          (sum, subscription) => sum + (subscription.allocation?.status === 'APPROVED' ? subscription.allocation.allocatedUnits : 0n),
          0n,
        );
        if (allocatedUnits > event.legallyCreatedUnits) {
          throw new ConflictException('Approved allocations exceed the legally created units for this event');
        }
        return tx.capitalEvent.update({ where: { id: eventId }, data: { status: 'VALIDATED' } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Concurrent capital event change detected; refresh and retry');
      }
      throw error;
    }
  }
}
