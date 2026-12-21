import Header from "@/components/header";
export default function NotFound() {
  return (
    <div className="page-shell">
      <Header />
      <main id="main" className="not-found">
        <div className="eyebrow">404 / A loose page</div>
        <h1>This profile isn’t here.</h1>
        <p>
          The address may have changed, or this profile hasn’t been published
          yet.
        </p>
        <a href="/" className="button primary">
          Back to Patch People ↗
        </a>
      </main>
    </div>
  );
}
