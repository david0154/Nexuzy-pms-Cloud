'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface Branding {
  platform?: { name: string; attribution: string; developer: string; logo_url: string };
  hotel?: {
    name?: string;
    tagline?: string;
    logo_url?: string | null;
    logo_data_url?: string | null;
    banner_url?: string | null;
    primary_color?: string;
    accent_color?: string;
    phone?: string | null;
    reception_contact?: string | null;
    emergency_contact?: string | null;
    currency_symbol?: string;
  };
}

interface ResolveData {
  session_token: string;
  expires_in_hours: number;
  hotel: Record<string, unknown>;
  branding?: Branding;
  platform_branding?: Branding['platform'];
  room?: { number?: string; floor?: string; building?: string };
  guest?: { name?: string };
  stay?: Record<string, unknown>;
}

const TABS = ['Home', 'Menu', 'Requests', 'Orders', 'Bill', 'Review'] as const;

export default function GuestPortal({ hotelId, roomNumber }: { hotelId: string; roomNumber: string }) {
  const [stage, setStage] = useState<'loading' | 'active' | 'expired' | 'error'>('loading');
  const [message, setMessage] = useState('Opening your room portal...');
  const [session, setSession] = useState<ResolveData | null>(null);
  const [token, setToken] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Home');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<Record<string, unknown> | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState('');
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [requests, setRequests] = useState<Array<Record<string, unknown>>>([]);
  const [bill, setBill] = useState<Record<string, unknown> | null>(null);
  const [review, setReview] = useState<Record<string, unknown> | null>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [instructions, setInstructions] = useState('');
  const [requestCategory, setRequestCategory] = useState('reception');
  const [requestNote, setRequestNote] = useState('');
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [hotelLogoFailed, setHotelLogoFailed] = useState(false);
  const storageKey = useMemo(() => `nxp_guest_${hotelId}_${roomNumber}`, [hotelId, roomNumber]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const expireSession = useCallback(() => {
    try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
    if (pollRef.current) clearInterval(pollRef.current);
    setToken('');
    setStage('expired');
    setMessage('This guest session has ended. Please scan your room QR again or contact reception.');
  }, [storageKey]);

  const guestFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`/api/guest/${hotelId}/${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        'x-guest-session': token,
        ...(init.headers || {})
      }
    });
    let data: Record<string, unknown> = {};
    try { data = await res.json() as Record<string, unknown>; } catch { data = {}; }
    if (res.status === 401 && (data.code === 'GUEST_SESSION_ENDED' || data.session_state === 'expired')) {
      expireSession();
      throw new Error(String(data.error || 'Guest session ended'));
    }
    if (!res.ok && data.success !== true) {
      throw new Error(String(data.error || `Request failed (${res.status})`));
    }
    return data;
  }, [expireSession, hotelId, token]);

  useEffect(() => {
    let cancelled = false;
    async function open() {
      const params = new URLSearchParams(window.location.search);
      const qrToken = params.get('t') || params.get('qr') || '';
      let savedToken = '';
      let savedData: ResolveData | null = null;
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const saved = JSON.parse(raw) as { token: string; data: ResolveData };
          savedToken = saved.token || '';
          savedData = saved.data || null;
        }
      } catch { /* ignore */ }

      // Older cached sessions may contain only the hotel's private /uploads URL,
      // which a guest's browser cannot resolve on the cloud domain. Re-resolve
      // the room QR once so the PMS can provide the portable logo data URL.
      const cachedLogoNeedsRefresh = Boolean(
        savedData?.branding?.hotel?.logo_url && !savedData?.branding?.hotel?.logo_data_url
      );
      if (savedToken && savedData && !cachedLogoNeedsRefresh) {
        if (cancelled) return;
        setToken(savedToken);
        setSession(savedData);
        setStage('active');
        return;
      }
      if (!qrToken) {
        setStage('error');
        setMessage('This room QR link has no room token. Please scan the QR code on your room again.');
        return;
      }
      try {
        const res = await fetch(`/api/guest/${hotelId}/resolve`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ qr_token: qrToken })
        });
        const data = await res.json() as Record<string, unknown>;
        if (!res.ok || !data.success) throw new Error(String(data.error || 'The QR code could not be opened.'));
        const resolved = data as unknown as ResolveData;
        if (cancelled) return;
        setToken(resolved.session_token);
        setSession(resolved);
        setStage('active');
        try { sessionStorage.setItem(storageKey, JSON.stringify({ token: resolved.session_token, data: resolved })); } catch { /* ignore */ }
      } catch (err) {
        if (cancelled) return;
        setStage('error');
        setMessage(err instanceof Error ? err.message : 'The room portal could not open.');
      }
    }
    open();
    return () => { cancelled = true; };
  }, [hotelId, storageKey]);

  const loadData = useCallback(async () => {
    if (!token || stage !== 'active') return;
    setMenuLoading(true);
    setMenuError('');
    const menuRequest = guestFetch('menu')
      .then((data) => {
        if (data.success === false) throw new Error(String(data.error || 'The hotel menu is currently unavailable.'));
        setMenu(data);
        setMenuError('');
      })
      .catch((err) => {
        setMenu(null);
        setMenuError(err instanceof Error ? err.message : 'Could not load the hotel menu. Check your connection and try again.');
      })
      .finally(() => setMenuLoading(false));

    setOrdersLoading(true);
    setOrdersError('');
    const ordersRequest = guestFetch('orders')
      .then((data) => {
        if (data.success === false) throw new Error(String(data.error || 'Could not load your orders.'));
        if (!Array.isArray(data.orders)) throw new Error('The orders response was incomplete. Please refresh.');
        setOrders(data.orders as Array<Record<string, unknown>>);
        setOrdersError('');
      })
      .catch((err) => {
        setOrdersError(err instanceof Error ? err.message : 'Could not load your orders. Check your connection and try again.');
      })
      .finally(() => setOrdersLoading(false));

    const [requestsData, billData, reviewData] = await Promise.all([
      guestFetch('requests').catch(() => null),
      guestFetch('bill').catch(() => null),
      guestFetch('review').catch(() => null)
    ]);
    if (requestsData && Array.isArray(requestsData.requests)) setRequests(requestsData.requests as Array<Record<string, unknown>>);
    if (billData) setBill(billData);
    if (reviewData) setReview(reviewData);
    await Promise.all([menuRequest, ordersRequest]);
  }, [guestFetch, stage, token]);

  useEffect(() => {
    if (stage !== 'active' || !token) return;
    loadData();
    const sessionPoll = setInterval(async () => {
      try {
        const res = await fetch(`/api/guest/${hotelId}/session`, { headers: { 'x-guest-session': token } });
        const data = await res.json() as { active?: boolean; state?: string };
        if (!res.ok || !data.active) expireSession();
      } catch { /* offline: keep the current view */ }
    }, 10000);
    pollRef.current = sessionPoll;
    return () => clearInterval(sessionPoll);
  }, [expireSession, hotelId, loadData, stage, token]);

  const branding = session?.branding || {};
  const hotelBrand = branding.hotel || {};
  const hotelFeatures = (session?.hotel?.features as Record<string, unknown> | undefined) || {};
  const visibleTabs = TABS.filter((name) => {
    if (name === 'Home') return true;
    if (name === 'Menu' || name === 'Orders') return hotelFeatures.restaurant_ordering !== false;
    if (name === 'Requests') return hotelFeatures.service_requests !== false || hotelFeatures.help_support !== false;
    if (name === 'Bill') return hotelFeatures.room_bill !== false;
    if (name === 'Review') return hotelFeatures.guest_reviews !== false;
    return true;
  });
  const platform = branding.platform || session?.platform_branding || {
    name: 'Nexuzy PMS',
    attribution: 'Powered by Nexuzy PMS',
    developer: 'Developed by Nexuzy Lab',
    logo_url: '/logo.png'
  };
  const primary = hotelBrand.primary_color || '#0f766e';
  const currency = hotelBrand.currency_symbol || '₹';
  const hotelLogoSrc = hotelBrand.logo_data_url ||
    (/^https?:\\/\\//i.test(String(hotelBrand.logo_url || '')) ? hotelBrand.logo_url : null);

  useEffect(() => {
    setHotelLogoFailed(false);
  }, [hotelLogoSrc]);

  async function placeOrder() {
    const items = Object.entries(cart).filter(([, qty]) => qty > 0).map(([menu_item_id, quantity]) => ({ menu_item_id, quantity }));
    if (!items.length) { setNotice('Choose at least one item.'); return; }
    setBusy(true);
    setNotice('');
    try {
      const data = await guestFetch('orders', {
        method: 'POST',
        headers: { 'idempotency-key': `cloud-${Date.now()}-${Math.random().toString(16).slice(2)}` },
        body: JSON.stringify({ items, guest_instructions: instructions || undefined })
      });
      setNotice(String(data.message || 'Order sent to the kitchen.'));
      if (data.order && typeof data.order === 'object') {
        const createdOrder = data.order as Record<string, unknown>;
        setOrders((current) => [createdOrder, ...current.filter((order) => order.id !== createdOrder.id)]);
      }
      setTab('Orders');
      setCart({});
      setInstructions('');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Order could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest() {
    setBusy(true);
    setNotice('');
    try {
      const data = await guestFetch('requests', {
        method: 'POST',
        body: JSON.stringify({ category: requestCategory, description: requestNote || undefined })
      });
      setNotice(String(data.message || 'Request sent to the hotel team.'));
      setRequestNote('');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Request could not be sent.');
    } finally {
      setBusy(false);
    }
  }

  async function submitReview() {
    setBusy(true);
    setNotice('');
    try {
      await guestFetch('review', {
        method: 'POST',
        body: JSON.stringify({ rating, title: reviewTitle, message: reviewMessage })
      });
      setNotice('Thank you for your rating and review.');
      setReviewTitle('');
      setReviewMessage('');
      await loadData();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Review could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  if (stage === 'loading') {
    return <main className="guest-shell"><div className="card" style={{ marginTop: 40 }}>{message}</div></main>;
  }

  if (stage === 'expired' || stage === 'error') {
    return (
      <main className="guest-shell">
        <div className="card" style={{ marginTop: 40 }}>
          <div className="pill">Nexuzy PMS Room Portal</div>
          <h2>{stage === 'expired' ? 'Your guest session has ended' : 'Room portal unavailable'}</h2>
          <p className="muted">{message}</p>
          <p className="muted">Use the permanent QR code on your room to start a new session. A previous stay token never opens a new stay.</p>
        </div>
        <div className="footer-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Nexuzy PMS" />
          Powered by Nexuzy PMS · Developed by Nexuzy Lab
        </div>
      </main>
    );
  }

  const categories = (menu?.categories as Array<Record<string, unknown>> | undefined) || [];
  const menuItems = (menu?.items as Array<Record<string, unknown>> | undefined) || [];
  const billSummary = (bill?.summary as Record<string, unknown> | undefined) || {};

  return (
    <main className="guest-shell" style={{ ['--primary' as string]: primary }}>
      <div className="guest-banner" style={{ backgroundImage: hotelBrand.banner_url ? `url("${hotelBrand.banner_url}")` : undefined }}>
        <div className="guest-brand-row">
          <div className="guest-logo-frame" aria-label="Hotel branding">
            {hotelLogoSrc && !hotelLogoFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={hotelLogoSrc}
                alt={hotelBrand.name || 'Hotel logo'}
                className="guest-logo"
                onError={() => setHotelLogoFailed(true)}
              />
            ) : (
              <div className="guest-logo-fallback" aria-hidden="true">
                {String(hotelBrand.name || session?.hotel?.name || 'H').trim().slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div className="guest-brand-copy">
            <h1>{hotelBrand.name || String(session?.hotel?.name || 'Hotel')}</h1>
            {hotelBrand.tagline ? <p className="guest-tagline">{hotelBrand.tagline}</p> : null}
            <p className="guest-room-meta">
              Room {String(session?.room?.number || roomNumber || '—')} <span>·</span> {String(session?.guest?.name || 'Guest')}
            </p>
          </div>
        </div>
      </div>

      {notice ? <div className="okbox" style={{ marginTop: 10 }}>{notice}</div> : null}

      <div className="tabs" style={{ marginTop: 12 }}>
        {visibleTabs.map((name) => (
          <button key={name} type="button" className={tab === name ? 'on' : ''} onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>

      {tab === 'Home' && (
        <div className="card list">
          <h3>Welcome</h3>
          <p className="muted">Use this portal to order food, request room service, view your bill and rate your stay.</p>
          <div><strong>Reception:</strong> {hotelBrand.reception_contact || hotelBrand.phone || String((session?.hotel as Record<string, unknown>)?.phone || 'Contact the front desk')}</div>
          <div><strong>Emergency:</strong> {hotelBrand.emergency_contact || String((session?.hotel as Record<string, unknown>)?.emergency_contact || 'Contact the front desk')}</div>
          <p className="muted">{String((session?.hotel as Record<string, unknown>)?.wifi_instructions || 'Please connect to the hotel Wi-Fi network.')}</p>
        </div>
      )}

      {tab === 'Menu' && (
        <div className="card list">
          <h3>Restaurant &amp; room service</h3>
          {menuLoading && menuItems.length === 0 ? <p className="muted" role="status">Loading the hotel menu…</p> : null}
          {menuError ? (
            <div className="item" role="alert">
              <p className="muted">Could not load the menu: {menuError}</p>
              <button type="button" onClick={() => void loadData()} disabled={menuLoading}>
                {menuLoading ? 'Retrying…' : 'Retry menu'}
              </button>
              <p className="muted">If this continues, ask reception to check the hotel’s restaurant ordering and menu settings.</p>
            </div>
          ) : null}
          {!menuLoading && !menuError && menuItems.length === 0 ? (
            <div className="item">
              <p className="muted">No menu items are currently available. Please ask reception to publish available items in the hotel PMS menu.</p>
              <button type="button" onClick={() => void loadData()} disabled={menuLoading}>Refresh menu</button>
            </div>
          ) : null}
          {menuItems.map((item) => {
            const id = String(item.id || '');
            const qty = cart[id] || 0;
            return (
              <div className="item" key={id}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong>{String(item.name || '')}</strong>
                    <div className="muted">{String(item.description || '')}</div>
                    <div>{currency}{Number(item.price || 0).toFixed(2)}</div>
                  </div>
                  <div className="row">
                    <button type="button" onClick={() => setCart({ ...cart, [id]: Math.max(0, qty - 1) })}>-</button>
                    <span>{qty}</span>
                    <button type="button" onClick={() => setCart({ ...cart, [id]: qty + 1 })}>+</button>
                  </div>
                </div>
              </div>
            );
          })}
          {categories.length > 0 ? <p className="muted">Categories: {categories.map((c) => String(c.name || '')).join(', ')}</p> : null}
          <div className="field"><label>Order instructions</label><textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></div>
          <button type="button" className="primary" disabled={busy} onClick={placeOrder}>Send order to kitchen</button>
        </div>
      )}

      {tab === 'Requests' && (
        <div className="card list">
          <h3>Housekeeping &amp; reception help</h3>
          <div className="field">
            <label>Request type</label>
            <select value={requestCategory} onChange={(e) => setRequestCategory(e.target.value)}>
              <option value="reception">Reception assistance</option>
              <option value="housekeeping">Housekeeping</option>
              <option value="towels">Fresh towels</option>
              <option value="cleaning">Room cleaning</option>
              <option value="maintenance">Maintenance</option>
              <option value="room_service">Room service</option>
              <option value="general">General assistance</option>
              <option value="problem">Report a problem</option>
            </select>
          </div>
          <div className="field"><label>Details</label><textarea rows={2} value={requestNote} onChange={(e) => setRequestNote(e.target.value)} /></div>
          <button type="button" className="primary" disabled={busy} onClick={sendRequest}>Send request</button>
          {requests.map((r) => (
            <div className="item" key={String(r.id)}>
              <strong>{String(r.category || '')}</strong> <span className="pill">{String(r.status || '')}</span>
              <div className="muted">{String(r.description || '')}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'Orders' && (
        <div className="card list">
          <h3>Your orders</h3>
          {ordersLoading && orders.length === 0 ? <p className="muted" role="status">Loading your orders…</p> : null}
          {ordersError ? (
            <div className="item" role="alert">
              <p className="muted">Could not load your orders: {ordersError}</p>
              <button type="button" onClick={() => void loadData()} disabled={ordersLoading}>
                {ordersLoading ? 'Refreshing…' : 'Retry orders'}
              </button>
            </div>
          ) : null}
          {!ordersLoading && !ordersError && orders.length === 0 ? (
            <div className="item">
              <p className="muted">No room-service orders have been placed during this stay yet.</p>
              <button type="button" onClick={() => setTab('Menu')}>Browse menu</button>
              <button type="button" onClick={() => void loadData()} disabled={ordersLoading}>Refresh orders</button>
            </div>
          ) : null}
          {orders.map((order) => (
            <div className="item" key={String(order.id)}>
              <strong>{String(order.order_number || 'Order')}</strong> <span className="pill">{String(order.tracking_status || order.status || '')}</span>
              <div className="muted">{currency}{Number(order.total_amount || 0).toFixed(2)} · {String(order.created_at || '')}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'Bill' && (
        <div className="card list">
          <h3>Room bill</h3>
          {!bill ? <p className="muted">Bill is not available right now.</p> : (
            <>
              <div>Total charges: {currency}{Number(billSummary.total_charges || 0).toFixed(2)}</div>
              <div>Payments received: {currency}{Number(billSummary.payments_received || 0).toFixed(2)}</div>
              <div><strong>Balance due: {currency}{Number(billSummary.balance_due || 0).toFixed(2)}</strong></div>
              <p className="muted">This view is for information only. Final billing is completed at reception.</p>
            </>
          )}
        </div>
      )}

      {tab === 'Review' && (
        <div className="card list">
          <h3>Rate your stay</h3>
          {review && review.review ? (
            <div className="item">
              <strong>{String((review.review as Record<string, unknown>).rating || '')} / 5</strong>
              <div className="muted">{String((review.review as Record<string, unknown>).message || '')}</div>
            </div>
          ) : null}
          <div className="field">
            <label>Star rating</label>
            <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>)}
            </select>
          </div>
          <div className="field"><label>Title</label><input value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} maxLength={160} /></div>
          <div className="field"><label>Review</label><textarea rows={3} value={reviewMessage} onChange={(e) => setReviewMessage(e.target.value)} maxLength={2000} /></div>
          <button type="button" className="primary" disabled={busy} onClick={submitReview}>Send review</button>
        </div>
      )}

      <div className="footer-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={platform.logo_url || '/logo.png'} alt={platform.name || 'Nexuzy PMS'} />
        {platform.attribution || 'Powered by Nexuzy PMS'} · {platform.developer || 'Developed by Nexuzy Lab'}
      </div>
    </main>
  );
}
