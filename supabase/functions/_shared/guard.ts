export function hasSecret(req: Request, header: string, secret: string | undefined): boolean {
  return Boolean(secret) && req.headers.get(header) === secret;
}
