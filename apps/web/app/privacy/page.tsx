export const metadata = { title: 'Privacy · Better RSS' };

export default function Privacy() {
  return (
    <main>
      <h1>Privacy</h1>
      <p>
        Better RSS stores your email address if you sign up with email, the Apple or Google account identifier if you
        use either, your username and nickname, the feeds you follow and any tags on them, and the articles you
        bookmark or like, including your collections. It does not store what you read.
      </p>
      <p>
        Usage events (opening the app, following a feed, saving an article) go to PostHog in the United States. Events
        carry no article titles, no web addresses, no search text and no IP address.
      </p>
      <p>
        We use these services to run the app: Supabase stores your data, PostHog counts usage, Apple and Google handle
        sign-in, an email provider sends your sign-in codes, and Cloudflare classifies public feeds by topic. Cloudflare
        only receives public feed details, never anything about you.
      </p>
      <p>
        You can delete your account in the app (Profile, then Delete account). Everything above is deleted at once,
        including the Apple token. See <a href="/delete">how to delete your account</a>, or write to{' '}
        <a href="mailto:mason.omara@gmail.com">mason.omara@gmail.com</a>.
      </p>
    </main>
  );
}
