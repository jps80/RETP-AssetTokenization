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

  function useTransaction(tx: object) {
    prisma.$transaction.mockImplementation((callback: (client: never) => unknown) => callback(tx as never));
  }

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CapitalService(prisma as never);
  });

  it('creates a subscription for an existing investor and draft event', async () => {
    const tx = {
      capitalEvent: { findUnique: jest.fn().mockResolvedValue({ id: 'event-1', status: 'DRAFT' }) },
      investor: { findUnique: jest.fn().mockResolvedValue({ id: 'investor-1' }) },
      capitalSubscription: { create: jest.fn().mockResolvedValue({ id: 'subscription-1', requestedUnits: 1200n }) },
    };
    useTransaction(tx);
    const result = await service.createSubscription('event-1', { investorId: 'investor-1', requestedUnits: '1200' });
    expect(result.id).toBe('subscription-1');
    expect(tx.capitalSubscription.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { capitalEventId: 'event-1', investorId: 'investor-1', requestedUnits: 1200n },
    }));
  });

  it('rejects subscriptions for a non-draft event', async () => {
    const tx = {
      capitalEvent: { findUnique: jest.fn().mockResolvedValue({ id: 'event-1', status: 'VALIDATED' }) },
      investor: { findUnique: jest.fn() },
      capitalSubscription: { create: jest.fn() },
    };
    useTransaction(tx);
    await expect(service.createSubscription('event-1', { investorId: 'investor-1', requestedUnits: '10' }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalSubscription.create).not.toHaveBeenCalled();
  });

  it('rejects a subscription when the event does not exist', async () => {
    const tx = {
      capitalEvent: { findUnique: jest.fn().mockResolvedValue(null) },
      investor: { findUnique: jest.fn() },
      capitalSubscription: { create: jest.fn() },
    };
    useTransaction(tx);
    await expect(service.createSubscription('missing', { investorId: 'investor-1', requestedUnits: '10' }))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an allocation above the subscribed units', async () => {
    const tx = {
      capitalSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'subscription-1', requestedUnits: 100n, allocation: null,
          capitalEvent: { id: 'event-1', status: 'DRAFT' },
        }),
      },
      capitalAllocation: { create: jest.fn() },
    };
    useTransaction(tx);
    await expect(service.createAllocation('subscription-1', { allocatedUnits: '101' }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalAllocation.create).not.toHaveBeenCalled();
  });

  it('updates a draft allocation without allowing it to exceed requested units', async () => {
    const tx = {
      capitalAllocation: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'allocation-1', status: 'DRAFT',
          subscription: { requestedUnits: 800n, capitalEvent: { status: 'DRAFT' } },
        }),
        update: jest.fn().mockResolvedValue({ id: 'allocation-1', allocatedUnits: 700n }),
      },
    };
    useTransaction(tx);
    const result = await service.updateAllocation('allocation-1', { allocatedUnits: '700' });
    expect(result.allocatedUnits).toBe(700n);
    expect(tx.capitalAllocation.update).toHaveBeenCalledWith(expect.objectContaining({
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
    useTransaction(tx);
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
    useTransaction(tx);
    await expect(service.approveAllocation('allocation-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalAllocation.update).not.toHaveBeenCalled();
  });

  it('does not validate an event while a subscription has no allocation', async () => {
    const tx = {
      capitalEvent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'event-1', status: 'DRAFT', legallyCreatedUnits: 14000n,
          subscriptions: [{ allocation: null }],
        }),
        update: jest.fn(),
      },
    };
    useTransaction(tx);
    await expect(service.validateEvent('event-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalEvent.update).not.toHaveBeenCalled();
  });

  it('does not validate an event while draft allocations remain unresolved', async () => {
    const tx = {
      capitalEvent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'event-1', status: 'DRAFT', legallyCreatedUnits: 14000n,
          subscriptions: [{ allocation: { status: 'DRAFT', allocatedUnits: 100n } }],
        }),
        update: jest.fn(),
      },
    };
    useTransaction(tx);
    await expect(service.validateEvent('event-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.capitalEvent.update).not.toHaveBeenCalled();
  });
});
