"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const I = ({ d }: { d: React.ReactNode }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);

export const ICONS = {
  home: <I d={<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />} />,
  documents: <I d={<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>} />,
  statement: <I d={<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 9h8M8 13h8M8 17h5" /></>} />,
  attention: <I d={<><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>} />,
  exports: <I d={<><path d="M12 4v11M7 10l5 5 5-5" /><path d="M4 20h16" /></>} />,
  suppliers: <I d={<><path d="M2 7h11v9H2zM13 10h4l3 3v3h-7" /><circle cx="6" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>} />,
  insights: <I d={<path d="M5 20V12M10 20V6M15 20v-9M20 20V4" />} />,
  settings: <I d={<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>} />,
  help: <I d={<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.5" /></>} />,
};

const MAIN = [
  { href: "/app", label: "Home", icon: ICONS.home, exact: true },
  { href: "/app/documents", label: "Documents", icon: ICONS.documents },
  { href: "/app/statement", label: "Statement", icon: ICONS.statement },
  { href: "/app/attention", label: "Needs attention", short: "Attention", icon: ICONS.attention, badge: true },
  { href: "/app/exports", label: "Exports", icon: ICONS.exports },
  { href: "/app/suppliers", label: "Suppliers", icon: ICONS.suppliers },
  { href: "/app/insights", label: "Insights", icon: ICONS.insights },
  { href: "/app/settings", label: "Settings", icon: ICONS.settings },
];
const PHONE = ["/app", "/app/documents", "/app/statement", "/app/attention", "/app/settings"];

function useActive() {
  const path = usePathname();
  return (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));
}

/** Sidebar links on wider screens. */
export function SideNav({ attention }: { attention: number }) {
  const active = useActive();
  return (
    <nav className="side-nav" aria-label="App">
      {MAIN.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active(t.href, t.exact) ? "page" : undefined}>
          {t.icon}
          <span>{t.label}</span>
          {t.badge && attention > 0 && <span className="count" aria-label={`${attention} need attention`}>{attention}</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Bottom tabs on phones. */
export function PhoneNav({ attention }: { attention: number }) {
  const active = useActive();
  return (
    <nav className="tabbar" aria-label="App">
      <ul>
        {MAIN.filter((t) => PHONE.includes(t.href)).map((t) => (
          <li key={t.href}>
            <Link href={t.href} aria-current={active(t.href, t.exact) ? "page" : undefined}>
              <span className="tab-icon">
                {t.icon}
                {t.badge && attention > 0 && <span className="count">{attention}</span>}
              </span>
              {t.short ?? t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
