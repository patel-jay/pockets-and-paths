import { AlertTriangle, RotateCcw } from 'lucide-react';

export function RouteErrorPage() {
  return (
    <main className="route-error" aria-labelledby="route-error-title">
      <section className="route-message">
        <AlertTriangle size={34} aria-hidden="true" />
        <h1 id="route-error-title">Couldn’t open this page</h1>
        <p>Reload the app to try again.</p>
        <button className="primary-button" type="button" onClick={() => window.location.reload()}>
          <RotateCcw size={17} />
          Reload the app
        </button>
      </section>
    </main>
  );
}
