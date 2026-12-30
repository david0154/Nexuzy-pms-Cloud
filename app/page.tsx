import Link from 'next/link';

export default function HomePage() {
  return (
    <main>
      <div className="topbar">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/nexuzy-pms-logo.svg" alt="Nexuzy PMS" className="logo" />
        <div className="row">
          <Link href="/staff"><button type="button">Remote staff</button></Link>
          <Link href="/admin"><button type="button" className="gold">Cloud admin</button></Link>
        </div>
      </div>
      <section className="wrap hero">
        <div className="pill">Nexuzy PMS Cloud</div>
        <h1>Secure hotel communication, without opening your PMS to the internet</h1>
        <p>Nexuzy PMS Cloud connects native hotel PMS installations, authorized remote staff and internet Room QR guests.</p>
        <p>Your hotel computer starts every connection outward. No router port forwarding is needed.</p>
        <p className="muted">Hotel business data stays in the local hotel database. Cloud infrastructure keeps only short-lived routing state. Developed by Nexuzy Lab.</p>
        <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
          <Link href="/admin"><button type="button" className="gold">Open Nexuzy Lab admin</button></Link>
          <Link href="/staff"><button type="button">Open remote staff portal</button></Link>
        </div>
      </section>
      <section className="wrap grid">
        <div className="card">
          <h3>Outbound hotel connection</h3>
          <p className="muted">The native PMS polls Nexuzy PMS Cloud over signed HTTPS. It works across multiple routers, separate internet lines and guest Wi-Fi isolation.</p>
        </div>
        <div className="card">
          <h3>Remote staff access</h3>
          <p className="muted">Remote staff sign in with their own PMS account. Every action still passes the native PMS permission checks.</p>
        </div>
        <div className="card">
          <h3>Internet Room QR</h3>
          <p className="muted">Guest sessions stay bound to the active stay. Checkout ends old sessions and refuses old guest tokens.</p>
        </div>
      </section>
      <footer className="footer-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/nexuzy-pms-logo.svg" alt="Nexuzy PMS" />
        Powered by Nexuzy PMS · Developed by Nexuzy Lab
      </footer>
    </main>
  );
}
