// Walks the Connections, event sharing and Shared Vaults flows against the real DEV backend as the test accounts from
// `npm run dev:accounts`, through the same server calls the app makes. Prints ✔/✘ per step and tidies up after.
// Never runs against production. Run: npm run test:flows
import { createClient } from '@supabase/supabase-js'
import { TEST_USERS, devEnv } from './dev-env.mjs'

const env = devEnv()
if (!env.DEV_TEST_PASSWORD) {
  console.error('✘ No test accounts yet. Run npm run dev:accounts first.')
  process.exit(1)
}
const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const [A, B, C] = TEST_USERS
let failures = 0
function check(ok, rule, detail = '') {
  if (ok) console.log(`✔ ${rule}`)
  else {
    failures++
    console.log(`✘ ${rule}${detail ? ` (${detail})` : ''}`)
  }
}
async function signIn(u) {
  const c = client()
  const { data, error } = await c.auth.signInWithPassword({ email: u.email, password: env.DEV_TEST_PASSWORD })
  if (error) {
    console.error(`✘ Couldn't sign in as ${u.name}: ${error.message}. Is email sign-in turned on for the dev project?`)
    process.exit(1)
  }
  return { c, id: data.user.id }
}
const rpc = async (who, fn, args = {}) => {
  const { data, error } = await who.c.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

const alice = await signIn(A)
const bob = await signIn(B)
const carol = await signIn(C)
let eventId = null
let bucketId = null

try {
  // Start clean: no connections between the test accounts.
  await rpc(alice, 'remove_connection', { friend: bob.id })
  await rpc(alice, 'remove_connection', { friend: carol.id })
  for (const r of await rpc(alice, 'sent_connection_requests')) await rpc(alice, 'cancel_connection_request', { req: r.id })

  // Part 1: a request by email, answered.
  await rpc(alice, 'request_connection', { contact: B.email.toUpperCase() })
  const incoming = await rpc(bob, 'incoming_connection_requests')
  const req = incoming.find((r) => r.display_name === A.name)
  check(!!req, 'A request by email reaches the person, whatever the case typed')
  if (req) await rpc(bob, 'answer_connection_request', { req: req.id, answer: 'accept' })
  check((await rpc(alice, 'my_connections')).some((x) => x.friend_id === bob.id), 'Accepting connects both people')

  // Inviting a connection in the app, and who's going.
  const { data: ev, error: evError } = await alice.c
    .from('events')
    .insert({ user_id: alice.id, title: 'Flow test picnic', start_date: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10), end_date: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10), repeat: 'never' })
    .select()
    .single()
  if (evError) throw new Error(`create event: ${evError.message}`)
  eventId = ev.id
  const created = await rpc(alice, 'invite_people', { event: eventId, people: [{ user_id: bob.id, name: B.name }, { email: 'flow-guest@myadhdbrain.test', name: 'Gus Guest' }] })
  check(created.length === 2 && !created.find((x) => x.name === B.name)?.token, 'A connection is invited in the app; a typed email gets a guest link')
  const { data: bobInvites } = await bob.c.from('event_invites').select('id, event_id').eq('event_id', eventId)
  check((bobInvites ?? []).length === 1, 'The invitation shows up for the connection')
  if (bobInvites?.[0]) await rpc(bob, 'respond_to_invite', { invite: bobInvites[0].id, answer: 'yes' })
  const going = await rpc(bob, 'event_attendees', { event: eventId })
  check(going.some((x) => x.is_host) && going.some((x) => x.display_name === 'Gus'), "Who's going shows the host and guests by first name")

  // Guest page works without an account.
  const guest = created.find((x) => x.token)
  const anon = client()
  const { data: page } = await anon.rpc('guest_invite', { invite: guest.invite_id, token: guest.token })
  check(page?.[0]?.title === 'Flow test picnic' && page[0].passed === false, 'A guest opens their link without an account')

  // Scheduling between connections.
  const busy = await rpc(alice, 'free_busy', { people: [bob.id] })
  check(Array.isArray(busy), "A connection's free/busy can be read")
  const strangers = await rpc(carol, 'free_busy', { people: [alice.id] })
  check(strangers.length === 0, "Someone not connected can't read free/busy")

  // Shared Vaults (SPEC §5 The Vault): Alice shares a bucket with Bob, who uploads items the way the app does.
  bucketId = crypto.randomUUID()
  const { error: bErr } = await alice.c.from('vault_buckets').upsert({ id: bucketId, user_id: alice.id, name: 'Flow test groceries', position: 99, deleted_at: null }).select().single()
  if (bErr) throw new Error(`create bucket: ${bErr.message}`)
  const milk = crypto.randomUUID()
  await alice.c.from('vault_items').upsert({ id: milk, user_id: alice.id, bucket_id: bucketId, title: 'Milk', deleted_at: null }).select().single()
  await rpc(alice, 'share_vault_bucket', { bucket: bucketId, friend: bob.id })
  const { data: bobBuckets } = await bob.c.from('vault_buckets').select('id').eq('id', bucketId)
  check((bobBuckets ?? []).length === 1, 'A shared bucket shows up for the connection')
  const eggs = crypto.randomUUID()
  const { data: added, error: addErr } = await bob.c.from('vault_items').upsert({ id: eggs, user_id: bob.id, bucket_id: bucketId, title: 'Eggs', notes: null, rating: null, link: null, checked: false, deleted_at: null }).select().single()
  check(!addErr && added?.user_id === alice.id && added?.added_by === bob.id, 'A member adds an item: it is the owner’s, added by the member', addErr?.message)
  const { data: edited, error: editErr } = await bob.c.from('vault_items').upsert({ id: milk, user_id: bob.id, bucket_id: bucketId, title: 'Oat milk', checked: true, deleted_at: null }).select().single()
  check(!editErr && edited?.title === 'Oat milk' && edited?.added_by === alice.id, 'A member edits and checks off an item; who added it stays', editErr?.message)
  const people = await rpc(bob, 'vault_people')
  check(people.some((x) => x.bucket_id === bucketId && x.is_owner && x.display_name === A.name), 'The member sees who shared it')
  // Comments (SPEC §5 The Vault, Comments), uploaded the way the app does: Bob comments, edits and is liked and answered.
  const talk = { id: crypto.randomUUID(), user_id: bob.id, item_id: milk, bucket_id: bucketId, parent_id: null, body: 'Two litres?', deleted_at: null }
  const { data: said, error: sayErr } = await bob.c.from('vault_comments').upsert(talk).select().single()
  check(!sayErr && !!said?.author_name, 'A member comments on an item, with their name on it', sayErr?.message)
  const { data: fixed, error: fixErr } = await bob.c.from('vault_comments').upsert({ ...talk, body: 'Three litres?' }).select().single()
  check(!fixErr && fixed?.body === 'Three litres?' && !!fixed?.edited_at, 'They edit it, and it says edited', fixErr?.message)
  const like = { id: crypto.randomUUID(), user_id: alice.id, comment_id: talk.id, bucket_id: bucketId, deleted_at: null }
  const { error: likeErr } = await alice.c.from('vault_comment_likes').upsert(like).select().single()
  const { data: unliked, error: unlikeErr } = await alice.c.from('vault_comment_likes').upsert({ ...like, deleted_at: new Date().toISOString() }).select().single()
  check(!likeErr && !unlikeErr && !!unliked?.deleted_at, 'The owner likes it, and takes the like back', (likeErr ?? unlikeErr)?.message)
  const { data: answer, error: answerErr } = await alice.c.from('vault_comments').upsert({ ...talk, id: crypto.randomUUID(), user_id: alice.id, parent_id: talk.id, body: 'Two is fine' }).select().single()
  const { data: heard } = await bob.c.from('notifications').select('id').eq('kind', 'vault_reply').eq('item_id', answer?.id ?? talk.id)
  check(!answerErr && heard?.length === 1, 'The owner replies, and the member gets an alert', answerErr?.message)
  const { error: takeErr } = await alice.c.from('vault_comments').upsert({ ...talk, user_id: alice.id, body: 'Not mine' }).select().single()
  check(!!takeErr, "Nobody can change someone else's comment")
  await rpc(bob, 'leave_vault_bucket', { bucket: bucketId })
  const { data: gone } = await bob.c.from('vault_buckets').select('id').eq('id', bucketId)
  check((gone ?? []).length === 0, 'Leaving takes the bucket away')

  // Part 2: a connect link.
  const [link] = await rpc(alice, 'create_connect_link')
  const preview = await rpc(carol, 'preview_connect_link', { token: link.token, code: null })
  check(preview?.[0]?.display_name === A.name, 'Opening a connect link shows whose it is')
  check((await rpc(carol, 'use_connect_link', { token: link.token, code: null })) === A.name, 'Using a connect link connects straight away')
  check((await rpc(bob, 'use_connect_link', { token: link.token, code: null })) === null, 'A connect link works for one person only')
} catch (e) {
  failures++
  console.log(`✘ ${e.message}`)
} finally {
  // Tidy up: the event and the connections go.
  if (eventId) await alice.c.from('events').update({ deleted_at: new Date().toISOString() }).eq('id', eventId)
  if (bucketId) {
    await alice.c.from('vault_items').update({ deleted_at: new Date().toISOString() }).eq('bucket_id', bucketId)
    await alice.c.from('vault_buckets').update({ deleted_at: new Date().toISOString() }).eq('id', bucketId)
  }
  await alice.c.rpc('remove_connection', { friend: bob.id })
  await alice.c.rpc('remove_connection', { friend: carol.id })
}
console.log(failures ? `\n${failures} step(s) failed.` : '\nAll flow steps passed on dev.')
process.exit(failures ? 1 : 0)
