/** Provider configuration is read at request time; never fall back to a source-code ID. */
export function jamendoClientId(env: { JAMENDO_CLIENT_ID?: string } = process.env): string | null {
  return env.JAMENDO_CLIENT_ID?.trim() || null;
}
