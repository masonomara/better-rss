export const metadata = { title: 'What is RSS? · Better RSS' };

export default function Rss() {
  return (
    <main>
      <h1>What is RSS?</h1>
      <p>
        Most sites publish a feed: a list of their newest posts in a format apps can read. RSS is the
        name for it. You follow a feed, and a reader like Better RSS shows what it publishes, newest
        first. Nobody chooses for you and nothing is ranked.
      </p>
      <p>Paste any site&rsquo;s address into Better RSS and it finds the feed for you.</p>

      <h2>Make sure your blog works</h2>
      <p>If you publish a site, four things make it work with Better RSS:</p>
      <ol>
        <li>
          Advertise the feed in your page head:{' '}
          <code>{'<link rel="alternate" type="application/rss+xml" href="/feed">'}</code>
        </li>
        <li>Serve a feed at a common address such as <code>/feed</code> or <code>/rss.xml</code>.</li>
        <li>Use full web addresses for links and images.</li>
        <li>
          Give every item a real <code>pubDate</code> (RSS) or <code>published</code> (Atom) date, so posts
          sort where they belong.
        </li>
      </ol>
      <p>To test it, paste your site into Better RSS. If it finds your feed, readers can follow you.</p>
    </main>
  );
}
