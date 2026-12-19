"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app", label: "Home", exact: true, icon: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /> },
  { href: "/app/receipts", label: "Receipts", icon: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></> },
  { href: "/app/approve", label: "Approve", icon: <><path d="M9 11l3 3 8-8" /><path d="M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11" /></> },
  { href: "/app/exports", label: "Exports", icon: <><path d="M12 4v12" /><path d="M7 11l5 5 5-5" /><path d="M4 20h16" /></> },
  { href: "/app/account", label: "Account", icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></> },
];

function useActive() {
  const path = usePathname();
  return (t: (typeof TABS)[number]) => (t.exact ? path === t.href : path.startsWith(t.href));
}

const Icon = ({ children, size = 24 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Bottom tabs of the customer app on phones and small tablets. */
export function TabBar() {
  const isActive = useActive();
  return (
    <nav className="tabbar" aria-label="App">
      <ul>
        {TABS.map((t) => (
          <li key={t.href}>
            <Link href={t.href} aria-current={isActive(t) ? "page" : undefined}>
              <Icon>{t.icon}</Icon>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The same sections as a top navigation bar on wider screens. */
export function TopNav() {
  const isActive = useActive();
  return (
    <nav className="app-topnav" aria-label="App">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={isActive(t) ? "page" : undefined}>
          <Icon size={18}>{t.icon}</Icon>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
