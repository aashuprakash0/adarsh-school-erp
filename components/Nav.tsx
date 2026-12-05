'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

const links = [
  ['/', 'Dashboard'],
  ['/students', 'Students'],
  ['/collect', 'Collect Fees'],
  ['/billing', 'Billing'],
  ['/setup', 'Setup'],
];

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [logoAvailable, setLogoAvailable] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setIsLoggedIn(Boolean(data.session));
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsLoggedIn(Boolean(session));
    });
    return () => subscription.unsubscribe();
  }, []);

  if (path.startsWith('/login')) return null;
  if (path.startsWith('/receipt') && !isLoggedIn) return null;

  return (
    <nav className="nav noprint">
      <Link
        href="/"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          textDecoration: 'none',
          color: 'inherit',
          background: 'transparent',
          padding: 0,
        }}
      >
        {logoAvailable && (
          <img
            src="/logo.png"
            alt="Logo"
            onError={() => setLogoAvailable(false)}
            style={{
              height: 28,
              width: 28,
              objectFit: 'contain',
              borderRadius: '50%',
              background: '#ffffff',
              padding: 1,
            }}
          />
        )}
        <strong>Adarsh Avasiya School</strong>
      </Link>

      {links.map(([href, label]) => {
        const isActive =
          href === '/'
            ? path === '/' || path.startsWith('/class')
            : path.startsWith(href);
        return (
          <Link key={href} href={href} className={isActive ? 'active' : ''}>
            {label}
          </Link>
        );
      })}

      <button
        className="btn secondary"
        style={{ marginLeft: 'auto' }}
        onClick={async () => {
          await supabase.auth.signOut();
          router.push('/login');
          router.refresh();
        }}
      >
        Log out
      </button>
    </nav>
  );
}