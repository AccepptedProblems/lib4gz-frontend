/**
 * The invite a person opened before signing in, so sign-in can bring them back to it.
 * Only the token is kept, never a path: a stored path would let a crafted value send a person
 * anywhere after sign-in. sessionStorage, so the invite stays with this tab and dies with it.
 */
const STORAGE_KEY = 'pending_invite';
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{20,64}$/;

export function rememberInvite(token: string): void {
  sessionStorage.setItem(STORAGE_KEY, token);
}

export function forgetInvite(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

/** Where to go after a successful sign-in. Takes the remembered invite, so it is used once. */
export function afterSignInCommands(): string[] {
  const token = sessionStorage.getItem(STORAGE_KEY);
  forgetInvite();
  return token && TOKEN_SHAPE.test(token) ? ['/invite', token] : ['/'];
}
