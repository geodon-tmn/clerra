import { appContext } from "@/lib/app";

export default async function Account() {
  const { user, client } = await appContext();
  return (
    <>
      <header className="app-head"><h1 className="display">Account</h1></header>
      <section className="card app-narrow">
        <ul className="list">
          <li><div className="muted small">Name</div>{user.name}</li>
          <li><div className="muted small">Email</div>{user.email}</li>
          <li><div className="muted small">Business</div>{client?.name}</li>
          <li><div className="muted small">Your role</div>{user.role === "owner" ? "Owner" : "Staff"}</li>
          <li>
            <div className="muted small">Before entries are exported</div>
            {client?.approvalMode === "automatic" ? "Included automatically once checked" : "You approve them first"}
          </li>
        </ul>
      </section>
      <form action="/signout" method="post" className="app-mobile-only">
        <button type="submit" className="btn btn-block">Sign out</button>
      </form>
    </>
  );
}
