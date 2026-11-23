export const metadata = { title: 'Privacy · Better RSS' };

export default function Privacy() {
  return (
    <main>
      <h1>Privacy</h1>
      <p>
        Better RSS stores the feeds you follow, the articles you bookmark or favorite, and an anonymous account id that
        keeps them on your phone. It does not store a reading history beyond that.
      </p>
      <p>
        Usage events (opening the app, following a feed, saving an article) go to PostHog in the United States. Events
        carry no article titles, no web addresses and no IP address.
      </p>
      <p>
        Your data lives in Supabase. To have your account and everything in it deleted, write to{' '}
        <a href="mailto:mason.omara@gmail.com">mason.omara@gmail.com</a>.
      </p>
    </main>
  );
}
