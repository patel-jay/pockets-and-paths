import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="route-message" aria-labelledby="not-found-title">
      <Compass size={34} aria-hidden="true" />
      <h1 id="not-found-title">Page not found</h1>
      <p>Check the address or return to your overview.</p>
      <Link className="primary-button" to="/">
        <ArrowLeft size={17} />
        Return to overview
      </Link>
    </section>
  );
}
