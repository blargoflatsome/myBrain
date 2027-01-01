// Small conveniences remembered on this device only (a fold-out left open, a chosen period). Storage can be blocked
// (a private window), so reading and writing never fail: the choice just isn't remembered.

type StorageLifetime = 'local' | 'session'

function storageFor(lifetime: StorageLifetime): Storage {
  return lifetime === 'session' ? sessionStorage : localStorage
}

/** The saved text, or null when there is none or storage is blocked. */
export function readKey(key: string, lifetime: StorageLifetime = 'local'): string | null {
  try {
    return storageFor(lifetime).getItem(key)
  } catch {
    return null
  }
}

function saveKey(key: string, value: string | null, lifetime: StorageLifetime): boolean {
  try {
    const storage = storageFor(lifetime)
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** Save a value on this device, or remove it with null. */
export function writeKey(key: string, value: string | null): void {
  saveKey(key, value, 'local')
}

/** Save a value for this browser session, returning false if storage is blocked. */
export function writeSessionKey(key: string, value: string | null): boolean {
  return saveKey(key, value, 'session')
}

/** A saved JSON value, or null when there is none, it can't be read, or storage is blocked. */
export function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(readKey(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

/** Save a value as JSON; null removes it. */
export function writeJson(key: string, value: unknown): void {
  writeKey(key, value === null ? null : JSON.stringify(value))
}

/** SPEC §8 Sign out: forget everything this app remembered on this device. */
export function clearAppKeys(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('my-brain') || key === 'focus-timer') localStorage.removeItem(key)
    }
  } catch {
    // Storage blocked: nothing was remembered.
  }
}
