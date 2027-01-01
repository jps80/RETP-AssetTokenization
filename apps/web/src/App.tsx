import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import InvestorsPage from './InvestorsPage';
import CapitalPage from './CapitalPage';

type Spv = {
  id: string;
  code: string;
  name: string;
  jurisdiction: string;
  legalForm: string;
  status: string;
  createdAt: string;
  capitalStructure?: {
    currency: string;
    classes: Array<{ code: string; name: string; nominalValue: string }>;
  } | null;
  capitalEvents?: Array<{ legallyCreatedUnits: string; status: string }>;
};

type BlockchainStatus = {
  connected?: boolean;
  chainId?: number;
  expectedChainId?: number;
  chainIdMatches?: boolean;
  blockNumber?: string | number;
  error?: string;
  message?: string;
};

type TokenSnapshot = {
  chainId: number;
  blockNumber: string;
  token: {
    address: string;
    name: string;
    symbol: string;
    decimals: number;
    totalSupply: string;
    paused: boolean;
    identityRegistry: string;
    compliance: string;
  };
};

type View = 'overview' | 'spvs' | 'investors' | 'capital' | 'identity' | 'token' | 'operations';

type NavigationItem = {
  id: View;
  label: string;
  icon: string;
};

type NavigationGroup = {
  title: string;
  items: NavigationItem[];
};

const navGroups: NavigationGroup[] = [
  { title: 'WORKSPACE', items: [{ id: 'overview', label: 'Overview', icon: '◫' }] },
  { title: 'ASSET OPERATIONS', items: [
    { id: 'spvs', label: 'SPV management', icon: '▦' },
    { id: 'investors', label: 'Investors', icon: '♙' },
    { id: 'capital', label: 'Capital management', icon: '◈' },
  ] },
  { title: 'DIGITAL ASSETS', items: [
    { id: 'identity', label: 'Identity & compliance', icon: '◇' },
    { id: 'token', label: 'Token infrastructure', icon: '⬡' },
    { id: 'operations', label: 'Operations', icon: '⇄' },
  ] },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      message = Array.isArray(body.message) ? body.message.join(', ') : body.message ?? message;
    } catch { /* response may not be JSON */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

const money = (value: string | number, currency = 'EUR') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value));

const shortAddress = (value?: string) => value ? `${value.slice(0, 7)}…${value.slice(-5)}` : 'Not configured';

function App() {
  const [view, setView] = useState<View>('overview');
  const [spvs, setSpvs] = useState<Spv[]>([]);
  const [chain, setChain] = useState<BlockchainStatus | null>(null);
  const [token, setToken] = useState<TokenSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiAvailable, setApiAvailable] = useState(false);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      api<Spv[]>('/api/spvs'),
      api<BlockchainStatus>('/api/blockchain/status'),
      api<TokenSnapshot>('/api/blockchain/token'),
    ]);
    setApiAvailable(results.some(result => result.status === 'fulfilled'));
    if (results[0].status === 'fulfilled') setSpvs(results[0].value);
    else setError(`SPV service: ${results[0].reason instanceof Error ? results[0].reason.message : 'unavailable'}`);
    setChain(results[1].status === 'fulfilled' ? results[1].value : null);
    setToken(results[2].status === 'fulfilled' ? results[2].value : null);
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const totalUnits = useMemo(() => spvs.reduce((sum, item) =>
    sum + (item.capitalEvents ?? []).reduce((n, event) => n + Number(event.legallyCreatedUnits), 0), 0), [spvs]);

  async function createSpv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    if (!payload.effectiveDate) delete payload.effectiveDate;
    setSaving(true);
    setError('');
    try {
      await api<Spv>('/api/spvs', { method: 'POST', body: JSON.stringify(payload) });
      setShowCreate(false);
      setNotice('SPV created successfully.');
      await refresh();
      setView('spvs');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to create SPV');
    } finally { setSaving(false); }
  }

  const activeLabel = navGroups.flatMap(group => group.items).find(item => item.id === view)?.label ?? 'Overview';
  const networkOk = chain?.connected === true && chain.chainIdMatches !== false;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">R</div>
          <div><strong>RETP</strong><span>ASSET OPERATIONS</span></div>
        </div>
        <div className="workspace-switch"><span className="workspace-dot" /> RETP · Local workspace <span className="chevron">⌄</span></div>
        <nav>
          {navGroups.map(group => <div className="nav-group" key={group.title}>
            <div className="nav-heading">{group.title}</div>
            {group.items.map(item => <button key={item.id} className={view === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setView(item.id as View)}>
              <span className="nav-icon">{item.icon}</span><span>{item.label}</span>
              {!['overview', 'spvs', 'investors', 'capital'].includes(item.id) && <span className="nav-soon">SOON</span>}
            </button>)}
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="environment-card"><div className="env-line"><span className="pulse" /> LOCAL ENVIRONMENT</div><div className="env-detail">Anvil · Chain 31337</div><div className="env-detail muted">Development network</div></div>
          <div className="user-row"><div className="avatar">AD</div><div><strong>Platform administrator</strong><span>Local operator</span></div><span className="more">···</span></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>RETP</span><b>/</b><strong>{activeLabel}</strong></div>
          <div className="top-actions">
            <div className={networkOk ? 'connection connected' : 'connection disconnected'}><span />{networkOk ? 'Blockchain connected' : 'Blockchain unavailable'}</div>
            <span className="network-chip">LOCAL · 31337</span>
            <button className="icon-button" title="Refresh data" onClick={() => void refresh()}>↻</button>
          </div>
        </header>

        <div className="page-content">
          {view === 'overview' && <Overview spvs={spvs} chain={chain} token={token} loading={loading} apiAvailable={apiAvailable} totalUnits={totalUnits} onNavigate={setView} onCreate={() => setShowCreate(true)} />}
          {view === 'spvs' && <SpvPage spvs={spvs} loading={loading} onCreate={() => setShowCreate(true)} />}
          {view === 'investors' && <InvestorsPage />}
          {view === 'capital' && <CapitalPage />}
          {!['overview', 'spvs', 'investors', 'capital'].includes(view) && <ComingSoon title={activeLabel} />}
          {error && <div className="alert error"><strong>Service error</strong><span>{error}</span><button onClick={() => setError('')}>×</button></div>}
          {notice && <div className="alert success"><span>{notice}</span><button onClick={() => setNotice('')}>×</button></div>}
        </div>
        <footer><span>RETP · Real Estate Tokenization Platform</span><span>Laboratory build 0.1 <i>•</i> Not for production use</span></footer>
      </main>

      {showCreate && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setShowCreate(false); }}>
        <div className="modal">
          <div className="modal-header"><div><div className="eyebrow">ASSET SETUP</div><h2>Create SPV</h2><p>Register a legal vehicle and its initial capital structure.</p></div><button className="close-button" onClick={() => setShowCreate(false)}>×</button></div>
          <form onSubmit={createSpv}>
            <div className="form-grid">
              <label>SPV code<input name="code" placeholder="RETP-ES-001" pattern="[A-Z0-9][A-Z0-9_-]{2,31}" required /></label>
              <label>Legal name<input name="name" placeholder="Residential Asset Madrid, S.L." maxLength={160} required /></label>
              <label>Jurisdiction<select name="jurisdiction" defaultValue="ES"><option value="ES">Spain (ES)</option></select></label>
              <label>Legal form<select name="legalForm" defaultValue="SL"><option value="SL">Sociedad Limitada (SL)</option></select></label>
              <div className="form-divider">INITIAL CAPITAL CLASS</div>
              <label>Class code<input name="capitalClassCode" defaultValue="ORD" required /></label>
              <label>Class name<input name="capitalClassName" defaultValue="Ordinary shares" required /></label>
              <label>Nominal value (€)<input name="nominalValue" type="number" min="0.01" step="0.01" defaultValue="50.00" required /></label>
              <label>Legally created units<input name="legallyCreatedUnits" type="number" min="1" step="1" defaultValue="14000" required /></label>
              <label className="full-width">Effective date<input name="effectiveDate" type="date" /></label>
            </div>
            <div className="form-note"><span>ⓘ</span> This creates the SPV, one capital class and an initial capital event in the RETP database. It does not create legal rights or mint tokens.</div>
            <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="button primary" disabled={saving}>{saving ? 'Creating…' : 'Create SPV'}</button></div>
          </form>
        </div>
      </div>}
    </div>
  );
}

function Overview({ spvs, chain, token, loading, apiAvailable, totalUnits, onNavigate, onCreate }: {
  spvs: Spv[]; chain: BlockchainStatus | null; token: TokenSnapshot | null; loading: boolean; apiAvailable: boolean; totalUnits: number;
  onNavigate: (view: View) => void; onCreate: () => void;
}) {
  const online = chain?.connected === true && chain.chainIdMatches !== false;
  return <>
    <div className="page-heading"><div><div className="eyebrow">PLATFORM OVERVIEW</div><h1>Good afternoon</h1><p>Monitor your asset vehicles, capital structure and digital asset infrastructure.</p></div><button className="button primary" onClick={onCreate}><span>＋</span> Create SPV</button></div>
    <div className="section-title"><div><h2>Portfolio snapshot</h2><p>Live operational data from the RETP API</p></div><span className="updated-label">{loading ? 'Updating…' : '● DATA REFRESHED'}</span></div>
    <div className="metric-grid">
      <Metric label="Registered SPVs" value={loading ? '—' : String(spvs.length)} note="Legal vehicle records" icon="▦" />
      <Metric label="Created capital units" value={loading ? '—' : totalUnits.toLocaleString('en-GB')} note="Initial capital events" icon="◈" />
      <Metric label="Blockchain network" value={online ? 'Connected' : 'Offline'} note={chain?.chainId ? `Chain ID ${chain.chainId}` : 'RPC connection unavailable'} icon="⬡" status={online ? 'good' : 'bad'} />
      <Metric label="Token supply" value={token ? (Number(token.token.totalSupply) / (10 ** token.token.decimals)).toLocaleString('en-GB', { maximumFractionDigits: 4 }) : '—'} note={token ? `${token.token.symbol} · ${token.token.paused ? 'Paused' : 'Unpaused'}` : 'Token snapshot unavailable'} icon="◉" />
    </div>
    <div className="content-grid">
      <section className="panel portfolio-panel">
        <div className="panel-heading"><div><h2>Asset vehicles</h2><p>SPVs registered in the platform</p></div><button className="text-button" onClick={() => onNavigate('spvs')}>View all <span>→</span></button></div>
        {loading ? <div className="empty-state">Loading SPV records…</div> : spvs.length === 0 ? <div className="empty-state"><div className="empty-icon">▦</div><strong>No SPVs registered yet</strong><span>Create your first vehicle to start modelling its capital structure.</span><button className="button secondary" onClick={onCreate}>Create first SPV</button></div> :
          <div className="table-wrap"><table><thead><tr><th>VEHICLE</th><th>JURISDICTION</th><th>CAPITAL UNITS</th><th>STATUS</th></tr></thead><tbody>{spvs.slice(0, 5).map(spv => <tr key={spv.id} onClick={() => onNavigate('spvs')}><td><strong>{spv.name}</strong><span>{spv.code}</span></td><td>{spv.jurisdiction} · {spv.legalForm}</td><td>{(spv.capitalEvents ?? []).reduce((n, e) => n + Number(e.legallyCreatedUnits), 0).toLocaleString('en-GB')}</td><td><span className="status-pill">{spv.status}</span></td></tr>)}</tbody></table></div>}
      </section>
      <section className="panel infrastructure-panel">
        <div className="panel-heading"><div><h2>Infrastructure status</h2><p>Local development stack</p></div><span className="live-tag">LIVE</span></div>
        <InfraRow label="NestJS API" detail="localhost:3000" state={apiAvailable ? "Operational" : "Unavailable"} good={apiAvailable} />
        <InfraRow label="Anvil RPC" detail="127.0.0.1:8545" state={online ? 'Connected' : 'Unavailable'} good={online} />
        <InfraRow label="ERC-3643 token" detail={shortAddress(token?.token.address)} state={token ? (token.token.paused ? 'Paused' : 'Active') : 'Unavailable'} good={!!token} />
        <InfraRow label="Identity Registry" detail={shortAddress(token?.token.identityRegistry)} state={token ? 'Deployed' : 'Unavailable'} good={!!token} />
        <div className="infra-foot">Latest block <strong>{chain?.blockNumber ?? token?.blockNumber ?? '—'}</strong></div>
      </section>
    </div>
    <section className="panel workflow-panel">
      <div className="panel-heading"><div><h2>Platform domains</h2><p>Functional areas and implementation status</p></div></div>
      <div className="domain-grid">
        <Domain icon="▦" title="SPV management" description="Legal vehicle registry and capital setup" status="Available" onClick={() => onNavigate('spvs')} />
        <Domain icon="♙" title="Investor management" description="Investor profiles, wallets and relationships" status="In development" />
        <Domain icon="◈" title="Capital management" description="Subscriptions, allocations and approvals" status="Available" onClick={() => onNavigate('capital')} />
        <Domain icon="◇" title="Identity & compliance" description="ONCHAINID identities and claims" status="In development" />
      </div>
    </section>
  </>;
}

function SpvPage({ spvs, loading, onCreate }: { spvs: Spv[]; loading: boolean; onCreate: () => void }) {
  return <>
    <div className="page-heading"><div><div className="eyebrow">ASSET OPERATIONS</div><h1>SPV management</h1><p>Manage legal vehicles and their initial capital structures.</p></div><button className="button primary" onClick={onCreate}>＋ Create SPV</button></div>
    <section className="panel">
      <div className="panel-heading"><div><h2>Registered vehicles</h2><p>{spvs.length} vehicle{spvs.length === 1 ? '' : 's'} in the operational database</p></div><span className="count-chip">{spvs.length} TOTAL</span></div>
      {loading ? <div className="empty-state">Loading SPV records…</div> : spvs.length === 0 ? <div className="empty-state"><div className="empty-icon">▦</div><strong>No SPVs registered</strong><span>Start by registering a legal vehicle and its initial capital class.</span><button className="button primary" onClick={onCreate}>Create SPV</button></div> :
        <div className="table-wrap"><table><thead><tr><th>VEHICLE</th><th>LEGAL FORM</th><th>CAPITAL CLASS</th><th>NOMINAL VALUE</th><th>CREATED UNITS</th><th>STATUS</th></tr></thead><tbody>{spvs.map(spv => { const cls = spv.capitalStructure?.classes?.[0]; const units = (spv.capitalEvents ?? []).reduce((n, e) => n + Number(e.legallyCreatedUnits), 0); return <tr key={spv.id}><td><strong>{spv.name}</strong><span>{spv.code}</span></td><td>{spv.jurisdiction} · {spv.legalForm}</td><td>{cls?.name ?? '—'} <span>{cls?.code ?? ''}</span></td><td>{cls ? money(cls.nominalValue) : '—'}</td><td>{units.toLocaleString('en-GB')}</td><td><span className="status-pill">{spv.status}</span></td></tr>; })}</tbody></table></div>}
    </section>
    <div className="legal-note"><strong>Legal-record boundary</strong><span>The SPV and capital-event records in this laboratory are operational data. They do not replace the Spanish corporate shareholder register, public deeds or other legally required evidence. ERC-3643 balances are not the source of legal ownership.</span></div>
  </>;
}

function Metric({ label, value, note, icon, status }: { label: string; value: string; note: string; icon: string; status?: string }) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className={status ? `metric-icon ${status}` : 'metric-icon'}>{icon}</div></div><div className="metric-value">{value}</div><div className="metric-note">{note}</div></div>;
}
function InfraRow({ label, detail, state, good }: { label: string; detail: string; state: string; good: boolean }) {
  return <div className="infra-row"><div><strong>{label}</strong><span>{detail}</span></div><span className={good ? 'infra-state good' : 'infra-state bad'}><i />{state}</span></div>;
}
function Domain({ icon, title, description, status, onClick }: { icon: string; title: string; description: string; status: string; onClick?: () => void }) {
  return <button className={onClick ? 'domain-card clickable' : 'domain-card'} onClick={onClick} disabled={!onClick}><div className="domain-icon">{icon}</div><div className="domain-copy"><strong>{title}</strong><span>{description}</span></div><span className={status === 'Available' ? 'domain-status available' : 'domain-status'}>{status}</span></button>;
}
function ComingSoon({ title }: { title: string }) {
  return <div className="coming-soon"><div className="coming-icon">◇</div><div className="eyebrow">FUNCTIONAL DOMAIN</div><h1>{title}</h1><p>This area is included in the application navigation and will be implemented as an end-to-end functional increment.</p><span className="status-pill">NOT YET IMPLEMENTED</span></div>;
}

export default App;