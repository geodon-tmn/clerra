import { TabBar } from "@/components/TabBar";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Customer app shell: one phone-width column with bottom tabs. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser(["owner", "staff"]);
  return (
    <div className="app">
      <main className="app-main">{children}</main>
      <TabBar />
    </div>
  );
}
