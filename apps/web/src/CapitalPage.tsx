import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

type Investor = { id: string; reference: string; investorType: string; status: string };
type Allocation = { id: string; allocatedUnits: string; status: string };
type Subscription = {
  id: string;
  requestedUnits: string;
  status: string;
  investor: Investor;
  allocation: Allocation | null;
};
type CapitalEvent = {
  id: string;
  eventType: string;
  legallyCreatedUnits: string;
  status: string;
  effectiveDate?: string | null;
  spv: { id: string; code: string; name: string; legalForm: string };
  capitalClass: { id: string; code: string; name: string; nominalValue: string; currency: string };
  subscriptions: Subscription[];
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      message = Array.isArray(body.message) ? body.message.join(', ') : body.message ?? message;
    } catch { /* non-JSON response */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

const units = (value: string | bigint) => Number(value).toLocaleString('en-GB');
const sum = (values: Array<string | bigint>): bigint =>
  values.reduce<bigint>((total, value) => total + BigInt(value), 0n);

export default function CapitalPage() {
  const [events, setEvents] = useState<CapitalEvent[]>([]);
  const [investors, setInvestors] = useState<Investor[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showSubscription, setShowSubscription] = useState(false);
  const [allocationFor, setAllocationFor] = useState<Subscription | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [eventData, investorData] = await Promise.all([
        request<CapitalEvent[]>('/api/capital/events'),
        request<Investor[]>('/api/investors'),
      ]);
      setEvents(eventData);
      setInvestors(investorData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load capital management data');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const totals = useMemo(() => {
    const capacity = sum(events.map(event => event.legallyCreatedUnits));
    const requested = sum(events.flatMap(event => event.subscriptions.map(subscription => subscription.requestedUnits)));
    const allocated = sum(events.flatMap(event => event.subscriptions
      .filter(subscription => subscription.allocation?.status === 'APPROVED')
      .map(subscription => subscription.allocation!.allocatedUnits)));
    return { capacity, requested, allocated };
  }, [events]);

  async function createSubscription(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const eventId = String(form.get('eventId'));
    setSaving(true); setError('');
    try {
      await request(`/api/capital/events/${eventId}/subscriptions`, {
        method: 'POST',
        body: JSON.stringify({ investorId: form.get('investorId'), requestedUnits: form.get('requestedUnits') }),
      });
      setShowSubscription(false);
      setNotice('Subscription request recorded.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create subscription');
    } finally { setSaving(false); }
  }

  async function createAllocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allocationFor) return;
    const form = new FormData(event.currentTarget);
    setSaving(true); setError('');
    try {
      const path = allocationFor.allocation
        ? `/api/capital/allocations/${allocationFor.allocation.id}`
        : `/api/capital/subscriptions/${allocationFor.id}/allocation`;
      await request(path, {
        method: allocationFor.allocation ? 'PATCH' : 'POST',
        body: JSON.stringify({ allocatedUnits: form.get('allocatedUnits') }),
      });
      setAllocationFor(null);
      setNotice('Draft allocation recorded. It must be approved before event validation.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create allocation');
    } finally { setSaving(false); }
  }

  async function approveAllocation(id: string) {
    setSaving(true); setError('');
    try {
      await request(`/api/capital/allocations/${id}/approve`, { method: 'POST' });
      setNotice('Allocation approved within the event capacity.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to approve allocation');
    } finally { setSaving(false); }
  }

  async function validateEvent(id: string) {
    setSaving(true); setError('');
    try {
      await request(`/api/capital/events/${id}/validate`, { method: 'POST' });
      setNotice('Capital event validated. This is an operational validation, not a corporate act.');
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to validate capital event');
    } finally { setSaving(false); }
  }

  return <section className="capital-workspace">
    <div className="page-heading">
      <div><div className="eyebrow">ASSET OPERATIONS</div><h1>Capital management</h1><p>Review capital events, investor subscriptions and operational allocations.</p></div>
      <button className="button primary" onClick={() => setShowSubscription(true)} disabled={!events.some(event => event.status === 'DRAFT') || investors.length === 0}>＋ Record subscription</button>
    </div>

    <div className="capital-summary">
      <div className="capital-summary-card"><span>Capital event capacity</span><strong>{loading ? '—' : units(totals.capacity)}</strong><small>Legally created units recorded in RETP</small></div>
      <div className="capital-summary-card"><span>Requested units</span><strong>{loading ? '—' : units(totals.requested)}</strong><small>Submitted investor subscriptions</small></div>
      <div className="capital-summary-card"><span>Approved allocations</span><strong>{loading ? '—' : units(totals.allocated)}</strong><small>Operationally approved units</small></div>
      <div className="capital-summary-card"><span>Unallocated capacity</span><strong>{loading ? '—' : units(totals.capacity - totals.allocated)}</strong><small>Capacity less approved allocations</small></div>
    </div>

    {error && <div className="inline-alert error">{error}</div>}
    {notice && <div className="inline-alert success">{notice}<button onClick={() => setNotice('')}>×</button></div>}

    {loading ? <section className="panel"><div className="empty-state">Loading capital events…</div></section> :
      events.length === 0 ? <section className="panel"><div className="empty-state"><div className="empty-icon">◈</div><strong>No capital events found</strong><span>Create an SPV first. Its initial capital event will appear here.</span></div></section> :
      <div className="capital-event-list">{events.map(event => {
        const requested = sum(event.subscriptions.map(subscription => subscription.requestedUnits));
        const allocated = sum(event.subscriptions.filter(subscription => subscription.allocation?.status === 'APPROVED').map(subscription => subscription.allocation!.allocatedUnits));
        const pending = event.subscriptions.filter(subscription => subscription.allocation?.status === 'DRAFT').length;
        return <section className="panel capital-event-card" key={event.id}>
          <div className="capital-event-head">
            <div><div className="eyebrow">{event.spv.code} · {event.eventType.replace('_', ' ')}</div><h2>{event.spv.name}</h2><p>{event.capitalClass.name} ({event.capitalClass.code}) · Nominal value {Number(event.capitalClass.nominalValue).toLocaleString('en-GB', { style: 'currency', currency: event.capitalClass.currency })}</p></div>
            <div className="capital-event-actions"><span className="status-pill">{event.status}</span><button className="button secondary small-button" disabled={saving || event.status !== 'DRAFT'} onClick={() => void validateEvent(event.id)}>Validate event</button></div>
          </div>
          <div className="capital-event-metrics">
            <div><span>Capacity</span><strong>{units(event.legallyCreatedUnits)}</strong></div>
            <div><span>Requested</span><strong>{units(requested)}</strong></div>
            <div><span>Approved</span><strong>{units(allocated)}</strong></div>
            <div><span>Remaining</span><strong>{units(BigInt(event.legallyCreatedUnits) - allocated)}</strong></div>
          </div>
          <div className="capital-subscriptions">
            <div className="capital-subscriptions-title"><strong>Investor subscriptions</strong><span>{event.subscriptions.length} record(s) · {pending} draft allocation(s)</span></div>
            {event.subscriptions.length === 0 ? <div className="wallet-empty">No subscriptions recorded for this event.</div> :
              <div className="table-wrap"><table><thead><tr><th>INVESTOR</th><th>REQUESTED</th><th>ALLOCATED</th><th>SUBSCRIPTION</th><th>ALLOCATION</th><th>ACTION</th></tr></thead><tbody>
                {event.subscriptions.map(subscription => <tr key={subscription.id}>
                  <td><strong>{subscription.investor.reference}</strong><span>{subscription.investor.investorType}</span></td>
                  <td>{units(subscription.requestedUnits)}</td>
                  <td>{subscription.allocation ? units(subscription.allocation.allocatedUnits) : '—'}</td>
                  <td><span className="status-pill">{subscription.status}</span></td>
                  <td>{subscription.allocation ? <span className="status-pill">{subscription.allocation.status}</span> : 'Not allocated'}</td>
                  <td>{!subscription.allocation && event.status === 'DRAFT' ?
                    <button className="button secondary small-button" disabled={saving} onClick={() => setAllocationFor(subscription)}>Allocate</button> :
                    subscription.allocation?.status === 'DRAFT' && event.status === 'DRAFT' ?
                    <span className="capital-row-actions"><button className="button secondary small-button" disabled={saving} onClick={() => setAllocationFor(subscription)}>Edit</button><button className="button secondary small-button" disabled={saving} onClick={() => void approveAllocation(subscription.allocation!.id)}>Approve</button></span> :
                    '—'}</td>
                </tr>)}
              </tbody></table></div>}
          </div>
        </section>;
      })}</div>}

    <div className="legal-note"><strong>Corporate-record boundary</strong><span>Subscriptions and allocations in this laboratory are operational workflow records. They do not constitute a capital increase, prove payment of share capital, replace the Spanish Libro Registro de Socios or public deeds, or establish legal ownership. For a Spanish S.L., the nominal amount of assumed participaciones must be fully paid; this increment does not model partial payment of nominal capital. No token minting is performed.</span></div>

    {showSubscription && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowSubscription(false); }}><div className="modal">
      <div className="modal-header"><div><div className="eyebrow">CAPITAL OPERATIONS</div><h2>Record subscription</h2><p>Register an investor's requested units for a draft capital event.</p></div><button className="close-button" onClick={() => setShowSubscription(false)}>×</button></div>
      <form onSubmit={createSubscription}><div className="form-grid">
        <label className="full-width">Capital event<select name="eventId" required defaultValue=""><option value="" disabled>Select a draft event</option>{events.filter(event => event.status === 'DRAFT').map(event => <option key={event.id} value={event.id}>{event.spv.code} · {event.spv.name} · {event.eventType}</option>)}</select></label>
        <label className="full-width">Investor<select name="investorId" required defaultValue=""><option value="" disabled>Select investor</option>{investors.map(investor => <option key={investor.id} value={investor.id}>{investor.reference} · {investor.investorType}</option>)}</select></label>
        <label>Requested units<input name="requestedUnits" type="number" min="1" step="1" required /></label>
      </div><div className="form-note">Subscriptions may exceed event capacity. Final approved allocations are constrained by the legally created units recorded for the event.</div>
      <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowSubscription(false)}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Record subscription'}</button></div></form>
    </div></div>}

    {allocationFor && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setAllocationFor(null); }}><div className="modal">
      <div className="modal-header"><div><div className="eyebrow">CAPITAL ALLOCATION</div><h2>Allocate units</h2><p>Investor {allocationFor.investor.reference} · Requested {units(allocationFor.requestedUnits)} units.</p></div><button className="close-button" onClick={() => setAllocationFor(null)}>×</button></div>
      <form onSubmit={createAllocation}><div className="form-grid"><label>Allocated units<input name="allocatedUnits" type="number" min="1" max={allocationFor.requestedUnits} step="1" defaultValue={allocationFor.allocation?.allocatedUnits ?? allocationFor.requestedUnits} required /></label></div>
      <div className="form-note">The allocation is first saved as DRAFT. A separate approval checks that aggregate approved allocations do not exceed event capacity.</div>
      <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setAllocationFor(null)}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : allocationFor.allocation ? 'Update allocation' : 'Create allocation'}</button></div></form>
    </div></div>}
  </section>;
}
