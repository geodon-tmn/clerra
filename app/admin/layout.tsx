import Link from "next/link";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Admin portal: Clerra staff only (ADM-07). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser(["admin", "reviewer"]);
  return (
    <div className="admin">
      <header className="admin-bar">
        <div className="admin-bar-inner">
          <Link href="/admin" aria-label="Clerra admin home" style={{ textDecoration: "none" }}><Logo /></Link>
          <span className="badge badge-muted">{user.role === "admin" ? "Admin" : "Reviewer"}</span>
          <nav aria-label="Admin">
            <NavLink href="/admin" exact>Businesses</NavLink>
            {user.role === "admin" && <NavLink href="/admin/leads">Sign-ups</NavLink>}
            {user.role === "admin" && <NavLink href="/admin/settings">Settings</NavLink>}
            <NavLink href="/lab">Lab</NavLink>
            <form action="/signout" method="post" style={{ display: "inline" }}>
              <button type="submit" className="btn btn-quiet">Sign out</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </div>
  );
}
