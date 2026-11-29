export const metadata = { title: 'Privacy · Better RSS' };

export default function Privacy() {
  return (
    <main>
      <h1>Privacy</h1>
      <p>
        Better RSS stores your email address if you sign up with email, the Apple or Google account identifier if you
        use either, your username and nickname, the feeds you follow and any tags on them, and the articles you
        bookmark or like, including your collections, your text settings, and where you left off in your timeline. It
        does not keep a history of what you read.
      </p>
      <p>
        When you open an article, Better RSS fetches that page on its servers to show a readable version, keeps that
        copy for up to 30 days, and always links to the original. Articles you bookmark are also saved on your phone so
        you can read them offline; they are deleted when you remove the bookmark, log out or delete your account.
        Pictures in cards and articles load directly from the publisher.
      </p>
      <p>
        Usage events (opening the app, following a feed, saving an article) go to PostHog in the United States. Events
        carry no article titles, no web addresses, no search text and no IP address. Crash reports (the error message
        and where it happened) go to the same place.
      </p>
      <p>
        If you import an OPML file, it is read on your phone and only the feed addresses in it are sent to us. We do not
        use tracking or show ads, and nothing here is sold or shared for advertising.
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
