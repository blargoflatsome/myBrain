// SPEC §5 Shared Vaults: names for "Shared by" and "Added by", and my connections' pictures for comments, read from the server when online. Kept for the visit,
// so the Vault page and its windows share one copy; offline, or for anyone who isn't a connection, it's "someone".
import { ref } from 'vue'
import { useBrainStore } from '@/stores/brain'
import { myConnections, type Connection } from '@/connections/connections'
import { messages } from '@/messages'
import { vaultPeople, type VaultPerson } from '@/vault/sharing'

const people = ref<VaultPerson[]>([])
const connections = ref<Connection[]>([])
const loadedFor = ref<string | null>(null)

export function useVaultPeople() {
  const brain = useBrainStore()
  if (loadedFor.value !== brain.userId) {
    people.value = []
    connections.value = []
  }

  async function load() {
    if (!brain.online || !brain.userId) return
    const user = brain.userId
    // Either may fail alone: names fall back to "someone", pictures to the person icon.
    const [named, connected] = await Promise.allSettled([vaultPeople(), myConnections()])
    if (brain.userId !== user) return
    if (named.status === 'fulfilled') people.value = named.value
    if (connected.status === 'fulfilled') connections.value = connected.value
    loadedFor.value = user
  }
  const nameOf = (person: string | null | undefined) =>
    people.value.find((p) => p.person === person && p.display_name)?.display_name ?? messages.vault.someone
  const ownerName = (bucketId: string) => nameOf(people.value.find((p) => p.bucket_id === bucketId && p.is_owner)?.person)
  /** A connection's Google picture; nobody else's is shown to me. */
  const pictureOf = (person: string | null | undefined) => connections.value.find((c) => c.friend_id === person)?.avatar_url ?? null

  return { people, load, nameOf, pictureOf, ownerName }
}
