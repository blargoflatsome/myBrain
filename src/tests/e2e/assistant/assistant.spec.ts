import { expect, test, type Page } from '@playwright/test'
import { FakeSupabase } from '../support/fakeSupabase'
import { messages as msg } from '../../../messages'

// SPEC §10 Assistant connector: the consent page Supabase's OAuth server sends me to, and Connected assistants.
let server: FakeSupabase
const CALLBACK = 'https://assistant.example/callback'

test.beforeEach(async ({ page }) => {
  server = new FakeSupabase()
  await server.install(page)
  await page.route(`${CALLBACK}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Back at the assistant</title>' }))
})
const calls = (name: string) => server.rpcArgs.filter((c) => c.name === name)

/** Supabase's answers for one authorization: its details, and what consenting answers. */
async function authorization(page: Page, decisions: string[] = [], redirectUri = CALLBACK) {
  await page.route('**/auth/v1/oauth/authorizations/auth-1', (route) =>
    route.fulfill({ json: { authorization_id: 'auth-1', redirect_uri: redirectUri, scope: 'email', client: { id: 'claude-client', name: 'Claude', uri: '', logo_uri: '' }, user: { id: 'u', email: 'e' } } }),
  )
  await page.route('**/auth/v1/oauth/authorizations/auth-1/consent', (route) => {
    const action = (route.request().postDataJSON() as { action: string }).action
    decisions.push(action)
    return route.fulfill({ json: { redirect_url: action === 'approve' ? `${CALLBACK}?code=abc` : `${CALLBACK}?error=access_denied` } })
  })
}

test.describe('SPEC §10 The consent page', () => {
  test('Allow saves what I chose for the assistant first, then sends me back to it signed in', async ({ page }) => {
    const decisions: string[] = []
    await authorization(page, decisions)
    server.rpcResults.has_assistant_grant = false
    await page.goto('/oauth/consent?authorization_id=auth-1')
    await expect(page.getByRole('heading', { name: msg.assistantConsent.heading('Claude') })).toBeVisible()
    // See my things is always on; Add and change starts on, Delete off.
    await expect(page.getByTestId('consent-see')).toBeChecked()
    await expect(page.getByTestId('consent-see')).toBeDisabled()
    await expect(page.getByTestId('consent-write')).toBeChecked()
    await expect(page.getByTestId('consent-delete')).not.toBeChecked()
    await page.getByTestId('consent-delete').check()
    await page.getByTestId('consent-allow').click()
    await expect(page).toHaveURL(`${CALLBACK}?code=abc`)
    expect(calls('save_assistant_grant').map((c) => c.args)).toEqual([{ client: 'claude-client', client_name: 'Claude', can_write: true, can_delete: true }])
    expect(decisions).toEqual(['approve'])
    expect(server.rpcProblems).toEqual([])
  })

  for (const [what, redirectUri, site, warned] of [
    ['a known assistant’s site shows no warning', 'https://claude.ai/api/mcp/auth_callback', 'claude.ai', false],
    ['any other site gets the warning', 'https://claude-ai.example/callback', 'claude-ai.example', true],
  ] as const) {
    test(`it says which site the assistant sends me back to: ${what}`, async ({ page }) => {
      await authorization(page, [], redirectUri)
      server.rpcResults.has_assistant_grant = false
      await page.goto('/oauth/consent?authorization_id=auth-1')
      await expect(page.getByTestId('consent-site')).toHaveText(msg.assistantConsent.sendsBack(site))
      await expect(page.getByTestId('consent-unknown-site')).toHaveCount(warned ? 1 : 0)
    })
  }

  test('Deny tells the assistant no and saves nothing', async ({ page }) => {
    const decisions: string[] = []
    await authorization(page, decisions)
    server.rpcResults.has_assistant_grant = false
    await page.goto('/oauth/consent?authorization_id=auth-1')
    await page.getByTestId('consent-deny').click()
    await expect(page).toHaveURL(`${CALLBACK}?error=access_denied`)
    expect(calls('save_assistant_grant')).toEqual([])
    expect(decisions).toEqual(['deny'])
  })

  test('an assistant I already allowed goes straight through with what I chose before', async ({ page }) => {
    const decisions: string[] = []
    await authorization(page, decisions)
    server.rpcResults.has_assistant_grant = true
    await page.goto('/oauth/consent?authorization_id=auth-1')
    await expect(page).toHaveURL(`${CALLBACK}?code=abc`)
    expect(calls('save_assistant_grant')).toEqual([])
    expect(decisions).toEqual(['approve'])
  })
})

test.describe('SPEC §10 Connected assistants', () => {
  test('Connect Claude gives the connector address and Claude’s client id to copy, open while none is connected', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    server.rpcResults.my_assistants = []
    await page.goto('/account')
    const connect = page.getByTestId('connect-claude')
    await expect(connect).toHaveAttribute('open', '')
    await expect(connect.getByTestId('connector-address')).toHaveText(new URL('/mcp', page.url()).href)
    await expect(connect.getByTestId('connector-client-id')).toHaveText('test-claude-client')

    await connect.getByRole('button', { name: msg.connectedAssistants.copyLabel(msg.connectedAssistants.clientIdName) }).click()
    await expect(connect.getByRole('status')).toHaveText(msg.connectedAssistants.copied(msg.connectedAssistants.clientIdName))
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('test-claude-client')
  })

  test('lists what each assistant may do; Disconnect asks first, then ends my choice and its sign-in', async ({ page }) => {
    const revoked: string[] = []
    await page.route('**/auth/v1/user/oauth/grants**', (route) => {
      revoked.push(new URL(route.request().url()).searchParams.get('client_id') ?? '')
      return route.fulfill({ status: 204, body: '' })
    })
    server.rpcResults.my_assistants = [{ client_id: 'claude-client', client_name: 'Claude', can_write: true, can_delete: false, created_at: '2026-11-30T12:00:00Z' }]
    await page.goto('/account')
    const row = page.getByTestId('connected-assistant')
    await expect(row).toContainText('Claude')
    await expect(row).toContainText(msg.connectedAssistants.canWrite)
    await expect(row).not.toContainText(msg.connectedAssistants.canDelete)

    await row.getByRole('button', { name: msg.connectedAssistants.disconnectLabel('Claude') }).click()
    const confirm = page.getByRole('alertdialog')
    await confirm.getByRole('button', { name: msg.connectedAssistants.keep }).click()
    expect(calls('disconnect_assistant')).toEqual([])

    await row.getByRole('button', { name: msg.connectedAssistants.disconnectLabel('Claude') }).click()
    await confirm.getByRole('button', { name: msg.connectedAssistants.confirm }).click()
    await expect(row).toHaveCount(0)
    expect(calls('disconnect_assistant').map((c) => c.args)).toEqual([{ client: 'claude-client' }])
    await expect.poll(() => revoked).toEqual(['claude-client'])
  })

  test("each assistant's fold-out lists what it changed, and only what it changed", async ({ page }) => {
    server.rpcResults.my_assistants = [
      { client_id: 'claude-client', client_name: 'Claude', can_write: true, can_delete: false, created_at: '2026-11-30T12:00:00Z' },
      { client_id: 'other-client', client_name: 'Other assistant', can_write: true, can_delete: false, created_at: '2026-11-30T12:00:00Z' },
    ]
    server.rpcResults.my_assistant_actions = [
      { client_id: 'claude-client', tool: 'create_task', summary: msg.assistantLog.added('task', 'Call the dentist'), created_at: '2026-12-01T15:00:00Z' },
      { client_id: 'claude-client', tool: 'complete_task', summary: msg.assistantLog.completed('Call the dentist'), created_at: '2026-12-01T16:00:00Z' },
    ]
    await page.goto('/account')
    const [claude, other] = [page.getByTestId('connected-assistant').first(), page.getByTestId('connected-assistant').last()]
    await claude.getByText(msg.connectedAssistants.changesHeading(2)).click()
    await expect(claude.getByTestId('assistant-change')).toHaveCount(2)
    await expect(claude.getByTestId('assistant-change').first()).toContainText(msg.assistantLog.added('task', 'Call the dentist'))
    await expect(claude.getByTestId('assistant-change').last()).toContainText(msg.assistantLog.completed('Call the dentist'))
    await other.getByText(msg.connectedAssistants.changesHeading(0)).click()
    await expect(other).toContainText(msg.connectedAssistants.changesNone)
  })
})
