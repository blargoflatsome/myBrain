<template>
  <AppPage width="wide">
    <div class="flex items-center gap-4">
      <UserAvatar :url="avatarUrl" size="lg" />
      <h1 class="text-2xl font-bold">{{ displayName || m.heading }}</h1>
    </div>

    <!-- SPEC §5 Help: linked from here as well as from More. -->
    <section class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3" aria-labelledby="account-help" data-testid="account-help">
      <span class="min-w-0">
        <h2 id="account-help" class="font-semibold">{{ g.helpTitle }}</h2>
        <span class="block text-sm text-muted">{{ g.helpHint }}</span>
      </span>
      <RouterLink to="/help" class="min-h-11 shrink-0 rounded-xl border border-line px-4 py-2.5 text-sm font-medium">{{ g.openHelp }}</RouterLink>
    </section>

    <AccountGroup id="profile" :title="m.settingsHeading" :summary="g.profile">
      <section data-testid="profile-settings" :aria-label="m.settingsHeading">
        <form v-if="loaded" class="flex flex-col gap-4" novalidate @submit.prevent="save">
          <label :class="[fieldLabel, 'sm:max-w-sm']">
            {{ m.displayName }}
            <TextInput v-model="displayName" maxlength="120" />
          </label>
          <div class="flex flex-wrap items-center gap-3">
            <AppButton kind="primarySmall" type="submit" :disabled="nameSave.saving">{{ m.save }}</AppButton>
            <!-- SPEC §5 Profiles: my profile as my connections see it. -->
            <RouterLink v-if="brain.userId" :to="`/people/${brain.userId}`" class="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-medium" data-testid="view-my-profile">
              <AppIcon name="user" size="size-5" />{{ messages.personProfile.viewMine }}
            </RouterLink>
            <p v-if="nameSave.notice" role="status" class="text-sm text-muted">{{ nameSave.notice }}</p>
          </div>
        </form>
        <p v-else class="text-muted">{{ m.offline }}</p>
      </section>
    </AccountGroup>

    <AccountGroup id="settings" :title="g.settingsTitle" :summary="g.settings">
      <!-- SPEC §5 Celebrations: how lively celebrations are, saved to my profile as soon as I change it (one choice
           on its own saves on change, SPEC §5 Account page). -->
      <section class="rounded-xl border border-line px-4 py-3" :aria-label="cs.label" data-testid="celebrations-settings">
        <div v-if="loaded" class="flex flex-col gap-3">
          <label :class="fieldLabel">
            <span class="pb-2">{{ cs.label }}</span>
            <SelectField v-model="celebrations" data-testid="celebrations-setting" @change="saveCelebrations">
              <option v-for="c in CELEBRATION_SETTINGS" :key="c" :value="c">{{ cs.options[c] }}</option>
            </SelectField>
            <span class="text-xs">{{ cs.hint }}</span>
          </label>
          <p class="min-h-5 text-sm text-muted" role="status">{{ celebrationsSave.notice }}</p>
        </div>
        <p v-else class="text-muted">{{ m.offline }}</p>
      </section>


      <!-- SPEC §5 Tags page: reached from here. -->
      <section class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3" aria-labelledby="account-tags" data-testid="account-tags">
        <span class="min-w-0">
          <h2 id="account-tags" class="font-semibold">{{ g.tagsTitle }}</h2>
          <span class="block text-sm text-muted">{{ g.tagsHint }}</span>
        </span>
        <RouterLink to="/tags" class="min-h-11 shrink-0 rounded-xl border border-line px-4 py-2.5 text-sm font-medium">{{ g.openTags }}</RouterLink>
      </section>

      <HideDoneSettings />
      <PageWidthSetting />
      <ColorPaletteSetting />

      <!-- SPEC §5 Habits Pause streaks: stays on until I turn it off; saved on change (works offline, it syncs). -->
      <section class="rounded-xl border border-line px-4 py-3" :aria-label="ps.label" data-testid="pause-settings">
        <div class="flex flex-col gap-3">
          <label class="flex min-h-11 items-center gap-3">
            <CheckBox :model-value="streaksPaused" data-testid="pause-streaks" @change="savePause($event.target as HTMLInputElement)" />
            <span>{{ ps.label }}</span>
          </label>
          <span class="text-xs text-muted">{{ ps.hint }}</span>
          <p class="min-h-5 text-sm text-muted" role="status">{{ pauseSave.notice }}</p>
        </div>
      </section>

      <!-- SPEC §5 Focus timer, the quiet room: on by default; saved on change. -->
      <section class="rounded-xl border border-line px-4 py-3" :aria-label="fr.label" data-testid="focus-room-settings">
        <div v-if="loaded" class="flex flex-col gap-3">
          <label class="flex min-h-11 items-center gap-3">
            <CheckBox v-model="focusRoom" data-testid="focus-room-setting" @change="saveFocusRoom" />
            <span>{{ fr.label }}</span>
          </label>
          <span class="text-xs text-muted">{{ fr.hint }}</span>
          <p class="min-h-5 text-sm text-muted" role="status">{{ focusRoomSave.notice }}</p>
        </div>
        <p v-else class="text-muted">{{ m.offline }}</p>
      </section>

      <!-- SPEC §5 Locking my journal. -->
      <JournalLockCard />
    </AccountGroup>

    <AccountGroup id="reminders" :title="messages.notifications.heading" :summary="g.reminders">
      <NotificationSettings />
    </AccountGroup>

    <AccountGroup id="events" :title="g.eventsTitle" :summary="g.events">
      <div class="grid items-start gap-4 lg:grid-cols-2">
        <EventSettings />
        <AvailabilityCard />
      </div>
    </AccountGroup>

    <AccountGroup id="people" :title="g.peopleTitle" :summary="g.people">
      <!-- SPEC §5 Account page, People group: Connections in full, then Offsite connections. -->
      <SectionCard aria-labelledby="account-connections" data-testid="account-connections">
        <div>
          <h3 id="account-connections" class="font-semibold">{{ messages.connections.heading }}</h3>
          <p class="text-sm text-muted">{{ g.connectionsHint }}</p>
        </div>
        <ConnectionsPanel nested />
      </SectionCard>
      <MyPeople />
    </AccountGroup>

    <AccountGroup id="devices" :title="g.devicesTitle" :summary="g.devices">
      <PairedDevices />
      <ConnectedAssistants />
    </AccountGroup>



    <AccountGroup id="data" :title="messages.dataExport.heading" :summary="g.data">
      <div class="grid gap-4 sm:grid-cols-2" data-testid="data-export">
        <section class="flex flex-col gap-2 rounded-xl border border-line p-4" :aria-label="messages.dataExport.button">
          <p class="text-sm text-muted">{{ messages.dataExport.body }}</p>
          <AppButton class="mt-auto self-start" :disabled="exporting" @click="exportData">
            {{ exporting ? messages.dataExport.working : messages.dataExport.button }}
          </AppButton>
          <p v-if="exportError" class="text-sm text-danger" role="alert">{{ exportError }}</p>
        </section>
        <section class="flex flex-col gap-2 rounded-xl border border-warning/50 p-4" :aria-label="messages.deleteData.button" data-testid="delete-data">
          <p class="text-sm text-muted">{{ messages.deleteData.hint }}</p>
          <AppButton kind="warningOutline" class="mt-auto" @click="askWipe">
            {{ messages.deleteData.button }}
          </AppButton>
          <p v-if="wipeDone" class="text-sm" role="status">{{ wipeDone }}</p>
        </section>
      </div>
    </AccountGroup>

    <section class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3" :aria-label="messages.signOut.button" data-testid="sign-out">
      <p class="min-w-0 text-sm text-muted">{{ g.signOutHint }}</p>
      <AppButton kind="small" class="shrink-0" @click="signOut(false)">
        {{ messages.signOut.button }}
      </AppButton>
    </section>

    <section class="w-auto block rounded-xl border border-danger/40 p-4" data-testid="delete-account" :aria-label="m.deleteHeading">
      <AppButton kind="dangerOutline" class="mt-auto" @click="askDelete">
        {{ m.deleteButton }}
      </AppButton>
      <p class="mt-2 text-sm text-muted" data-testid="inactive-deletion">{{ m.inactiveDeletion }}</p>
    </section>


    <p class="flex flex-wrap justify-center gap-4 text-sm">
      <RouterLink to="/privacy" class="text-muted underline">{{ messages.legal.privacy }}</RouterLink>
      <RouterLink to="/terms" class="text-muted underline">{{ messages.legal.terms }}</RouterLink>
    </p>

    <TypeToConfirmDialog
      ref="confirmWipe"
      :heading="messages.deleteData.heading"
      :word="messages.deleteData.word"
      :type-label="messages.deleteData.typeLabel"
      :confirm-label="messages.deleteData.confirm"
      :keep-label="messages.deleteData.keep"
      tone="warning"
      :busy="wiping"
      :ready="wipeChosen.length > 0"
      :error="wipeError"
      @confirm="wipeData"
    >
      <p class="text-sm text-muted">{{ messages.deleteData.removes }}</p>
      <fieldset class="flex flex-col gap-1" data-testid="wipe-removes">
        <legend class="sr-only">{{ messages.deleteData.removes }}</legend>
        <label v-for="p in wipeParts" :key="p" class="flex min-h-9 items-center gap-3 text-sm">
          <CheckBox v-model="wipeChosen" tone="warning" :value="p" />
          {{ messages.deleteData.parts[p] }}
        </label>
        <div class="flex gap-3 text-xs">
          <AppButton kind="link" @click="wipeChosen = [...wipeParts]">{{ messages.deleteData.selectAll }}</AppButton>
          <AppButton kind="link" @click="wipeChosen = []">{{ messages.deleteData.selectNone }}</AppButton>
        </div>
      </fieldset>
      <p class="text-sm text-muted">{{ messages.deleteData.keeps }}</p>
      <ul class="flex list-disc flex-col gap-0.5 pl-5 text-sm" data-testid="wipe-keeps">
        <li v-for="p in wipeKept" :key="p">{{ messages.deleteData.parts[p] }}</li>
        <li v-for="item in messages.deleteData.keepList" :key="item">{{ item }}</li>
      </ul>
      <p v-if="!wipeChosen.length" class="text-sm text-danger" role="alert">{{ messages.deleteData.noneTicked }}</p>
      <p class="text-sm font-medium">{{ messages.deleteData.undo }}</p>
    </TypeToConfirmDialog>

    <TypeToConfirmDialog
      ref="confirmDelete"
      :heading="m.deleteConfirm.heading"
      :word="m.deleteConfirm.word"
      :type-label="m.deleteConfirm.typeLabel"
      :confirm-label="m.deleteConfirm.confirm"
      :keep-label="m.deleteConfirm.keep"
      :busy="deleting"
      :error="deleteError"
      @confirm="deleteAccount"
    >
      <p class="text-muted">{{ m.deleteConfirm.body }}</p>
    </TypeToConfirmDialog>
    <ConfirmDialog
      ref="confirmUnsent"
      :heading="messages.signOut.unsent.heading"
      :body="messages.signOut.unsent.body(unsent)"
      :confirm-label="messages.signOut.unsent.confirm"
      :keep-label="messages.signOut.unsent.keep"
      @confirm="signOut(true)"
    />
    <AppDialog ref="exportUnlock" size="small" :aria-labelledby="'export-unlock-heading'" data-testid="export-unlock">
      <div class="flex flex-col gap-3">
        <h2 id="export-unlock-heading" class="pr-10 text-lg font-semibold">{{ messages.journalLock.exportHeading }}</h2>
        <p class="text-sm text-muted">{{ messages.journalLock.exportIntro }}</p>
        <UnlockForm purpose="unlock" @unlocked="exportAfterUnlock" />
        <AppButton kind="small" class="self-start" data-testid="export-skip" @click="exportAfterUnlock">{{ messages.journalLock.exportSkip }}</AppButton>
      </div>
      <CloseX :label="messages.journalLock.close" @click="exportUnlock?.close()" />
    </AppDialog>
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Account page: display name and avatar, then settings. Streaks are on the Habits page.
import SectionCard from '@/components/SectionCard.vue'
import AppPage from '@/components/AppPage.vue'
import TextInput from '@/components/TextInput.vue'
import SelectField from '@/components/SelectField.vue'
import CheckBox from '@/components/CheckBox.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { useRows } from '@/sync/useRows'
import { useProfileStore } from '@/stores/profile'
import { useSettingSave } from '@/composables/useSettingSave'
import AppIcon from '@/components/AppIcon.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TypeToConfirmDialog from '@/components/TypeToConfirmDialog.vue'
import CloseX from '@/components/CloseX.vue'
import JournalLockCard from '@/journal/components/JournalLockCard.vue'
import UnlockForm from '@/journal/components/UnlockForm.vue'
import { useJournalLock } from '@/journal/useJournalLock'
import { computed, onMounted, ref } from 'vue'
import AccountGroup from '@/account/components/AccountGroup.vue'
import ColorPaletteSetting from '@/account/components/ColorPaletteSetting.vue'
import PageWidthSetting from '@/account/components/PageWidthSetting.vue'
import HideDoneSettings from '@/account/components/HideDoneSettings.vue'
import { RouterLink, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useBrainStore } from '@/stores/brain'
import { useSessionStore } from '@/stores/session'
import { messages } from '@/messages'
import NotificationSettings from '@/notifications/components/NotificationSettings.vue'
import EventSettings from '@/events/components/EventSettings.vue'
import MyPeople from '@/events/components/MyPeople.vue'
import ConnectionsPanel from '@/connections/components/ConnectionsPanel.vue'
import PairedDevices from '@/tv/components/PairedDevices.vue'
import ConnectedAssistants from '@/assistant/components/ConnectedAssistants.vue'
import AvailabilityCard from '@/events/components/AvailabilityCard.vue'
import { downloadMyData } from '@/account/export'
import { fieldLabel } from '@/ui/styles'
import { openPause } from '@/habits/rules'
import { useCelebrateStore } from '@/stores/celebrate'
import { CELEBRATION_SETTINGS, parseSetting, type CelebrationSetting } from '@/celebrate/rules'

const auth = useAuthStore()
const brain = useBrainStore()
const session = useSessionStore()
const profile = useProfileStore()
const router = useRouter()
const m = messages.profile
const g = messages.accountGroups
const cs = messages.celebrations.setting
const celebrate = useCelebrateStore()
const celebrations = ref<CelebrationSetting>(celebrate.setting)

const displayName = ref('')
const avatarUrl = ref<string | null>(null)
const loaded = ref(false)

onMounted(async () => {
  const data = await profile.load()
  if (data) {
    displayName.value = data.display_name ?? ''
    avatarUrl.value = data.avatar_url
    celebrations.value = parseSetting(data.celebrations)
    focusRoom.value = data.focus_room !== false
    loaded.value = true
  }
})

const nameSave = useSettingSave()
const save = () => nameSave.saveProfile({ display_name: displayName.value.trim() || null })


// SPEC §5 Habits Pause streaks: kept as pause periods, synced like the rest of my habits.
const ps = messages.pauseStreaks
const pauses = useRows('habit_pauses')
const streaksPaused = computed(() => !!openPause(pauses.value))
const pauseSave = useSettingSave()
async function savePause(box: HTMLInputElement) {
  const saved = await pauseSave.save(() => brain.setStreaksPaused(box.checked))
  // Not saved: the box goes back to what's true.
  if (!saved) box.checked = streaksPaused.value
}

// SPEC §5 Focus timer: Show me in the focus room.
const fr = messages.focus.room
const focusRoom = ref(true)
const focusRoomSave = useSettingSave()
async function saveFocusRoom() {
  const chosen = focusRoom.value
  // Not saved: the box goes back to what my profile says.
  if (!(await focusRoomSave.saveProfile({ focus_room: chosen })) && focusRoom.value === chosen) focusRoom.value = !chosen
}

const celebrationsSave = useSettingSave()
const saveCelebrations = () => celebrationsSave.saveProfile({ celebrations: celebrations.value })


// ---------- Delete My Account (SPEC §5 Account page, §8): confirm, then delete everything ----------
const confirmDelete = ref<InstanceType<typeof TypeToConfirmDialog> | null>(null)
const deleting = ref(false)
const deleteError = ref('')
function askDelete() {
  deleteError.value = ''
  confirmDelete.value?.open()
}
async function deleteAccount() {
  deleting.value = true
  deleteError.value = ''
  const ok = await session.deleteAccount()
  deleting.value = false
  if (!ok) return (deleteError.value = m.deleteConfirm.failed)
  confirmDelete.value?.close()
  await router.push({ name: 'sign-in', query: { deleted: '1' } })
}

// ---------- Download my data (SPEC §8) ----------
const exporting = ref(false)
const exportError = ref('')
// SPEC §5 Locking my journal: a locked journal asks to be unlocked first, so the file has the writing readable;
// Skip saves it encrypted.
const { locked: journalLocked } = useJournalLock()
const exportUnlock = ref<InstanceType<typeof AppDialog> | null>(null)
async function exportData() {
  if (journalLocked.value) return exportUnlock.value?.showModal()
  await runExport()
}
async function exportAfterUnlock() {
  exportUnlock.value?.close()
  await runExport()
}
async function runExport() {
  exportError.value = ''
  exporting.value = true
  try {
    await downloadMyData(auth.user?.id ?? '', brain.openJournalRows)
  } catch {
    exportError.value = messages.dataExport.failed
  } finally {
    exporting.value = false
  }
}

// ---------- Delete my data: start fresh, keeping the account and settings (SPEC §8) ----------
const confirmWipe = ref<InstanceType<typeof TypeToConfirmDialog> | null>(null)
const wiping = ref(false)
const wipeError = ref('')
const wipeDone = ref('')
// Everything is ticked to start; I untick what I want to keep (SPEC §8).
type WipePart = keyof typeof messages.deleteData.parts
const wipeParts = Object.keys(messages.deleteData.parts) as WipePart[]
const wipeChosen = ref<WipePart[]>([...wipeParts])
const wipeKept = computed(() => wipeParts.filter((p) => !wipeChosen.value.includes(p)))
function askWipe() {
  wipeChosen.value = [...wipeParts]
  wipeError.value = ''
  wipeDone.value = ''
  confirmWipe.value?.open()
}
async function wipeData() {
  wiping.value = true
  wipeError.value = ''
  const ok = await session.deleteMyData(wipeChosen.value)
  wiping.value = false
  if (!ok) return (wipeError.value = messages.deleteData.failed)
  confirmWipe.value?.close()
  wipeDone.value = messages.deleteData.done
}

// SPEC §8 Sign out: nothing of mine stays on this device. Queued changes upload first; if some can't (offline),
// ask before throwing them away.
const confirmUnsent = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const unsent = ref(0)
async function signOut(discardUnsent: boolean) {
  unsent.value = await session.signOut(discardUnsent)
  if (unsent.value > 0) return confirmUnsent.value?.open()
  confirmUnsent.value?.close()
  await router.push({ name: 'sign-in' })
}

</script>
