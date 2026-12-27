export default function ExtensionPage() {
  const { version } = chrome.runtime.getManifest();

  return (
    <main className="settings-page">
      <header className="page-heading">
        <h1>Extension</h1>
        <p>AutoApplyAgent {version}</p>
      </header>
      <section className="card space-y-4 p-5">
        <h2>Install a local build</h2>
        <ol className="list-decimal space-y-3 pl-5 font-serif text-sm">
          <li>Run <code>npm run build</code> from the AutoApplyAgent project folder.</li>
          <li>Open <code>chrome://extensions</code> in Chrome or <code>vivaldi://extensions</code> in Vivaldi.</li>
          <li>Turn on <strong>Developer mode</strong>, select <strong>Load unpacked</strong>, and choose <code>.output/chrome-mv3</code> inside the project folder.</li>
          <li>Open AutoApplyAgent from the browser’s Extensions menu.</li>
        </ol>
        <p className="text-sm text-slate-600">After a new build, open the Extensions page and click Reload on AutoApplyAgent.</p>
      </section>
    </main>
  );
}
