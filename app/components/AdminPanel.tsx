'use client';

import { useCallback, useEffect, useState } from 'react';

interface ConnectionRow {
  id: string;
  name: string;
  hotelCode?: string;
  staffCode?: string;
  status: string;
  createdAt: string;
  enrollment: { expiresAt: string; usedAt?: string | null };
  devices?: Array<Record<string, unknown>>;
  health?: { online?: boolean; last_heartbeat?: string | null; devices_active?: number };
  guest_base_url?: string;
  active_clients?: Array<Record<string, unknown>>;
}

interface DomainRow {
  hostname: string;
  connectionId: string;
  type: string;
  status: string;
  verificationToken: string;
  dnsRecords: Array<{ type: string; name: string; value: string }>;
  lastError?: string;
}

interface AuditRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  target?: string;
}

interface SetupStatus {
  setup_required: boolean;
  env_managed: boolean;
  two_factor_enabled: boolean;
  email?: string | null;
}

interface SecurityStatus {
  email: string;
  two_factor_enabled: boolean;
  env_managed: boolean;
}

interface TotpSetup {
  secret: string;
  otpauth: string;
  qr_data_url: string;
}

export default function AdminPanel() {
  const [session, setSession] = useState<{ email: string; role: string } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [security, setSecurity] = useState<SecurityStatus | null>(null);
  const [totpSetup, setTotpSetup] = useState<TotpSetup | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [connections, setConnections] = useState<ConnectionRow[]>([]);
  const [domains, setDomains] = useState<DomainRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [domainConnection, setDomainConnection] = useState('');
  const [domainHost, setDomainHost] = useState('');
  const [domainType, setDomainType] = useState('guest');
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthCode, setReauthCode] = useState('');
  const [reauthToken, setReauthToken] = useState('');
  const [secretOnce, setSecretOnce] = useState('');
  const [tab, setTab] = useState<'connections' | 'domains' | 'audit' | 'security'>('connections');

  const refresh = useCallback(async () => {
    try {
      const [cRes, dRes, aRes] = await Promise.all([
        fetch('/api/admin/connections'),
        fetch('/api/admin/domains'),
        fetch('/api/admin/audit')
      ]);
      if (cRes.status === 401) { setSession(null); return; }
      const cBody = await cRes.json() as { connections?: ConnectionRow[] };
      const dBody = await dRes.json() as { domains?: DomainRow[] };
      const aBody = await aRes.json() as { audit?: AuditRow[] };
      setConnections(cBody.connections || []);
      setDomains(dBody.domains || []);
      setAudit(aBody.audit || []);
      if (!domainConnection && cBody.connections && cBody.connections.length) setDomainConnection(cBody.connections[0].id);
    } catch {
      setError('Could not load cloud administration data.');
    }
  }, [domainConnection]);

  const loadSecurity = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/security');
      if (!res.ok) return;
      const body = await res.json() as { success?: boolean; email?: string; two_factor_enabled?: boolean; env_managed?: boolean };
      if (!body.success) return;
      setSecurity({
        email: String(body.email || ''),
        two_factor_enabled: Boolean(body.two_factor_enabled),
        env_managed: Boolean(body.env_managed)
      });
    } catch { /* non-blocking */ }
  }, []);

  useEffect(() => {
    if (session) refresh();
  }, [refresh, session]);

  useEffect(() => {
    if (session) return;
    let cancelled = false;
    fetch('/api/admin/setup')
      .then((res) => res.json() as Promise<Record<string, unknown>>)
      .then((body) => {
        if (cancelled) return;
        setSetupStatus({
          setup_required: Boolean(body.setup_required),
          env_managed: Boolean(body.env_managed),
          two_factor_enabled: Boolean(body.two_factor_enabled),
          email: body.email ? String(body.email) : null
        });
      })
      .catch(() => {
        if (!cancelled) setSetupStatus({ setup_required: false, env_managed: false, two_factor_enabled: false, email: null });
      });
    return () => { cancelled = true; };
  }, [session]);

  useEffect(() => {
    if (session) {
      loadSecurity();
    } else {
      setSecurity(null);
      setTotpSetup(null);
      setTotpCode('');
    }
  }, [loadSecurity, session]);

  async function createAdmin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (setupPassword !== setupConfirm) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: setupEmail, password: setupPassword })
      });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Could not create the administrator account.'));
      const createdEmail = setupEmail.trim().toLowerCase();
      setSession(body.session as { email: string; role: string });
      setSetupStatus({ setup_required: false, env_managed: false, two_factor_enabled: false, email: createdEmail });
      setSetupEmail('');
      setSetupPassword('');
      setSetupConfirm('');
      setTab('security');
      setNotice('Cloud admin account created. Now add two-factor authentication with your phone.');
      setBusy(false);
      await startTotpSetup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the administrator account.');
      setBusy(false);
    }
  }

  async function startTotpSetup() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/2fa/setup', { method: 'POST' });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Could not start two-factor setup.'));
      setTotpSetup({
        secret: String(body.secret || ''),
        otpauth: String(body.otpauth || ''),
        qr_data_url: String(body.qr_data_url || '')
      });
      setTotpCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start two-factor setup.');
    } finally {
      setBusy(false);
    }
  }

  async function enableTotp() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/2fa/enable', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: totpCode })
      });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Could not turn on two-factor authentication.'));
      setTotpSetup(null);
      setTotpCode('');
      setNotice('Two-factor authentication is ON. Next sign-in will ask for the 6-digit code from your app.');
      await loadSecurity();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not turn on two-factor authentication.');
    } finally {
      setBusy(false);
    }
  }

  async function loginStep(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, string> = { email, password };
      if (challenge) { payload.code = code; payload.challenge = challenge; }
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Sign-in failed.'));
      if (body.mfa_required) {
        setChallenge(String(body.challenge || ''));
        setNotice('Enter the 6-digit code from your authenticator app.');
        return;
      }
      setSession(body.session as { email: string; role: string });
      setPassword('');
      setCode('');
      setChallenge('');
      setNotice('');
      setTab('connections');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function unlockSensitive() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/reauth', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: reauthPassword, code: reauthCode })
      });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Confirmation failed.'));
      setReauthToken(String(body.reauth_token || ''));
      setReauthPassword('');
      setReauthCode('');
      setNotice('Sensitive actions are unlocked for 10 minutes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function adminAction(url: string, method: string, payload?: Record<string, unknown>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(url, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(reauthToken ? { 'x-nxp-reauth': reauthToken } : {})
        },
        body: payload ? JSON.stringify(payload) : undefined
      });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Action failed.'));
      if (body.enrollment_secret) setSecretOnce(String(body.enrollment_secret));
      if (body.device_secret) setSecretOnce(String(body.device_secret));
      if (res.status !== 200 || payload?.action === 'rotate_enrollment') setReauthToken('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    setSession(null);
    setConnections([]);
    setDomains([]);
    setAudit([]);
    setReauthToken('');
  }

  if (!session) {
    if (!setupStatus) {
      return (
        <main className="wrap" style={{ maxWidth: 460 }}>
          <div className="card" style={{ marginTop: 40 }}>
            <div className="pill">Nexuzy Lab · Cloud administration</div>
            <h2>Nexuzy PMS Cloud admin</h2>
            <p className="muted">Checking cloud setup...</p>
          </div>
          <div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div>
        </main>
      );
    }
    if (setupStatus.setup_required) {
      return (
        <main className="wrap" style={{ maxWidth: 460 }}>
          <div className="card" style={{ marginTop: 40 }}>
            <div className="pill">Nexuzy Lab · One-time cloud setup</div>
            <h2>Create your cloud admin account</h2>
            <p className="muted">Create the one cloud administrator account for this cloud panel. Hotel staff do not need cloud accounts: they sign in to the staff portal with their own Nexuzy PMS username and password.</p>
            {error ? <div className="error" style={{ marginBottom: 10 }}>{error}</div> : null}
            <form onSubmit={createAdmin}>
              <div className="field"><label>Administrator email</label><input type="email" value={setupEmail} onChange={(e) => setSetupEmail(e.target.value)} required autoComplete="email" /></div>
              <div className="field"><label>Password (at least 10 characters)</label><input type="password" value={setupPassword} onChange={(e) => setSetupPassword(e.target.value)} minLength={10} required autoComplete="new-password" /></div>
              <div className="field"><label>Confirm password</label><input type="password" value={setupConfirm} onChange={(e) => setSetupConfirm(e.target.value)} minLength={10} required autoComplete="new-password" /></div>
              <button type="submit" className="primary" disabled={busy}>{busy ? 'Creating...' : 'Create admin account'}</button>
            </form>
            <p className="muted" style={{ marginTop: 12 }}>Next, a QR code appears. Scan it with Google Authenticator, Microsoft Authenticator or Authy to turn on two-factor authentication.</p>
          </div>
          <div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div>
        </main>
      );
    }
    return (
      <main className="wrap" style={{ maxWidth: 460 }}>
        <div className="card" style={{ marginTop: 40 }}>
          <div className="pill">Nexuzy Lab · Infrastructure administration</div>
          <h2>Nexuzy PMS Cloud admin</h2>
          <p className="muted">Sign in with the cloud administrator account. Two-factor code is asked only when 2FA is turned on.</p>
          {error ? <div className="error" style={{ marginBottom: 10 }}>{error}</div> : null}
          {notice ? <div className="okbox" style={{ marginBottom: 10 }}>{notice}</div> : null}
          <form onSubmit={loginStep}>
            <div className="field"><label>Administrator email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={Boolean(challenge)} /></div>
            <div className="field"><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={Boolean(challenge)} /></div>
            {challenge ? (
              <div className="field"><label>Authenticator code</label><input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} required /></div>
            ) : null}
            <button type="submit" className="gold" disabled={busy}>{challenge ? 'Verify code' : 'Sign in'}</button>
            {challenge ? <button type="button" style={{ marginLeft: 8 }} onClick={() => { setChallenge(''); setCode(''); setNotice(''); }}>Start again</button> : null}
          </form>
        </div>
        <div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div>
      </main>
    );
  }

  return (
    <main className="wrap">
      <div className="topbar" style={{ margin: '-18px -18px 16px', borderRadius: 0 }}>
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Nexuzy PMS" className="logo" />
          <div className="muted">Nexuzy PMS Cloud · {session.email} · {session.role}</div>
        </div>
        <button type="button" onClick={logout}>Sign out</button>
      </div>

      {error ? <div className="error" style={{ marginBottom: 10 }}>{error}</div> : null}
      {notice ? <div className="okbox" style={{ marginBottom: 10 }}>{notice}</div> : null}
      {secretOnce ? (
        <div className="okbox" style={{ marginBottom: 10 }}>
          <strong>Copy this secret now. It is shown once and cannot be read again.</strong>
          <div className="mono" style={{ marginTop: 6 }}>{secretOnce}</div>
          <button type="button" style={{ marginTop: 8 }} onClick={() => setSecretOnce('')}>Hide secret</button>
        </div>
      ) : null}

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Confirm sensitive actions</h3>
        <p className="muted">Create, rotate and revoke actions need your password{security?.two_factor_enabled !== false ? ' and authenticator code' : ''}. Unlock lasts 10 minutes.</p>
        <div className="row">
          <div style={{ flex: '1 1 180px' }}><label>Password</label><input type="password" value={reauthPassword} onChange={(e) => setReauthPassword(e.target.value)} /></div>
          {security?.two_factor_enabled !== false ? (
            <div style={{ flex: '1 1 160px' }}><label>Authenticator code</label><input value={reauthCode} onChange={(e) => setReauthCode(e.target.value)} maxLength={6} inputMode="numeric" /></div>
          ) : null}
          <button type="button" className="gold" style={{ marginTop: 18 }} disabled={busy} onClick={unlockSensitive}>{reauthToken ? 'Unlocked again' : 'Unlock'}</button>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={tab === 'connections' ? 'on' : ''} onClick={() => setTab('connections')}>Connections ({connections.length})</button>
        <button type="button" className={tab === 'domains' ? 'on' : ''} onClick={() => setTab('domains')}>Custom domains ({domains.length})</button>
        <button type="button" className={tab === 'audit' ? 'on' : ''} onClick={() => setTab('audit')}>Audit ({audit.length})</button>
        <button type="button" className={tab === 'security' ? 'on' : ''} onClick={() => { setTab('security'); loadSecurity(); }}>Security &amp; 2FA</button>
        <button type="button" onClick={refresh}>Refresh</button>
      </div>

      {tab === 'connections' ? (
        <>
          <div className="card" style={{ marginBottom: 14 }}>
            <h3>Create hotel connection</h3>
            <div className="row">
              <div style={{ flex: '2 1 240px' }}><label>Hotel name</label><input value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
              <div style={{ flex: '1 1 160px' }}><label>Optional internal hotel code</label><input value={newCode} onChange={(e) => setNewCode(e.target.value)} /></div>
              <button type="button" className="primary" style={{ marginTop: 18 }} disabled={busy} onClick={() => adminAction('/api/admin/connections', 'POST', { name: newName, hotel_code: newCode })}>Create connection</button>
            </div>
            <p className="muted">A one-time enrollment secret is generated. Copy it into Nexuzy PMS → Settings → Nexuzy PMS Cloud, then approve this connection.</p>
          </div>
          <div className="grid">
            {connections.map((connection) => (
              <div className="card" key={connection.id}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h3>{connection.name}</h3>
                  <span className={`badge ${connection.status}`}>{connection.status}</span>
                </div>
                <div className="item"><strong>Staff Login ID: <span className="mono">{connection.staffCode || 'Generating...'}</span></strong><div className="muted">Staff sign in with this six-digit ID and their existing PMS credentials.</div></div>
                <div className="mono">Internal connection: {connection.id}</div>
                <div className="muted">Health: {connection.health?.online ? 'online' : 'offline'} · last heartbeat {connection.health?.last_heartbeat || 'never'}</div>
                <div className="muted">Enrollment: {connection.enrollment.usedAt ? `used ${connection.enrollment.usedAt}` : `unused until ${connection.enrollment.expiresAt}`}</div>
                <div className="muted">Guest URL: {connection.guest_base_url}</div>
                <div className="muted">Active remote staff clients: {connection.active_clients?.length || 0}</div>
                <div className="row" style={{ marginTop: 10 }}>
                  {connection.status === 'pending' ? <button type="button" className="primary" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}`, 'PATCH', { action: 'approve' })}>Approve</button> : null}
                  {connection.status === 'active' ? <button type="button" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}`, 'PATCH', { action: 'suspend' })}>Suspend</button> : null}
                  {connection.status === 'suspended' ? <button type="button" className="primary" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}`, 'PATCH', { action: 'resume' })}>Resume</button> : null}
                  {connection.status !== 'revoked' ? <button type="button" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}`, 'PATCH', { action: 'rotate_enrollment' })}>New enrollment secret</button> : null}
                  {connection.status !== 'revoked' ? <button type="button" className="danger" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}`, 'PATCH', { action: 'revoke' })}>Revoke</button> : null}
                </div>
                {(connection.devices || []).map((device) => (
                  <div className="item" key={String(device.id)} style={{ marginTop: 10 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <div>
                        <strong>{String(device.name || 'Device')}</strong> <span className={`badge ${String(device.status)}`}>{String(device.status)}</span>
                        <div className="mono">{String(device.id)}</div>
                        <div className="muted">Last heartbeat: {String(device.last_heartbeat || 'never')}</div>
                      </div>
                      <div className="row">
                        <button type="button" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}/devices/${String(device.id)}`, 'POST', { action: 'rotate' })}>Rotate key</button>
                        <button type="button" className="danger" disabled={busy} onClick={() => adminAction(`/api/admin/connections/${connection.id}/devices/${String(device.id)}`, 'POST', { action: 'revoke' })}>Revoke device</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
            {connections.length === 0 ? <div className="card muted">No hotel connections yet.</div> : null}
          </div>
        </>
      ) : null}

      {tab === 'domains' ? (
        <>
          <div className="card" style={{ marginBottom: 14 }}>
            <h3>Platform domains</h3>
            <p className="muted">Shared Nexuzy PMS Cloud domains — available platform-wide and not assigned to an individual hotel.</p>
            <div className="grid">
              <div className="item"><strong>Staff / Admin portal</strong><div><a href="https://cloudpms.devilone.in" target="_blank" rel="noreferrer">cloudpms.devilone.in</a></div></div>
              <div className="item"><strong>Cloud API</strong><div><a href="https://apipms.devilone.in" target="_blank" rel="noreferrer">apipms.devilone.in</a></div></div>
              <div className="item"><strong>Guest portal</strong><div><a href="https://guest.devilone.in" target="_blank" rel="noreferrer">guest.devilone.in</a></div></div>
            </div>
            <h3 style={{ marginTop: 20 }}>Add custom domain</h3>
            <div className="row">
              <div style={{ flex: '1 1 200px' }}>
                <label>Hotel connection</label>
                <select value={domainConnection} onChange={(e) => setDomainConnection(e.target.value)}>
                  {connections.filter((c) => c.status !== 'revoked').map((c) => <option key={c.id} value={c.id}>{c.name} ({c.id})</option>)}
                </select>
              </div>
              <div style={{ flex: '1 1 220px' }}><label>Domain</label><input value={domainHost} onChange={(e) => setDomainHost(e.target.value)} placeholder="guest.hotelname.com" /></div>
              <div style={{ flex: '0 1 150px' }}>
                <label>Use</label>
                <select value={domainType} onChange={(e) => setDomainType(e.target.value)}>
                  <option value="guest">Guest portal</option>
                  <option value="pms">Staff portal</option>
                </select>
              </div>
              <button type="button" className="primary" style={{ marginTop: 18 }} disabled={busy || !domainConnection} onClick={() => adminAction('/api/admin/domains', 'POST', { connection_id: domainConnection, hostname: domainHost, type: domainType })}>Add domain</button>
            </div>
            <p className="muted">Add only a hotel-specific hostname here (for example, guest.hotelname.com or staff.hotelname.com). Shared Nexuzy platform URLs such as cloudpms.devilone.in, apipms.devilone.in and guest.devilone.in are configured once for the whole cloud and must not be assigned to an individual hotel here. Nexuzy PMS Cloud never changes DNS; add the records shown below at the hotel domain provider, then verify.</p>
          </div>
          <div className="grid">
            {domains.map((domain) => (
              <div className="card" key={domain.hostname}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h3>{domain.hostname}</h3>
                  <span className={`badge ${domain.status}`}>{domain.status}</span>
                </div>
                <div className="muted">Type: {domain.type} · Hotel: {domain.connectionId}</div>
                <table style={{ marginTop: 8 }}>
                  <thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead>
                  <tbody>
                    {domain.dnsRecords.map((record, index) => (
                      <tr key={index}><td>{record.type}</td><td className="mono">{record.name}</td><td className="mono">{record.value}</td></tr>
                    ))}
                  </tbody>
                </table>
                {domain.lastError ? <p className="muted">{domain.lastError}</p> : null}
                <div className="row" style={{ marginTop: 10 }}>
                  <button type="button" disabled={busy} onClick={() => adminAction(`/api/admin/domains/${encodeURIComponent(domain.hostname)}`, 'POST', { action: 'verify' })}>Verify DNS</button>
                  <button type="button" className="primary" disabled={busy} onClick={() => adminAction(`/api/admin/domains/${encodeURIComponent(domain.hostname)}`, 'POST', { action: 'activate' })}>Activate</button>
                  <button type="button" className="danger" disabled={busy} onClick={() => adminAction(`/api/admin/domains/${encodeURIComponent(domain.hostname)}`, 'POST', { action: 'revoke' })}>Revoke</button>
                </div>
              </div>
            ))}
            {domains.length === 0 ? <div className="card muted">No custom domains yet.</div> : null}
          </div>
        </>
      ) : null}

      {tab === 'security' ? (
        <div className="card" style={{ marginBottom: 14 }}>
          <h3>Admin account and two-factor authentication</h3>
          <p className="muted">Signed in as {session.email}. The cloud has one administrator account. Staff use their own Nexuzy PMS login and do not need cloud accounts.</p>
          {security?.two_factor_enabled ? (
            <div className="okbox">Two-factor authentication is ON. Sign-in asks for a 6-digit code from your authenticator app.</div>
          ) : security?.env_managed ? (
            <div className="error">This admin account is managed by server environment variables. Remove CLOUD_ADMIN_EMAIL and CLOUD_ADMIN_PASSWORD_HASH to use the cloud panel admin account and set up 2FA here.</div>
          ) : (
            <>
              <p className="muted">Two-factor authentication is OFF. Add an authenticator app for stronger protection.</p>
              {!totpSetup ? (
                <button type="button" className="primary" disabled={busy} onClick={startTotpSetup}>{busy ? 'Preparing...' : 'Set up two-factor authentication'}</button>
              ) : (
                <div>
                  <p><strong>1.</strong> Scan this QR code with Google Authenticator, Microsoft Authenticator or Authy.</p>
                  {totpSetup.qr_data_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={totpSetup.qr_data_url} alt="Authenticator QR code" style={{ width: 240, height: 240, background: '#fff', padding: 8, borderRadius: 10 }} />
                  ) : null}
                  <p className="muted" style={{ marginTop: 10 }}>Or enter this setup key by hand:</p>
                  <div className="mono" style={{ wordBreak: 'break-all' }}>{totpSetup.secret}</div>
                  <div className="row" style={{ marginTop: 12 }}>
                    <div style={{ flex: '1 1 160px' }}>
                      <label>6-digit code from the app</label>
                      <input value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} inputMode="numeric" maxLength={6} placeholder="123456" />
                    </div>
                    <button type="button" className="primary" style={{ marginTop: 18 }} disabled={busy || totpCode.length !== 6} onClick={enableTotp}>{busy ? 'Checking...' : 'Turn on 2FA'}</button>
                  </div>
                  <button type="button" style={{ marginTop: 10 }} onClick={() => { setTotpSetup(null); setTotpCode(''); }}>Cancel</button>
                </div>
              )}
            </>
          )}
        </div>
      ) : null}

      {tab === 'audit' ? (
        <div className="card">
          <h3>Administrative audit history</h3>
          <table>
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead>
            <tbody>
              {audit.map((entry) => (
                <tr key={entry.id}><td>{entry.at}</td><td>{entry.actor}</td><td>{entry.action}</td><td>{entry.target || '-'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div>
    </main>
  );
}
