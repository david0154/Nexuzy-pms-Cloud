'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

type Row = Record<string, any>;
const TABS = [
  { id: 'dashboard', label: 'Overview', path: 'stays/in-house' },
  { id: 'notifications', label: 'Notifications', path: 'notifications?limit=50' },
  { id: 'reservations', label: 'Reservations', path: 'reservations' },
  { id: 'rooms', label: 'Rooms', path: 'rooms' },
  { id: 'frontdesk', label: 'Front desk', path: 'stays/in-house' },
  { id: 'restaurant', label: 'Restaurant / KDS', path: 'restaurant/kds' },
  { id: 'housekeeping', label: 'Housekeeping', path: 'housekeeping/board' },
  { id: 'maintenance', label: 'Maintenance', path: 'maintenance/tickets' },
  { id: 'roomqr', label: 'Room QR', path: 'room-qr' }
];
const obj = (v: unknown): Row => v && typeof v === 'object' ? v as Row : {};
const arr = (v: unknown): Row[] => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') as Row[] : [];
const text = (v: unknown, fallback = '—') => v === null || v === undefined || v === '' ? fallback : String(v);
const title = (v: string) => v.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const HIDDEN = new Set(['id','property_id','guest_id','room_id','room_type_id','assigned_room_id','tax_snapshot','internal_notes','version','created_by','updated_by','qr_token']);

function Records({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return <div className="list">{rows.map((r,i) => {
    const heading = r.guest_name || r.title || r.name || r.booking_reference || (r.room_number ? 'Room '+r.room_number : null) || r.order_number || r.task_type || 'Record';
    const fields = Object.entries(r).filter(([k,v]) => !HIDDEN.has(k) && v !== null && v !== undefined && ['string','number','boolean'].includes(typeof v)).slice(0,12);
    return <article className="item" key={String(r.id || r.booking_reference || i)}>
      <div className="row" style={{justifyContent:'space-between',gap:8,flexWrap:'wrap'}}><strong>{String(heading)}</strong>{r.status ? <span className="pill">{String(r.status).replace(/_/g,' ')}</span> : null}</div>
      <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:9,marginTop:10}}>
        {fields.filter(([k])=>k!=='status').map(([k,v])=><div key={k}><div className="muted" style={{fontSize:12}}>{title(k)}</div><div style={{overflowWrap:'anywhere'}}>{typeof v==='boolean'?(v?'Yes':'No'):String(v)}</div></div>)}
      </div>
    </article>;
  })}</div>;
}

export default function StaffPortal({ hotelId: fixedHotelId }: { hotelId?: string }) {
  const [hotelId,setHotelId]=useState(fixedHotelId||'');
  const [username,setUsername]=useState('');
  const [password,setPassword]=useState('');
  const [user,setUser]=useState<Row|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [tab,setTab]=useState('dashboard');
  const [data,setData]=useState<Row>({});
  const [events,setEvents]=useState<Row[]>([]);
  const [unread,setUnread]=useState(0);
  const [notice,setNotice]=useState('');
  const [filter,setFilter]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const [qrImages,setQrImages]=useState<Record<string,string>>({});
  const [taskRoom,setTaskRoom]=useState('');
  const [taskTitle,setTaskTitle]=useState('');
  const [taskNotes,setTaskNotes]=useState('');
  const [taskPriority,setTaskPriority]=useState('medium');
  const sinceRef=useRef(0);

  useEffect(()=>{ if(fixedHotelId)return; try{setHotelId(localStorage.getItem('nxp_cloud_staff_hotel')||'')}catch{} },[fixedHotelId]);
  const api=useCallback(async(path:string,init:RequestInit={})=>{
    const res=await fetch(`/api/staff/${hotelId}/${path}`,{...init,headers:{'content-type':'application/json',...(init.headers||{})}});
    const body=await res.json().catch(()=>({})) as Row;
    if(res.status===401){setUser(null);throw new Error(text(body.error,'Please sign in again.'));}
    if(!res.ok || body.success===false)throw new Error(text(body.error,`Request failed (${res.status})`));
    return body;
  },[hotelId]);
  const loadTab=useCallback(async(id:string)=>{
    const t=TABS.find(x=>x.id===id);if(!t||!hotelId)return;
    setError('');
    try {
      if (id === 'dashboard') {
        // Load each dashboard source independently. A role restriction or a
        // temporary failure in housekeeping must not hide front-desk stays.
        const [frontResult, hkResult, maintenanceResult] = await Promise.allSettled([
          api('stays/in-house'), api('housekeeping/board'), api('maintenance/tickets')
        ]);
        const front = frontResult.status === 'fulfilled' ? frontResult.value : {};
        const hk = hkResult.status === 'fulfilled' ? hkResult.value : {};
        const mt = maintenanceResult.status === 'fulfilled' ? maintenanceResult.value : {};
        setData({
          ...front,
          tasks: arr(hk.tasks),
          guest_requests: arr(hk.guest_requests),
          tickets: arr(mt.tickets),
          board: hk.board || {},
          dashboard_errors: [
            frontResult.status === 'rejected' ? 'Front desk: ' + (frontResult.reason instanceof Error ? frontResult.reason.message : 'request failed') : '',
            hkResult.status === 'rejected' ? 'Housekeeping: ' + (hkResult.reason instanceof Error ? hkResult.reason.message : 'request failed') : '',
            maintenanceResult.status === 'rejected' ? 'Maintenance: ' + (maintenanceResult.reason instanceof Error ? maintenanceResult.reason.message : 'request failed') : ''
          ].filter(Boolean)
        });
        const failures = [
          frontResult.status === 'rejected' ? 'Front desk data could not be loaded.' : '',
          hkResult.status === 'rejected' ? 'Housekeeping data could not be loaded.' : '',
          maintenanceResult.status === 'rejected' ? 'Maintenance data could not be loaded.' : ''
        ].filter(Boolean);
        if (failures.length) setError(failures.join(' '));
      } else {
        const result = await api(t.path);
        setData(result);
        if (id === 'notifications') setUnread(Number(result.unread || 0));
      }
    } catch(e) { setError(e instanceof Error ? e.message : 'Could not load data.'); }
  },[api,hotelId]);
  useEffect(()=>{if(user&&hotelId)loadTab(tab)},[user,hotelId,tab,loadTab]);
  useEffect(()=>{
    if(!user||!hotelId)return;let stopped=false;
    const poll=async()=>{try{const r=await fetch(`/api/staff/${hotelId}/events?since=${sinceRef.current}`);const b=await r.json() as Row;if(!r.ok)return;const fresh=arr(b.events);if(!fresh.length)return;sinceRef.current=Math.max(sinceRef.current,...fresh.map(x=>Number(x.seq||0)));const ns=fresh.filter(x=>x.type==='notification');if(ns.length){setEvents(p=>[...ns.reverse(),...p].slice(0,100));setUnread(p=>p+ns.length);}}catch{}};
    poll();const timer=setInterval(()=>{if(!stopped)poll()},5000);return()=>{stopped=true;clearInterval(timer)};
  },[hotelId,user]);
  async function login(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{const clean=hotelId.trim();const r=await fetch(`/api/staff/${clean}/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password})});const b=await r.json() as Row;if(!r.ok||!b.success)throw new Error(text(b.error,'Sign-in failed'));try{localStorage.setItem('nxp_cloud_staff_hotel',clean)}catch{}setHotelId(String(b.connection_id||clean));setUser(obj(b.user));setPassword('');setTab('dashboard')}catch(e){setError(e instanceof Error?e.message:'Sign-in failed')}finally{setBusy(false)}}
  async function action(path:string,method='POST',body:Row={}){setBusy(true);setError('');setNotice('');try{const result=await api(path,{method,body:method==='GET'?undefined:JSON.stringify(body)});setNotice(text(result.message,'Action completed successfully.'));await loadTab(tab);return result}catch(e){setError(e instanceof Error?e.message:'Action failed');return null}finally{setBusy(false)}}
  async function logout(){try{await fetch(`/api/staff/${hotelId}/logout`,{method:'POST'})}catch{}setUser(null);setData({});setEvents([])}
  async function markHousekeeping(task:Row,status:string){await action(`housekeeping/tasks/${task.id}`,'PATCH',{status})}
  async function updateTicket(ticket:Row,status:string){await action(`maintenance/tickets/${ticket.id}`,'PATCH',{status,resolution_notes:status==='completed'?'Resolved from Nexuzy PMS Cloud Staff Portal':''})}
  async function markRead(id:string){await action('notifications/' + String(id) + '/read');}
  async function generateSelected(){await action('room-qr/generate','POST',{room_ids:selected});setSelected([])}
  const rooms=arr(data.rooms);
  const reservations=arr(data.reservations);
  const stays=arr(data.stays||data.in_house);
  const tasks=arr(data.tasks);
  const tickets=arr(data.tickets);
  const orders=arr(data.orders);
  const kitchenTickets=arr(data.tickets);
  const requests=arr(data.guest_requests);
  const visibleRooms=rooms.filter(r=>!filter||String(r.room_number||'').toLowerCase().includes(filter.toLowerCase()));
  useEffect(() => {
    let cancelled = false;
    async function buildImages() {
      const next: Record<string, string> = {};
      for (const room of rooms) {
        if (!room.portal_url) continue;
        try { next[String(room.room_id || room.id)] = await QRCode.toDataURL(String(room.portal_url), { errorCorrectionLevel: 'H', margin: 3, width: 420 }); } catch { /* show the portal link if QR rendering fails */ }
      }
      if (!cancelled) setQrImages(next);
    }
    if (tab === 'roomqr') buildImages();
    return () => { cancelled = true; };
  }, [data.rooms, tab]);
  function escapeHtml(value: unknown) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch] as string));
  }
  function printQrPosters(only?: Row) {
    const targets = only ? [only] : rooms.filter(room => room.portal_url && room.qr_status === 'active');
    const popup = window.open('', '_blank');
    if (!popup) { setError('Allow pop-ups to print Room QR posters.'); return; }
    const hotelName = escapeHtml(data.hotel?.name || data.hotel_name || data.property_name || 'Hotel Guest Services');
    const hotelLogo = data.hotel?.logo_data_url ? escapeHtml(data.hotel.logo_data_url) : '';
    const pages = targets.map(room => {
      const image = qrImages[String(room.room_id || room.id)];
      if (!image) return '';
      const logoHtml = hotelLogo ? '<img class="hotel-logo" src="' + hotelLogo + '" alt="Hotel logo"/>' : '';
      return '<section><header>' + logoHtml + '<h1>' + hotelName + '</h1><p>GUEST SERVICES</p></header><h2>ROOM ' + escapeHtml(room.room_number) + '</h2><img src="' + image + '" alt="Room QR"/><p>Scan for guest services, restaurant ordering and hotel assistance.</p><small>Powered by Nexuzy PMS</small></section>';
    }).join('');
    popup.onload = () => popup.print();
    popup.document.write('<!doctype html><html><head><title>Room QR Posters</title><style>@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111}section{height:265mm;box-sizing:border-box;text-align:center;page-break-after:always;padding:12mm;border:1px solid #ddd}header{background:#111;color:white;padding:12px}header .hotel-logo{display:block;max-width:48mm;max-height:22mm;object-fit:contain;margin:0 auto 8px;background:white;padding:3px}header h1{margin:0;font-size:24px}header p{margin:5px 0 0;font-size:11px;letter-spacing:2px}h2{font-size:30px;margin:24px 0 10px}img{width:78mm;height:78mm;object-fit:contain;margin:12mm auto}p{font-size:14px}small{display:block;margin-top:30mm;color:#555}</style></head><body>' + pages + '</body></html>');
    popup.document.close();
    popup.onload = () => popup.print();
  }

  if(!user)return <main className="wrap" style={{maxWidth:460}}><div className="card" style={{marginTop:40}}><div className="pill">Nexuzy PMS Cloud</div><h2>Remote staff sign-in</h2><p className="muted">Use your hotel's six-digit login ID and existing PMS username and password. Permissions are enforced by your hotel PMS.</p>{error&&<div className="error">{error}</div>}<form onSubmit={login}><div className="field"><label>Hotel Login ID</label><input value={hotelId} onChange={e=>setHotelId(fixedHotelId?e.target.value:e.target.value.replace(/[^0-9]/g,'').slice(0,6))} required readOnly={Boolean(fixedHotelId)} maxLength={fixedHotelId?undefined:6}/></div><div className="field"><label>Username</label><input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required/></div><div className="field"><label>Password</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/></div><button className="primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form></div><div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div></main>;

  return <main className="wrap">
    <div className="topbar" style={{margin:'-18px -18px 16px',borderRadius:0}}><div><img src="/logo.png" alt="Nexuzy PMS" className="logo"/><div className="muted">Remote operations · {text(user.full_name||user.username||username)} · Hotel {hotelId}</div></div><div className="row"><button onClick={()=>loadTab(tab)}>Refresh</button><button onClick={()=>{setTab('notifications');setUnread(0)}}>Alerts ({unread})</button><button className="danger" onClick={logout}>Sign out</button></div></div>
    {error&&<div className="error" style={{marginBottom:10}}>{error}</div>}{notice&&<div className="item" style={{marginBottom:10}}>{notice}</div>}
    <nav className="tabs">{TABS.map(t=><button key={t.id} className={tab===t.id?'on':''} onClick={()=>setTab(t.id)}>{t.label}</button>)}</nav>

    {tab==='dashboard'&&<><div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',marginBottom:14}}>{[{label:'In-house guests',value:data.in_house_count??stays.length},{label:'Open housekeeping',value:tasks.length},{label:'Maintenance tickets',value:tickets.length},{label:'Guest requests',value:requests.length}].map(x=><div className="card" key={x.label}><div className="muted">{x.label}</div><h2>{String(x.value)}</h2></div>)}</div>{Array.isArray(data.dashboard_errors)&&data.dashboard_errors.length>0&&<div className="error" style={{marginBottom:12}}><strong>Some dashboard data could not be loaded</strong>{data.dashboard_errors.map((e:unknown,i:number)=><p key={i} style={{margin:'5px 0'}}>{String(e)}</p>)}</div>}<div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Current in-house stays</h3><div className="row"><button onClick={()=>loadTab('dashboard')}>Refresh dashboard</button><button onClick={()=>setTab('frontdesk')}>Open front desk</button></div></div><Records rows={stays} empty="No guests are currently checked in. Check Reservations for upcoming arrivals."/></div></>}

    {tab==='notifications'&&<div className="grid"><div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Live alerts</h3><button onClick={()=>setEvents([])}>Clear view</button></div><Records rows={events} empty="No new live alerts."/></div><div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Notification inbox</h3><button onClick={()=>action('notifications/read-all')}>Mark all read</button></div>{arr(data.notifications).map((n,i)=><article className="item" key={String(n.id||i)}><strong>{text(n.title,'Notification')}</strong><p>{text(n.message,'')}</p><div className="row"><span className="muted">{text(n.created_at)}</span>{!n.read_at&&<button onClick={()=>markRead(String(n.id))}>Mark read</button>}</div></article>)}{!arr(data.notifications).length&&<p className="muted">Inbox is clear.</p>}</div></div>}

    {tab==='reservations'&&<div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Reservations</h3><button onClick={()=>loadTab(tab)}>Refresh reservations</button></div><Records rows={reservations} empty="No reservations returned. If this is unexpected, refresh or check the staff account's reservation permissions." />{reservations.filter(r=>['confirmed','checked_in'].includes(String(r.status))).map(r=><div className="item" key={String(r.id)}><strong>{text(r.guest_name,'Guest')} · Booking {text(r.booking_reference)}</strong><p className="muted">Room {text(r.room_number||r.assigned_room_number)} · {text(r.check_in_date)} to {text(r.check_out_date)}</p>{r.status==='confirmed'&&<button className="primary" onClick={()=>action('stays/check-in-reservation','POST',{reservation_id:r.id,assigned_room_id:r.assigned_room_id||undefined,auto_assign:true})}>Check in guest</button>}</div>)}</div>}
    {tab==='rooms'&&<div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Room status</h3><button onClick={()=>loadTab(tab)}>Refresh rooms</button></div><Records rows={rooms} empty="No room records returned. Refresh or check the staff account's room permissions."/></div>}
    {tab==='frontdesk'&&<div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Front desk · In-house stays</h3><button onClick={()=>loadTab(tab)}>Refresh front desk</button></div><p className="muted">This view currently lists active stays. Reservation check-in is available in the Reservations tab.</p><Records rows={stays} empty="No guests currently checked in. Open Reservations to manage arrivals."/></div>}
    {tab==='restaurant'&&<div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Kitchen display & order progress</h3><button onClick={()=>loadTab(tab)}>Refresh KDS</button></div><p className="muted">Update KOT status through the hotel's restaurant workflow. Stock is deducted by the PMS when a ticket is marked served.</p>{kitchenTickets.length===0&&<p className="muted">No active kitchen tickets.</p>}{kitchenTickets.map(k=><article className="item" key={String(k.id)}><div className="row" style={{justifyContent:'space-between',flexWrap:'wrap'}}><strong>KOT {text(k.kot_number)} · {k.room_number?'Room '+k.room_number:k.table_number?'Table '+k.table_number:'Restaurant'}</strong><span className="pill">{text(k.status)}</span></div><p className="muted">Order {text(k.order_number)} · {text(k.order_type)} · {text(k.guest_instructions,'No special instructions')}</p><Records rows={arr(k.items)} empty="No item details."/><div className="row" style={{flexWrap:'wrap'}}>{(k.status==='new'?['preparing','ready']:k.status==='preparing'?['ready']:['served']).map(s=><button className="primary" key={s} onClick={()=>action('restaurant/kds/' + String(k.id) + '/status','PATCH',{status:s})}>{title(s)}</button>)}</div></article>)}</div>}

    {tab==='housekeeping'&&<div className="card"><div className="row" style={{justifyContent:'space-between'}}><h3>Housekeeping workboard</h3><button onClick={()=>loadTab(tab)}>Refresh board</button></div><div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))'}}>{['dirty','cleaning','inspection_required','clean','blocked'].map(k=><div className="item" key={k}><strong>{title(k)}</strong><div>{arr(obj(data.board)[k]).length}</div></div>)}</div><Records rows={tasks} empty="No open housekeeping tasks." />{tasks.map(t=><div className="item" key={String(t.id)}><strong>Room {text(t.room_number)} · {text(t.task_type,'Cleaning')}</strong><p className="muted">{text(t.notes,'No notes')} · {text(t.status)}</p><div className="row" style={{flexWrap:'wrap'}}>{(t.status==='dirty'?['cleaning','cleaned']:t.status==='cleaning'?['cleaned']:['inspected']).map(s=><button className="primary" key={s} onClick={()=>markHousekeeping(t,s)}>{title(s)}</button>)}</div></div>)}</div>}

    {tab==='maintenance'&&<div className="card"><h3>Maintenance tickets</h3><div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))'}}><div className="field"><label>Ticket title</label><input value={taskTitle} onChange={e=>setTaskTitle(e.target.value)} placeholder="e.g. AC not cooling"/></div><div className="field"><label>Room ID (optional)</label><input value={taskRoom} onChange={e=>setTaskRoom(e.target.value)} placeholder="Room database ID"/></div><div className="field"><label>Priority</label><select value={taskPriority} onChange={e=>setTaskPriority(e.target.value)}><option>low</option><option>medium</option><option>high</option><option>urgent</option></select></div></div><div className="field"><label>Description</label><textarea value={taskNotes} onChange={e=>setTaskNotes(e.target.value)}/></div><button className="primary" disabled={!taskTitle.trim()||busy} onClick={async()=>{const r=await action('maintenance/tickets','POST',{title:taskTitle,room_id:taskRoom||null,priority:taskPriority,description:taskNotes});if(r){setTaskTitle('');setTaskRoom('');setTaskNotes('')}}}>Create maintenance ticket</button><Records rows={tickets} empty="No active maintenance tickets." />{tickets.map(t=><div className="item" key={String(t.id)}><strong>{text(t.title,'Maintenance')} · Room {text(t.room_number)}</strong><p>{text(t.description,'')}</p><div className="row" style={{flexWrap:'wrap'}}>{['in_progress','waiting_parts','completed'].filter(s=>s!==t.status).map(s=><button key={s} onClick={()=>updateTicket(t,s)}>{title(s)}</button>)}</div></div>)}</div>}

    {tab==='roomqr'&&<div className="card"><div className="row" style={{justifyContent:'space-between',flexWrap:'wrap'}}><div><h3>Room QR management</h3><p className="muted">Generate, inspect, enable, disable, regenerate and print guest QR posters. Regeneration invalidates the old printed QR.</p></div><button onClick={()=>loadTab(tab)}>Refresh</button></div><div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(135px,1fr))'}}>{Object.entries(obj(data.summary)).map(([k,v])=><div className="item" key={k}><div className="muted">{title(k)}</div><strong>{String(v)}</strong></div>)}</div>{data.hotel?.logo_data_url&&<img src={String(data.hotel.logo_data_url)} alt={String(data.hotel.name||'Hotel')+' logo'} style={{maxWidth:120,maxHeight:60,objectFit:'contain',marginBottom:8}}/>}<p className="muted">Portal: {text(data.portal_base_url,'Not configured')} · LAN {data.lan_enabled?'enabled':'disabled'} · Cloud {data.portal_cloud?'active':'not active'}</p>{data.portal_warning&&<div className="error">{String(data.portal_warning)}</div>}<div className="row" style={{flexWrap:'wrap',margin:'12px 0'}}><button className="primary" disabled={!selected.length||busy} onClick={generateSelected}>Generate selected ({selected.length})</button><button onClick={()=>action('room-qr/generate-all')}>Generate all missing</button><button onClick={async()=>{try{const result=await api('room-qr/diagnostics');setData(p=>({...p,...result}));setNotice('Room QR diagnostics refreshed.')}catch(e){setError(e instanceof Error?e.message:'Diagnostics failed.')}}}>Run QR diagnostics</button><button onClick={()=>printQrPosters()}>Print all QR posters</button></div>{data.checks&&<div className="item"><strong>QR diagnostics</strong>{arr(data.checks).map((c,i)=><div key={String(c.key||i)} className="row" style={{justifyContent:'space-between',padding:'5px 0'}}><span>{text(c.label)}</span><span className="pill">{c.ok?'OK':'Check'} · {text(c.detail)}</span></div>)}</div>}<div className="field"><label>Filter rooms</label><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search room number"/></div><div className="list">{visibleRooms.map(room=><article className="item" key={String(room.room_id)}><div className="row" style={{justifyContent:'space-between',flexWrap:'wrap'}}><label><input type="checkbox" checked={selected.includes(String(room.room_id))} onChange={e=>setSelected(p=>e.target.checked?[...p,String(room.room_id)]:p.filter(x=>x!==String(room.room_id)))}/> Room {text(room.room_number)}</label><span className="pill">{text(room.qr_status)}</span></div><div className="muted">Floor {text(room.floor)} · {text(room.operational_status)} · Housekeeping {text(room.housekeeping_status)}</div>{room.portal_url&&<p><a href={String(room.portal_url)} target="_blank" rel="noreferrer">Open guest portal link</a></p>}<div className="row" style={{flexWrap:'wrap'}}>{room.qr_status==='not_generated'?<button onClick={()=>action('room-qr/generate','POST',{room_id:room.room_id})}>Generate QR</button>:<>{qrImages[String(room.room_id||room.id)]?<img src={qrImages[String(room.room_id||room.id)]} alt={'Room ' + String(room.room_number) + ' QR code'} style={{width:132,height:132,objectFit:'contain',background:'#fff',padding:5,borderRadius:8}}/>:<span className="muted">Preparing QR preview…</span>}<button onClick={()=>printQrPosters(room)}>Print poster</button><button onClick={()=>action('room-qr/' + String(room.room_id),'PATCH',{is_active:Number(room.is_active)!==1})}>{Number(room.is_active)===1?'Disable':'Enable'}</button><button onClick={()=>{if(confirm('Regenerate this QR? The old printed code will stop working.'))action('room-qr/' + String(room.room_id) + '/regenerate')}}>Regenerate</button></>}</div></article>)}</div></div>}
    <div className="footer-brand">Nexuzy PMS Cloud · Developed by Nexuzy Lab</div>
  </main>;
}
