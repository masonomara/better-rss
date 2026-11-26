export const metadata = { title: 'Delete your account · Better RSS' };

export default function Delete() {
  return (
    <main>
      <h1>Delete your account</h1>
      <p>In the app, open Profile, then Delete account, and confirm. It takes effect at once.</p>
      <p>
        This deletes your username, the feeds you follow and their tags, your bookmarks, collections and likes.
        If you signed in with Apple, the connection to your Apple ID is revoked too.
      </p>
      <p>
        If you can&rsquo;t open the app, write to <a href="mailto:mason.omara@gmail.com">mason.omara@gmail.com</a>{' '}
        from the address on your account and we will delete it.
      </p>
    </main>
  );
}
