import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

// A full page load drops the pages the router cached for the previous session.
export function loadPageForNewSession(path: string) {
  window.location.assign(path);
}
