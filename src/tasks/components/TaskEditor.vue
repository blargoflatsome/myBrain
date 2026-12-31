<template>
  <!-- jscpd:ignore-start -->
  <EditorDialog
    :open="!!task"
    :heading="isNew ? m.editor.newHeading : m.editor.heading"
    :save-label="m.editor.save"
    :close-label="m.editor.close"
    :delete-label="isNew ? null : m.editor.delete"
    @save="save"
    @delete="deleteNow"
    @close="closed"
  >
    <!-- jscpd:ignore-end -->
    <TitleField v-model="title" :label="m.editor.title" :error="titleError" hashtags />
    <!-- jscpd:ignore-start -->
    <TaskFields v-model:due-date="dueDate" v-model:due-by="dueBy" v-model:warn-days="warnDays" v-model:notes="notes" v-model:priority="priority" v-model:reminder-time="reminderTime" v-model:include-in-quests="includeInQuests" :reminder-error="reminderError" />
    <!-- jscpd:ignore-end -->
    <TagInput v-model="tags.names.value" />
    <!-- SPEC §5 Tasks, Sub-tasks: steps are typed here and saved with the task; their page orders, opens and
         deletes them. Break it down turns a checklist in the notes into steps. -->
    <StepTitles v-if="task?.status === 'open'" v-model="newSteps" :existing="stepTotal" />
    <div v-if="!isNew && (hasSteps || breakable)" class="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="task-editor-steps">
      <AppButton v-if="hasSteps" kind="row" data-testid="task-open-steps" @click="openSteps">
        <AppIcon name="checklist" />{{ m.subtasks.pageHeading }}
      </AppButton>
      <AppButton v-if="breakable" kind="row" data-testid="task-break-down" @click="breakDown">
        {{ m.breakDown }}
      </AppButton>
    </div>
    <template #beside-delete>
      <TaskBlocked v-if="task" links :task="task" @block="saveThen((t) => blockDialog?.open(t))" @unblock="saveThen((t) => brain.unblockTask(t.id))" />
    </template>
  </EditorDialog>
  <BlockDialog ref="blockDialog" />
</template>

<script setup lang="ts">
// Edit a task: title, the shared task fields (TaskFields), then tags; Delete asks first (SPEC §2 Confirm before impact).
import AppButton from '@/components/AppButton.vue'
import EditorDialog from '@/components/EditorDialog.vue'
import TaskFields from '@/tasks/components/TaskFields.vue'
import TitleField from '@/components/TitleField.vue'
import { useFieldError } from '@/composables/useFieldError'
import { computed, ref, watch } from 'vue'
import TagInput from '@/tags/components/TagInput.vue'
import { useItemTags } from '@/tags/useItemTags'
import type { TaskRow } from '@/sync/types'
import { DEFAULT_PRIORITY, WARN_DAYS_DEFAULT } from '@/tasks/rules'
import { messages } from '@/messages'
import { storedNotes } from '@/journal/body'
import { checkedReminder, deadlineFields } from '@/tasks/actions'
import { useRouter } from 'vue-router'
import { stepCount } from '@/tasks/steps'
import { subtaskCount } from '@/tasks/subtasks'
import { useRows } from '@/sync/useRows'
import AppIcon from '@/components/AppIcon.vue'
import BlockDialog from '@/tasks/components/BlockDialog.vue'
import TaskBlocked from '@/tasks/components/TaskBlocked.vue'
import { useBrainStore } from '@/stores/brain'
import StepTitles from '@/tasks/components/StepTitles.vue'

const props = withDefaults(defineProps<{ task: TaskRow | null; isNew?: boolean }>(), { isNew: false })
const emit = defineEmits<{ save: [task: TaskRow, tags: string[], steps: string[]]; delete: [TaskRow]; close: []; breakdown: [id: string] }>()
const m = messages.tasks

const tags = useItemTags('task', computed(() => props.task?.id))
const title = ref('')
const notes = ref('')
const dueDate = ref('')
const dueBy = ref('')
const warnDays = ref<number>(WARN_DAYS_DEFAULT)
const priority = ref<number>(DEFAULT_PRIORITY)
const reminderTime = ref('')
const includeInQuests = ref(false)
const newSteps = ref<string[]>([])
// SPEC §5 Forms: why Save was refused, beside the field it's about.
const titleError = useFieldError()
const reminderError = useFieldError()

const brain = useBrainStore()
const blockDialog = ref<InstanceType<typeof BlockDialog> | null>(null)
// The page closes the editor once it has saved, so a change waiting here is never written over by that save.
let afterSave: (() => unknown) | null = null
/** Closed by hand, or after its save (when what waited has already run): nothing waits any more. */
function closed() {
  afterSave = null
  emit('close')
}
/** Save what's here, then block or unblock the task (SPEC §5 Tasks, Blocked). */
async function saveThen(act: (task: TaskRow) => unknown) {
  const t = props.task
  if (!t) return
  afterSave = () => act(t)
  if (!(await save())) afterSave = null
}

watch(
  () => props.task,
  (t) => {
    if (!t) {
      afterSave?.()
      afterSave = null
      return
    }
    title.value = t.title
    notes.value = t.notes ?? ''
    dueDate.value = t.due_date ?? ''
    dueBy.value = t.due_by ?? ''
    warnDays.value = t.due_by_warn_days ?? WARN_DAYS_DEFAULT
    priority.value = t.priority ?? DEFAULT_PRIORITY
    reminderTime.value = t.reminder_time?.slice(0, 5) ?? ''
    includeInQuests.value = t.include_in_quests === true
    newSteps.value = []
    titleError.clear()
    reminderError.clear()
  },
)

const router = useRouter()
// SPEC §5 Tasks, Sub-tasks: Break it down is only for a task with no sub-tasks and a checklist in its notes.
const all = useRows((db) => (props.task ? db.tasks.toArray() : Promise.resolve([])), [() => props.task?.id])
const stepTotal = computed(() => (props.task ? subtaskCount(props.task.id, all.value) : 0))
const hasSteps = computed(() => stepTotal.value > 0)
// Steps typed here count too: Break it down is for a task that has none either way.
const breakable = computed(() => !!props.task && !hasSteps.value && !newSteps.value.some((s) => s.trim()) && !!stepCount(notes.value))
/** Save what's here, then open the task's page of steps. */
async function openSteps() {
  const id = props.task?.id
  if (!id || !(await save())) return
  await router.push({ name: 'task', params: { id } })
}
/** Save what's here, then the page asks "Turn N checklist items into steps?" (SPEC §5 Tasks, Sub-tasks). */
async function breakDown() {
  const id = props.task?.id
  if (!id || !(await save())) return
  emit('breakdown', id)
}

/** Checks the form and hands the task to the page to save; false when Save was refused. */
async function save(): Promise<boolean> {
  if (!props.task) return false
  // Only this Save's answer shows.
  titleError.clear()
  reminderError.clear()
  if (!title.value.trim()) {
    await titleError.refuse(messages.forms.titleNeeded)
    return false
  }
  const due_date = dueDate.value || null
  const reminder_time = checkedReminder({ priority: priority.value, due_date, reminder_time: reminderTime.value }, props.isNew ? null : props.task)
  // SPEC §5 High-priority tasks: saving never sets a reminder off at once.
  if (reminder_time === 'past') {
    await reminderError.refuse(messages.tasks.reminderPast)
    return false
  }
  emit('save', {
    ...props.task,
    title: title.value.trim(),
    notes: storedNotes(notes.value),
    due_date,
    priority: priority.value,
    reminder_time,
    ...deadlineFields({ due_by: dueBy.value, due_by_warn_days: warnDays.value }, props.isNew ? null : props.task),
    include_in_quests: includeInQuests.value,
  }, tags.names.value, newSteps.value.map((s) => s.trim()).filter(Boolean))
  return true
}

function deleteNow() {
  if (props.task) emit('delete', props.task)
}

</script>
