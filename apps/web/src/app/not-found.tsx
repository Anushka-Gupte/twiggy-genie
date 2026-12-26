import { ErrorStatePanel } from '@/components/NavigationChrome';

export default function NotFoundPage() {
  return (
    <ErrorStatePanel
      title="Page not found"
      message="We couldn't find that Twiggy Genie page. It may have moved or the URL may be mistyped."
      primaryHref="/"
      primaryLabel="Back to Discover"
    />
  );
}
