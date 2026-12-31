'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const TABS = [
  { id: 'notifications', label: 'Notifications', path: 'notifications?limit=30' },
  { id: 'reservations', label: 'Reservations', path: 'reservations' },
  { id: 'rooms', label: 'Rooms', path: 'rooms' },
  { id: 'frontdesk', label: 'Front desk', path: 'stays/in-house' },
  { id: 'restaurant', label: 'Restaurant', path: 'restaurant/tables' },
  { id: 'housekeeping', label: 'Housekeeping', path: 'housekeeping/tasks' },
  { id: 'maintenance', label: 'Maintenance', path: 'maintenance/tickets' }
];

function beep() {
  try {
    const Ctx = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  } catch { /* sound is optional */ }
}

export default function StaffPortal({ hotelId: fixedHotelId }: { hotelId?: string }) {
  const [hotelId, setHotelId] = useState(fixedHotelId || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('notifications');
  const [data, setData] = useState<unknown>(null);
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [unread, setUnread] = useState(0);
  const sinceRef = useRef(0);
  const bellReady = useRef(false);

  useEffect(() => {
    if (fixedHotelId) return;
    try {
      const saved = localStorage.getItem('nxp_cloud_staff_hotel');
      if (saved) setHotelId(saved);
    } catch { /* ignore */ }
  }, [fixedHotelId]);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`/api/staff/${hotelId}/${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers || {}) }
    });
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (res.status === 401) {
      setUser(null);
      throw new Error(String(body.error || 'Sign in again.'));
    }
    if (!res.ok && body.success !== true) throw new Error(String(body.error || `Request failed (${res.status})`));
    return body;
  }, [hotelId]);

  const loadTab = useCallback(async (tabId: string) => {
    const target = TABS.find((item) => item.id === tabId);
    if (!target || !hotelId) return;
    setError('');
    try {
      const result = await api(target.path);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this screen.');
    }
  }, [api, hotelId]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const cleanHotel = hotelId.trim();
      const res = await fetch(`/api/staff/${cleanHotel}/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const body = await res.json() as Record<string, unknown>;
      if (!res.ok || !body.success) throw new Error(String(body.error || 'Sign-in failed.'));
      try { localStorage.setItem('nxp_cloud_staff_hotel', cleanHotel); } catch { /* ignore */ }
      setHotelId(String(body.connection_id || cleanHotel));
      setUser((body.user as Record<string, unknown>) || { username });
      setPassword('');
      setTab('notifications');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!user || !hotelId) return;
    loadTab(tab);
  }, [hotelId, loadTab, tab, user]);

  useEffect(() => {
    if (!user || !hotelId) return;
    let stopped = false;
    async function pollEvents() {
      try {
        const res = await fetch(`/api/staff/${hotelId}/events?since=${sinceRef.current}`);
        const body = await res.json() as { events?: Array<Record<string, unknown>> };
        if (!res.ok) return;
        const fresh = body.events || [];
        if (!fresh.length) return;
        sinceRef.current = Math.max(sinceRef.current, ...fresh.map((item) => Number(item.seq || 0)));
        const notifications = fresh.filter((item) => item.type === 'notification');
        if (notifications.length) {
          setEvents((prev) => [...notifications.reverse(), ...prev].slice(0, 100));
          setUnread((prev) => prev + notifications.length);
          beep();
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            for (const item of notifications) {
              new Notification(String(item.title || 'Nexuzy PMS'), { body: String(item.message || '') });
            }
          }
        }
      } catch { /* offline: next poll retries */ }
    }
    pollEvents();
    const timer = setInterval(() => { if (!stopped) pollEvents(); }, 4000);
    return () => { stopped = true; clearInterval(timer); };
  }, [hotelId, user]);

  async function enableDesktopAlerts() {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    bellReady.current = result === 'granted';
  }

  async function logout() {
    try { await fetch(`/api/staff/${hotelId}/logout`, { method: 'POST' }); } catch { /* ignore */ }
    if (!fixedHotelId) {
      try { setHotelId(localStorage.getItem('nxp_cloud_staff_hotel') || ''); } catch { setHotelId(''); }
    }
    setUser(null);
    setEvents([]);
    setData(null);
  }

  async function patchTask(tabId: string, id: string, payload: Record<string, unknown>) {
    setError('');
    try {
      await api(`${tabId === 'housekeeping' ? 'housekeeping/tasks' : 'maintenance/tickets'}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      await loadTab(tab);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  }

  if (!user) {
    return (
      <main className="wrap" style={{ maxWidth: 460 }}>
        <div className="card" style={{ marginTop: 40 }}>
          <div className="pill">Nexuzy PMS Cloud</div>
          <h2>Remote staff sign-in</h2>
          <p className="muted">Enter your hotel's six-digit login ID and your existing Nexuzy PMS username and password. No separate cloud account is needed. Permissions come from your hotel PMS.</p>
          {error ? <div className="error" style={{ marginBottom: 10 }}>{error}</div> : null}
          <form onSubmit={login}>
            <div className="field">
              <label>{fixedHotelId ? 'Hotel connection' : '6-digit Hotel Login ID'}</label>
              <input value={hotelId} onChange={(e) => setHotelId(fixedHotelId ? e.target.value : e.target.value.replace(/[^0-9]/g, '').slice(0, 6))} placeholder={fixedHotelId || 'e.g. 482731'} inputMode={fixedHotelId ? undefined : 'numeric'} maxLength={fixedHotelId ? undefined : 6} required readOnly={Boolean(fixedHotelId)} />
            </div>
            <div className="field"><label>Username</label><input value={username} onChange={(e) => setUsername(e.target.value)} required autoComplete="username" /></div>
            <div className="field"><label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></div>
            <button type="submit" className="primary" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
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
          <div className="muted">Remote staff · {String(user.full_name || user.username || username)} · hotel {hotelId}</div>
        </div>
        <div className="row">
          <button type="button" onClick={enableDesktopAlerts}>Enable desktop alerts</button>
          <button type="button" onClick={() => setUnread(0)}>Notifications ({unread})</button>
          <button type="button" className="danger" onClick={logout}>Sign out</button>
        </div>
      </div>
      {error ? <div className="error" style={{ marginBottom: 10 }}>{error}</div> : null}
      <div className="tabs">
        {TABS.map((item) => (
          <button type="button" key={item.id} className={tab === item.id ? 'on' : ''} onClick={() => setTab(item.id)}>{item.label}</button>
        ))}
      </div>
      {tab === 'notifications' ? (
        <div className="grid">
          <div className="card">
            <h3>Live notifications</h3>
            {events.length === 0 ? <p className="muted">No live events yet. New guest requests and kitchen alerts appear here.</p> : null}
            <div className="list">
              {events.map((event, index) => (
                <div className="item" key={`${String(event.seq || index)}`}>
                  <strong>{String(event.title || event.type || 'Event')}</strong> <span className="pill">{String(event.severity || 'info')}</span>
                  <div className="muted">{String(event.message || '')}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <h3>Inbox</h3>
            <pre className="mono" style={{ whiteSpace: 'pre-wrap', maxHeight: 460, overflow: 'auto' }}>{JSON.stringify(data, null, 2)}</pre>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>{TABS.find((item) => item.id === tab)?.label}</h3>
            <button type="button" onClick={() => loadTab(tab)}>Refresh</button>
          </div>
          {tab === 'housekeeping' && Array.isArray((data as Record<string, unknown>)?.tasks) ? (
            <div className="list">
              {((data as Record<string, unknown>).tasks as Array<Record<string, unknown>>).map((task) => (
                <div className="item" key={String(task.id)}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <div>
                      <strong>{String(task.task_type || 'Task')}</strong> <span className="pill">{String(task.status || '')}</span>
                      <div className="muted">Room {String(task.room_number || task.room_id || '-')} · {String(task.notes || '')}</div>
                    </div>
                    <button type="button" className="primary" onClick={() => patchTask('housekeeping', String(task.id), { status: 'completed' })}>Mark done</button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {tab === 'maintenance' && Array.isArray((data as Record<string, unknown>)?.tickets) ? (
            <div className="list">
              {((data as Record<string, unknown>).tickets as Array<Record<string, unknown>>).map((ticket) => (
                <div className="item" key={String(ticket.id)}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <div>
                      <strong>{String(ticket.title || ticket.issue_category || 'Ticket')}</strong> <span className="pill">{String(ticket.status || '')}</span>
                      <div className="muted">Room {String(ticket.room_number || '-')} · {String(ticket.description || '')}</div>
                    </div>
                    <button type="button" className="primary" onClick={() => patchTask('maintenance', String(ticket.id), { status: 'completed', resolution_notes: 'Completed from remote staff portal' })}>Mark completed</button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {tab !== 'housekeeping' && tab !== 'maintenance' ? (
            <pre className="mono" style={{ whiteSpace: 'pre-wrap', maxHeight: 560, overflow: 'auto' }}>{JSON.stringify(data, null, 2)}</pre>
          ) : null}
        </div>
      )}
      <div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div>
    </main>
  );
}
