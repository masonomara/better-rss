export default function Page() {
  return (
    <main>
      <h1>Better RSS</h1>
      <p>
        A calm, chronological RSS reader with discovery. Search for a site or paste its link, follow what you like, and
        read it newest first. It&rsquo;s in beta on TestFlight.
      </p>
      <p>
        <a href="/rss">What is RSS?</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> ·{' '}
        <a href="/contact">Contact</a>
      </p>
      <p>
        Better RSS is made by Mason O&rsquo;Mara. Its servers fetch RSS and Atom feeds on behalf of readers who
        subscribed to them, so phones don&rsquo;t have to. Requests identify themselves as BetterRSS/0.1. We respect
        robots.txt and requests to stop; to have a feed excluded or fetched less often, write to{' '}
        <a href="mailto:mason.omara@gmail.com">mason.omara@gmail.com</a>.
      </p>
    </main>
  );
}
