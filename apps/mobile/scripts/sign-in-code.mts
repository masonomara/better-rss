// `pnpm dev:code [email]`: prints, and copies, the newest sign-in code the local Supabase emailed.
import { execFileSync } from 'node:child_process';

const MAILPIT = 'http://127.0.0.1:54324'; // the Supabase CLI's default
const SUBJECT = 'Your Better RSS code'; // supabase/config.toml, [auth.email.template.*]
const to = process.argv[2]?.toLowerCase();

type Message = { Subject: string; To: { Address: string }[] | null; Snippet: string };

const { messages } = (await fetch(`${MAILPIT}/api/v1/messages?limit=50`)
  .then((res) => res.json())
  .catch(() => {
    console.error(`Mailpit isn't answering at ${MAILPIT}. Is local Supabase running (supabase start)?`);
    process.exit(1);
  })) as { messages: Message[] };

// Newest first. The preview text holds the code: "Enter this code in the app to continue: 123456".
const code = messages
  .filter((m) => m.Subject === SUBJECT && (!to || m.To?.some((r) => r.Address.toLowerCase() === to)))
  .map((m) => /\b\d{6}\b/.exec(m.Snippet)?.[0])
  .find(Boolean);

if (!code) {
  console.error(`No sign-in code${to ? ` for ${to}` : ''} in Mailpit (${MAILPIT}).`);
  process.exit(1);
}
console.log(code);
try {
  execFileSync('pbcopy', { input: code });
  console.error('(copied)');
} catch {}
