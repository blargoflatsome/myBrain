<template>
  <AppPage>
    <p v-if="step === null" class="text-muted" role="status">{{ m.stepGone }}</p>
    <template v-else-if="step && parent">
      <RouterLink :to="{ name: 'task', params: { id: parent.id } }" :class="backLink" data-testid="step-back">‹ {{ m.backToParent(parent.title) }}</RouterLink>
      <PageHeading :heading="m.stepHeading" />
      <!-- SPEC §5 Tasks, Sub-tasks: the step saves itself a moment after I stop typing, like the journal. -->
      <form class="flex flex-col gap-6" novalidate @submit.prevent="save()">
        <TitleField v-model="title" :label="messages.tasks.editor.title" :error="titleError" />
        <TaskFields v-model:due-date="dueDate" v-model:notes="notes" v-model:reminder-time="reminderTime" v-model:include-in-quests="includeInQuests" subtask :priority="parent.priority ?? 1" :reminder-error="reminderError" />
        <p class="min-h-5 text-sm text-muted" role="status" data-testid="step-saved">{{ saved ? m.saved : '' }}</p>
      </form>
      <p v-if="step.status === 'open' && isBlocked(parent)" class="text-sm text-muted" data-testid="step-parent-blocked">{{ messages.tasks.blocked.parentBlocked }}</p>
      <!-- SPEC §5 Tasks, Sub-tasks: Prev and Next step through the open steps and stop at the ends; Complete goes back to the Parent Task.
           Prev and Next take only their width, so Complete never wraps at 320 px. -->
      <nav class="grid grid-cols-[auto_1fr_auto] gap-2 whitespace-nowrap" :aria-label="m.stepNav" data-testid="step-nav">
        <template v-if="step.status === 'open'">
          <AppButton kind="secondary" class="px-3!" :disabled="!prev" data-testid="step-prev" @click="go(prev)">‹ {{ m.prev }}</AppButton>
          <AppButton kind="primary" data-testid="step-complete" @click="complete">{{ m.complete }}</AppButton>
          <AppButton kind="secondary" class="px-3!" :disabled="!next" data-testid="step-next" @click="go(next)">{{ m.next }} ›</AppButton>
        </template>
        <AppButton v-else-if="step.status === 'done'" kind="secondary" class="col-span-3" data-testid="step-reopen" @click="reopen">{{ m.markIncomplete }}</AppButton>
      </nav>
      <div v-if="step.status === 'open'" class="flex flex-wrap items-center gap-x-6 gap-y-2">
        <TaskBlocked links :task="step" @block="block" @unblock="unblock" />
      </div>
    </template>
    <BlockDialog ref="blockDialog" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Tasks, Sub-tasks: one step's page: a link back to its Parent Task, Title, Notes, date and (for a High parent
// with a date) a reminder, then Prev, Complete and Next at the bottom. No priority, repeat, checklist, tags or Cancel.
import AppPage from '@/components/AppPage.vue'
import AppButton from '@/components/AppButton.vue'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import PageHeading from '@/components/PageHeading.vue'
import TitleField from '@/components/TitleField.vue'
import TaskFields from '@/tasks/components/TaskFields.vue'
import { useFieldError } from '@/composables/useFieldError'
import { onPageHide } from '@/composables/usePageHide'
import { useBrainStore } from '@/stores/brain'
import { findRow, useRow, useRows } from '@/sync/useRows'
import type { TaskRow } from '@/sync/types'
import { checkedReminder } from '@/tasks/actions'
import BlockDialog from '@/tasks/components/BlockDialog.vue'
import TaskBlocked from '@/tasks/components/TaskBlocked.vue'
import { isBlocked } from '@/tasks/rules'
import { neighbourStep, openSubtasks, parentOf } from '@/tasks/subtasks'
import { storedNotes } from '@/journal/body'
import { messages } from '@/messages'

const m = messages.tasks.subtasks
const brain = useBrainStore()
const route = useRoute()
const router = useRouter()
const backLink = 'flex min-h-11 items-center self-start text-sm text-accent underline underline-offset-4'

const step = useRow('tasks', () => String(route.params.id))
const all = useRows('tasks')
const parent = computed(() => (step.value ? parentOf(step.value, all.value) : null))
// A task that isn't a step has the Parent Task page.
watch(step, (t) => {
  if (t && !t.parent_id) void router.replace({ name: 'task', params: { id: t.id } })
}, { immediate: true })

const openSteps = computed(() => (parent.value ? openSubtasks(parent.value.id, all.value) : []))
const prev = computed(() => (step.value ? neighbourStep(openSteps.value, step.value.id, 'prev') : null))
const next = computed(() => (step.value ? neighbourStep(openSteps.value, step.value.id, 'next') : null))

const title = ref('')
const notes = ref('')
const dueDate = ref('')
const reminderTime = ref('')
const includeInQuests = ref(false)
const titleError = useFieldError()
const reminderError = useFieldError()
const saved = ref(false)

// The form fills from the step when its page opens (or another step's does), never from what a sync brings later.
watch(
  () => step.value?.id,
  () => {
    const t = step.value
    if (!t) return
    title.value = t.title
    notes.value = t.notes ?? ''
    dueDate.value = t.due_date ?? ''
    reminderTime.value = t.reminder_time?.slice(0, 5) ?? ''
    includeInQuests.value = t.include_in_quests === true
    titleError.clear()
    reminderError.clear()
    saved.value = false
  },
  { immediate: true },
)

/**
 * Checks the form and saves the step; false when it was refused (the reason shows beside its field). The autosave is
 * `quiet`: it says why without moving focus, since I may be typing somewhere else.
 */
async function save({ quiet = false } = {}): Promise<boolean> {
  clearTimeout(timer)
  const t = step.value
  if (!t || !parent.value) return false
  titleError.clear()
  reminderError.clear()
  if (!title.value.trim()) {
    if (quiet) titleError.show(messages.forms.titleNeeded)
    else await titleError.refuse(messages.forms.titleNeeded)
    return false
  }
  const due_date = dueDate.value || null
  // A step's reminder follows its Parent Task's priority: High and dated, like a task (SPEC §5 High-priority tasks).
  const reminder_time = checkedReminder({ priority: parent.value.priority, due_date, reminder_time: reminderTime.value }, t)
  if (reminder_time === 'past') {
    if (quiet) reminderError.show(messages.tasks.reminderPast)
    else await reminderError.refuse(messages.tasks.reminderPast)
    return false
  }
  await brain.saveStep({ ...t, title: title.value.trim(), notes: storedNotes(notes.value), due_date, reminder_time, include_in_quests: includeInQuests.value })
  saved.value = true
  return true
}

/** Whether the form differs from what is saved, so moving on never loses what I typed. */
const dirty = computed(() => {
  const t = step.value
  return !!t && (title.value !== t.title || (storedNotes(notes.value) ?? '') !== (t.notes ?? '') || dueDate.value !== (t.due_date ?? '') || reminderTime.value !== (t.reminder_time?.slice(0, 5) ?? '') || includeInQuests.value !== (t.include_in_quests === true))
})

// SPEC §5 Tasks, Sub-tasks: saved 0.8 s after the last change, like the journal, and straight away when I leave.
let timer: ReturnType<typeof setTimeout> | undefined
watch(dirty, (changed) => {
  if (changed) saved.value = false
})
watch([title, notes, dueDate, reminderTime, includeInQuests], () => {
  clearTimeout(timer)
  if (dirty.value) timer = setTimeout(() => void save({ quiet: true }), 800)
})
const saveNow = () => {
  if (dirty.value) void save({ quiet: true })
}
onPageHide(saveNow)
onScopeDispose(saveNow)

async function go(to: TaskRow | null) {
  if (!to || (dirty.value && !(await save()))) return
  await router.push({ name: 'subtask', params: { id: to.id } })
}
async function complete() {
  const t = step.value
  if (!t || !parent.value) return
  if (dirty.value && !(await save())) return
  await brain.toggleTask(t)
  await router.push({ name: 'task', params: { id: parent.value.id } })
}
// SPEC §5 Tasks, Blocked. What I typed is saved first, so a later save never writes over the change.
const blockDialog = ref<InstanceType<typeof BlockDialog> | null>(null)
async function block() {
  if (dirty.value && !(await save())) return
  if (step.value) blockDialog.value?.open(step.value)
}
async function unblock() {
  if (dirty.value && !(await save())) return
  if (!step.value) return
  await brain.unblockTask(step.value.id)
  // Its day may have moved to today, and the form fills only when the page opens.
  dueDate.value = (await findRow('tasks', step.value.id))?.due_date ?? ''
}
// Mark Incomplete: the step is open again, and so is its Parent Task if it was done.
const reopen = () => (step.value ? brain.toggleTask(step.value) : undefined)
</script>
