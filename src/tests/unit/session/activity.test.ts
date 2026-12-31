// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeServer } from '../../support/fakeServer'
import { noteActive, NOTE_ACTIVE_EVERY_MS } from '@/session/activity'

describe('SPEC §4 Inactive accounts: using the app keeps my account, told to the server at most hourly', () => {
  let server: FakeServer
  let stop: () => void
  const noted = () => server.calls.filter((c) => c.fn === 'note_active').length

  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))
    server = new FakeServer()
    stop = server.use()
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
  })

  it('notes a start, skips comebacks within the hour, and notes again after it', async () => {
    await noteActive('alice')
    vi.advanceTimersByTime(NOTE_ACTIVE_EVERY_MS - 1000)
    await noteActive('alice')
    expect(noted()).toBe(1)
    vi.advanceTimersByTime(1000)
    await noteActive('alice')
    expect(noted()).toBe(2)
  })

  it('tries again next time when offline, without a message', async () => {
    server.isOnline = false
    await expect(noteActive('alice')).resolves.toBeUndefined()
    server.isOnline = true
    await noteActive('alice')
    expect(noted()).toBe(1)
  })

  it('notes another account signing in on this device', async () => {
    await noteActive('alice')
    await noteActive('bob')
    expect(noted()).toBe(2)
  })
})
