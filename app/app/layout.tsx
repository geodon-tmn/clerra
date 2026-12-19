import Link from "next/link";
import { Logo } from "@/components/Logo";
import { TabBar, TopNav } from "@/components/TabBar";
import { appContext } from "@/lib/app";

export const dynamic = "force-dynamic";

/**
 * Customer app shell (POR-01). Phones: one column with bottom tabs.
 * Wider screens: a top bar with the same sections and a wider, multi-column page.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, client } = await appContext();
  return (
    <div className="app">
      <header className="app-top">
        <div className="app-top-inner">
          <Link href="/app" aria-label="Clerra home" style={{ textDecoration: "none" }}><Logo /></Link>
          <span className="app-top-biz">{client?.name}</span>
          <TopNav />
          <span className="app-top-user">{user.name}</span>
          <form action="/signout" method="post">
            <button type="submit" className="btn btn-quiet">Sign out</button>
          </form>
        </div>
      </header>
      <main className="app-main">{children}</main>
      <TabBar />
    </div>
  );
}
