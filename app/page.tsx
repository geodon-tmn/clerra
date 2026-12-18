import Link from "next/link";

export default function Home() {
  return (
    <main className="lab">
      <header className="lab-head">
        <h1>Clerra</h1>
        <p>Internal build. The public website comes in milestone 6.</p>
      </header>
      <section className="card">
        <h2>Tools</h2>
        <ul>
          <li><Link href="/lab">Extraction lab</Link>: read a receipt with each model, correct it, save the answer key.</li>
          <li>Scorecard: run <code>npm run scorecard</code> in the Replit shell to score every test receipt.</li>
        </ul>
      </section>
    </main>
  );
}
