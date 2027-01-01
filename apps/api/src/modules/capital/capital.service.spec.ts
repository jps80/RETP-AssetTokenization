import { ConflictException, NotFoundException } from '@nestjs/common';
import { CapitalService } from './capital.service';

describe('CapitalService', () => {
  const prisma = {
    capitalEvent: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    investor: { findUnique: jest.fn() },
    capitalSubscription: { create: jest.fn(), findUnique: jest.fn() },
    capitalAllocation: { create: jest.fn(), findUnique: jest.fn(), aggregate: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: CapitalService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CapitalService(prisma as never);
  });

  it('creates a subscription for an existing investor and draft event', async () => {
    prisma.capitalEvent.findUnique.mockResolvedValue({ id: 'event-1', status: 'DRAFT' });
    prisma.investor.findUnique.mockResolvedValue({ id: 'investor-1' });
    prisma.capitalSubscription.create.mockResolvedValue({ id: 'subscription-1', requestedUnits: 1200n });

    const result = await service.createSubscription('event-1', { investorId: 'investor-1', requestedUnits: '1200' });
    expect(result.id).toBe('subscription-1');
    expect(prisma.capitalSubscription.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { capitalEventId: 'event-1', investorId: 'investor-1', requestedUnits: 1200n },
    }));
  });

  it('rejects subscriptions for a non-draft event', async () => {
    prisma.capitalEvent.findUnique.mockResolvedValue({ id: 'event-1', status: 'VALIDATED' });
    await expect(service.createSubscription('event-1', { investorId: 'investor-1', requestedUnits: '10' }))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a subscription when the event does not exist', async () => {
    prisma.capitalEvent.findUnique.mockResolvedValue(null);
    await expect(service.createSubscription('missing', { investorId: 'investor-1', requestedUnits: '10' }))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an allocation above the subscribed units', async () => {
    prisma.capitalSubscription.findUnique.mockResolvedValue({
      id: 'subscription-1', requestedUnits: 100n, allocation: null,
      capitalEvent: { id: 'event-1', status: 'DRAFT' },
    });
    await expect(service.createAllocation('subscription-1', { allocatedUnits: '101' }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.capitalAllocation.create).not.toHaveBeenCalled();
  });

  it('updates a draft allocation without allowing it to exceed requested units', async () => {
    prisma.capitalAllocation.findUnique.mockResolvedValue({
      id: 'allocation-1', status: 'DRAFT',
      subscription: { requestedUnits: 800n, capitalEvent: { status: 'DRAFT' } },
    });
    prisma.capitalAllocation.update.mockResolvedValue({ id: 'allocation-1', allocatedUnits: 700n });
    const result = await service.updateAllocation('allocation-1', { allocatedUnits: '700' });
    expect(result.allocatedUnits).toBe(700n);
    expect(prisma.capitalAllocation.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'allocation-1' }, data: { allocatedUnits: 700n },
    }));
  });

  it('approves an allocation only when aggregate approved units remain within event capacity', async () => {
    const allocation = {
      id: 'allocation-1', allocatedUnits: 4000n, status: 'DRAFT',
      subscription: { capitalEvent: { id: 'event-1', status: 'DRAFT', legallyCreatedUnits: 14000n } },
    };
    const tx = {
      capitalAllocation: {
        findUnique: jest.fn().mockResolvedValue(allocation),
        aggregate: jest.fn().mockResolvedValue({ _sum: { allocatedUnits: 7000n } }),
        update: jest.fn().mockResolvedValue({ ...allocation, status: 'APPROVED' }),
      },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    const result = await service.approveAllocation('allocation-1');
    expect(result.status).toBe('APPROVED');
    expect(tx.capitalAllocation.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'allocation-1' }, data: { status: 'APPROVED' },
    }));
  });

  it('rejects an approval that would exceed event capacity', async () => {
    const allocation = {
      id: 'allocation-1', allocatedUnits: 4000n, status: 'DRAFT',
      subscription: { capitalEvent: { id: 'event-1', status: 'DRAFT', legallyCreatedUnits: 10000n } },
    };
    const tx = {
      capitalAllocation: {
        findUnique: jest.fn().mockResolvedValue(allocation),
        aggregate: jest.fn().mockResolvedValue({ _sum: { allocatedUnits: 7000n } }),
        update: jest.fn(),
      },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    await expect(service.approveAllocation('allocation-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalAllocation.update).not.toHaveBeenCalled();
  });

  it('does not validate an event while a subscription has no allocation', async () => {
    const event = {
      id: 'event-1', status: 'DRAFT', legallyCreatedUnits: 14000n,
      subscriptions: [{ allocation: null }],
    };
    const tx = {
      capitalEvent: { findUnique: jest.fn().mockResolvedValue(event), update: jest.fn() },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    await expect(service.validateEvent('event-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalEvent.update).not.toHaveBeenCalled();
  });

  it('does not validate an event while draft allocations remain unresolved', async () => {
    const event = {
      id: 'event-1', status: 'DRAFT', legallyCreatedUnits: 14000n,
      subscriptions: [{ allocation: { status: 'DRAFT', allocatedUnits: 100n } }],
    };
    const tx = {
      capitalEvent: { findUnique: jest.fn().mockResolvedValue(event), update: jest.fn() },
    };
    prisma.$transaction.mockImplementation((callback: (client: typeof tx) => unknown) => callback(tx));
    await expect(service.validateEvent('event-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalEvent.update).not.toHaveBeenCalled();
  });
});
