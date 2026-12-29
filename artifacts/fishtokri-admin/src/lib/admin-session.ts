export type AdminSession = {
  role?: string;
  [key: string]: unknown;
} | null;

let cachedSession: AdminSession | undefined;
let sessionRequest: Promise<AdminSession> | null = null;
let sessionVersion = 0;

export function getCachedAdminSession(): AdminSession | undefined {
  return cachedSession;
}

export function loadAdminSession(): Promise<AdminSession> {
  if (cachedSession !== undefined) return Promise.resolve(cachedSession);
  if (sessionRequest) return sessionRequest;

  const requestVersion = sessionVersion;
  sessionRequest = fetch("/api/auth/session", { credentials: "same-origin" })
    .then(async (response) => response.ok ? response.json() : null)
    .then((result) => {
      if (requestVersion === sessionVersion) {
        cachedSession = result?.admin ?? null;
      }
      return cachedSession ?? null;
    })
    .catch(() => {
      if (requestVersion === sessionVersion) cachedSession = null;
      return cachedSession ?? null;
    })
    .finally(() => {
      if (requestVersion === sessionVersion) sessionRequest = null;
    });

  return sessionRequest;
}

export function setAdminSession(admin: AdminSession): void {
  sessionVersion += 1;
  cachedSession = admin;
  sessionRequest = null;
}

export function clearAdminSessionCache(): void {
  sessionVersion += 1;
  cachedSession = undefined;
  sessionRequest = null;
}
