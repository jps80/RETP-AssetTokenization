import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Claim = { id: string; topic: number; issuerAddress: string; status: string; validFrom?: string | null; validUntil?: string | null };
type Identity = { id: string; chainId: number; identityAddress: string; status: string; claims: Claim[] };
type Wallet = { id: string; chainId: number; address: string; status: string };
type Investor = { id: string; reference: string; investorType: string; status: string; createdAt: string; wallets: Wallet[]; identities: Identity[] };
type Eligibility = { chainId: number; blockNumber: string; walletAddress: string; identityRegistry: string; identityAddress: string; registered: boolean; isVerified: boolean };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try { const body = await response.json(); message = Array.isArray(body.message) ? body.message.join(', ') : body.message ?? message; } catch { /* non-JSON response */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}
const short = (value: string) => `${value.slice(0, 8)}…${value.slice(-6)}`;

export default function InvestorsPage() {
  const [investors, setInvestors] = useState<Investor[]>([]);
  const [eligibility, setEligibility] = useState<Record<string, Eligibility | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [walletFor, setWalletFor] = useState<Investor | null>(null);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await request<Investor[]>('/api/investors');
      setInvestors(data);
      const wallets = data.flatMap(investor => investor.wallets.map(wallet => wallet.address));
      const checks = await Promise.all(wallets.map(async address => {
        try { return [address, await request<Eligibility>(`/api/blockchain/identity/${address}`)] as const; }
        catch { return [address, null] as const; }
      }));
      setEligibility(Object.fromEntries(checks));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load investors'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function createInvestor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    setSaving(true); setError('');
    try {
      await request<Investor>('/api/investors', { method: 'POST', body: JSON.stringify({ reference: form.get('reference'), investorType: form.get('investorType') }) });
      setShowCreate(false); setNotice('Investor record created.'); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to create investor'); }
    finally { setSaving(false); }
  }

  async function addWallet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!walletFor) return;
    const form = new FormData(event.currentTarget);
    setSaving(true); setError('');
    try {
      await request<Wallet>(`/api/investors/${walletFor.id}/wallets`, { method: 'POST', body: JSON.stringify({ chainId: Number(form.get('chainId')), address: form.get('address') }) });
      setWalletFor(null); setNotice('Wallet association created with PENDING status.'); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to associate wallet'); }
    finally { setSaving(false); }
  }

  return <section className="investor-workspace">
    <div className="page-heading"><div><div className="eyebrow">ASSET OPERATIONS</div><h1>Investor management</h1><p>Maintain investor references, wallet associations and read-only ONCHAINID eligibility.</p></div><button className="button primary" onClick={() => setShowCreate(true)}>＋ Add investor</button></div>
    <div className="investor-summary">
      <div className="investor-summary-card"><span>Investor records</span><strong>{loading ? '—' : investors.length}</strong><small>Operational database</small></div>
      <div className="investor-summary-card"><span>Wallet associations</span><strong>{loading ? '—' : investors.reduce((n, item) => n + item.wallets.length, 0)}</strong><small>Across registered investors</small></div>
      <div className="investor-summary-card"><span>Verified wallets</span><strong>{loading ? '—' : Object.values(eligibility).filter(item => item?.isVerified).length}</strong><small>Identity Registry read result</small></div>
    </div>
    {error && <div className="inline-alert error">{error}</div>}
    {notice && <div className="inline-alert success">{notice}<button onClick={() => setNotice('')}>×</button></div>}
    <section className="panel investor-panel">
      <div className="panel-heading"><div><h2>Investor register</h2><p>Investor master records and linked blockchain identities</p></div><button className="button secondary" onClick={() => void refresh()}>↻ Refresh</button></div>
      {loading ? <div className="empty-state">Loading investor records…</div> : investors.length === 0 ? <div className="empty-state"><div className="empty-icon">♙</div><strong>No investors registered</strong><span>Create an investor reference to begin wallet and identity onboarding.</span><button className="button primary" onClick={() => setShowCreate(true)}>Add first investor</button></div> :
        <div className="investor-list">{investors.map(investor => <article className="investor-record" key={investor.id}>
          <div className="investor-record-head"><div><strong>{investor.reference}</strong><span>{investor.investorType.replace('_', ' ')} · Created {new Date(investor.createdAt).toLocaleDateString('en-GB')}</span></div><div className="investor-head-actions"><span className="status-pill">{investor.status}</span><button className="button secondary small-button" onClick={() => setWalletFor(investor)}>＋ Add wallet</button></div></div>
          <div className="wallet-list">{investor.wallets.length === 0 ? <div className="wallet-empty">No wallet associated.</div> : investor.wallets.map(wallet => {
            const check = eligibility[wallet.address];
            return <div className="wallet-row" key={wallet.id}>
              <div className="wallet-address"><strong>{short(wallet.address)}</strong><span>Chain ID {wallet.chainId} · {wallet.status}</span></div>
              <div className="eligibility-state"><span className={check?.isVerified ? 'verification-dot verified' : 'verification-dot'} />{check ? (check.isVerified ? 'Verified on-chain' : check.registered ? 'Registered · not verified' : 'Not registered') : 'On-chain status unavailable'}</div>
              <div className="wallet-identity">{check?.identityAddress && check.identityAddress !== '0x0000000000000000000000000000000000000000' ? short(check.identityAddress) : 'No ONCHAINID'}</div>
            </div>;
          })}</div>
          {investor.identities.length > 0 && <div className="identity-metadata">{investor.identities.length} persisted ONCHAINID record(s) · {investor.identities.reduce((n, identity) => n + identity.claims.length, 0)} claim metadata record(s)</div>}
        </article>)}</div>}
    </section>
    <div className="legal-note"><strong>Identity boundary</strong><span>Investor references and wallet associations are operational records, not proof of legal identity, beneficial ownership or KYC completion. ONCHAINID eligibility is read from the ERC-3643 Identity Registry at the current local chain state. Claim rows in PostgreSQL are metadata only; they do not prove cryptographic claim validity.</span></div>

    {showCreate && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}><div className="modal">
      <div className="modal-header"><div><div className="eyebrow">INVESTOR ONBOARDING</div><h2>Create investor</h2><p>Create a synthetic operational investor reference.</p></div><button className="close-button" onClick={() => setShowCreate(false)}>×</button></div>
      <form onSubmit={createInvestor}><div className="form-grid"><label>Investor reference<input name="reference" placeholder="INV-0001" pattern="[A-Z0-9][A-Z0-9_-]{2,63}" required /></label><label>Investor type<select name="investorType" defaultValue="INDIVIDUAL"><option value="INDIVIDUAL">Individual</option><option value="LEGAL_ENTITY">Legal entity</option></select></label></div><div className="form-note">Do not enter personal data, identity documents or real KYC information in this laboratory increment.</div><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowCreate(false)}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Creating…' : 'Create investor'}</button></div></form>
    </div></div>}
    {walletFor && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setWalletFor(null); }}><div className="modal">
      <div className="modal-header"><div><div className="eyebrow">WALLET ASSOCIATION</div><h2>Add wallet</h2><p>Associate an EVM address with {walletFor.reference}.</p></div><button className="close-button" onClick={() => setWalletFor(null)}>×</button></div>
      <form onSubmit={addWallet}><div className="form-grid"><label className="full-width">Wallet address<input name="address" placeholder="0x…" pattern="0x[a-fA-F0-9]{40}" required /></label><label>Chain ID<input name="chainId" type="number" min="1" defaultValue="31337" required /></label></div><div className="form-note">The association is created as PENDING. This action does not sign a message, prove wallet control or change the on-chain Identity Registry.</div><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setWalletFor(null)}>Cancel</button><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Associate wallet'}</button></div></form>
    </div></div>}
  </section>;
}
