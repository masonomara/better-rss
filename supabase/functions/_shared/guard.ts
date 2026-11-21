export function hasSpikeKey(req: Request, secret: string | undefined): boolean {
  const sent = req.headers.get('x-spike-key');
  return Boolean(secret) && sent === secret;
}
