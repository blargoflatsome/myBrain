<template>
  <AppPage width="full">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold">{{ m.heading }}</h1>
      <div class="flex flex-wrap items-center gap-2">
        <AppButton kind="small" data-testid="open-availability" @click="availabilityDialog?.showModal()">{{ messages.availability.open }}</AppButton>
        <NewButton :label="m.newEvent" data-testid="new-event" @click="startNew(range.from <= today && today <= range.to ? today : range.from, null)" />
      </div>
    </div>
    <!-- SPEC §2 Undo in place: a deleted event or task has no row here to stand in, so its Undo goes under the heading. -->
    <!-- It stays in view under the header, so dropping something low down doesn't take me to the top of the page. -->
    <div v-if="undoable.ownLines().length" class="sticky top-[calc(5rem+var(--status-bar))] z-[5] flex max-h-36 flex-col gap-2 overflow-y-auto rounded-2xl bg-bg">
      <UndoLine v-for="l in undoable.ownLines()" :key="l.key" class="shrink-0" :line="l" tag="p" @undo="(el) => undoable.run(l, el)" />
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-1">
        <AppButton kind="iconOutline" :aria-label="m.previous" @click="api()?.prev()">‹</AppButton>
        <AppButton kind="small" @click="api()?.today()">{{ m.today }}</AppButton>
        <AppButton kind="iconOutline" :aria-label="m.next" @click="api()?.next()">›</AppButton>
        <h2 class="ml-2 text-lg font-semibold" data-testid="calendar-title">{{ title }}</h2>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <AppButton kind="small" :aria-expanded="listOpen" aria-controls="unscheduled" data-testid="open-unscheduled" @click="showList(!listOpen)">
          {{ m.unscheduled.heading }}<span v-if="unscheduled.length" class="text-muted">{{ unscheduled.length }}</span>
        </AppButton>
        <div class="flex rounded-xl border border-line p-1" role="group" :aria-label="m.heading">
          <AppButton
            v-for="v in views"
            :key="v.name"
            kind="tabSmall"
            :on="view === v.name"
            :aria-pressed="view === v.name"
            @click="changeView(v.name)"
          >
            {{ v.label }}
          </AppButton>
        </div>
      </div>
    </div>

    <div :class="roomBeside ? 'flex items-start gap-4' : ''">
      <div ref="calendarBox" class="cal-wrap min-w-0 flex-1 rounded-2xl border border-line bg-surface p-2">
        <FullCalendar ref="calendar" :options="options" />
      </div>
      <UnscheduledList v-if="listOpen" id="unscheduled" :tasks="unscheduled" :today="today" :beside="roomBeside" :away="drag.holding.value" data-unschedule @open="(t) => (editingTask = t)" @close="showList(false)" />
    </div>
    <!-- SPEC §5 Calendar, Dragging: where a task goes to lose its day, only while one is being dragged. -->
    <div v-if="drag.holding.value" class="fixed inset-x-4 bottom-[calc(var(--above-tabs)+2.5rem)] z-[35] side-menu:left-60">
      <p
        data-unschedule
        class="mx-auto flex min-h-20 max-w-md items-center justify-center rounded-2xl border-2 border-dashed border-accent p-4 font-semibold shadow-lg"
        :class="drag.over.value ? 'bg-accent text-accent-ink' : 'bg-surface'"
        data-testid="unschedule-here"
      >
        {{ m.unscheduled.drop }}
      </p>
    </div>
    <p v-if="emptyDay" class="text-muted" data-testid="calendar-empty">{{ m.emptyDay }}</p>
    <!-- SPEC §10 Scheduler: the shading in Week and Day is the times I'm not available; said in words too. -->
    <p v-if="view !== 'dayGridMonth' && unavailable.length" class="flex items-center gap-2 text-sm text-muted" data-testid="unavailable-key">
      <span class="unavailable-swatch size-4 shrink-0 rounded" aria-hidden="true" />{{ messages.availability.shadingKey }}
    </p>
    <AppDialog ref="availabilityDialog" flush :aria-label="messages.availability.open" data-testid="availability-dialog">
      <div class="flex max-h-[85dvh] flex-col gap-3 overflow-y-auto p-5">
        <h2 class="pr-10 text-xl font-bold">{{ messages.availability.open }}</h2>
        <AvailabilityCard />
      </div>
      <CloseX @click="availabilityDialog?.close()" />
    </AppDialog>

    <p v-if="inviteError" class="text-sm text-danger" role="alert">{{ inviteError }}</p>
    <p v-if="inviteNotice" class="rounded-xl border border-line bg-surface p-3 text-sm" role="status" data-testid="invite-notice">{{ inviteNotice }}</p>
    <CalendarItemDialog :item="viewItem" @edit="editItem" @close="viewItem = null" />
    <TaskEditor :task="editingTask" @save="saveTask" @delete="(t) => confirmTaskDelete?.open(t)" @close="editingTask = null" />
    <ConfirmTaskDelete ref="confirmTaskDelete" @confirm="deleteTask" />
    <EventEditor :event="editing" :is-new="isNew" :with-people="startPeople" @save="saveEvent" @delete="deleteEvent" @cancel="startCancel" @close="editing = null" />
    <InvitedEventDialog :event="viewing" :invite="viewingInvite" @drop-out="startDropOut" @close="viewing = null" />
    <CancelEventDialog :event="cancelling" :mode="cancelMode" @done="cancelled" @close="cancelling = null" />
    <ConfirmDialog
      ref="confirmNotify"
      :heading="cm.letEveryoneKnow.heading"
      :body="cm.letEveryoneKnow.body"
      :confirm-label="cm.letEveryoneKnow.confirm"
      :keep-label="cm.letEveryoneKnow.keep"
      @confirm="notifyChange"
      @close="changedEvent = null"
    />
    <ConfirmDialog
      ref="confirmMoveDialog"
      :heading="m.move.guests.heading(drag.asked.value?.title ?? '', drag.asked.value?.when ?? '')"
      :body="drag.asked.value?.body ?? ''"
      :confirm-label="drag.asked.value?.confirm ?? ''"
      :keep-label="m.move.guests.keep"
      @confirm="moveAsked"
      @close="drag.asked.value = null"
    >
      <label v-if="drag.asked.value?.guests" class="mt-4 flex items-center gap-2"><CheckBox v-model="drag.tell.value" tone="warning" />{{ m.move.guests.tell }}</label>
    </ConfirmDialog>
    <ShareFlow v-if="shareTargets.length" :targets="shareTargets" :kind="shareKind" @done="shared" />
  </AppPage>
</template>

<script setup lang="ts">
// SPEC §5 Calendar and reminders: month, week and day views of my dated tasks and events.
// Tap a day or time (or "+ New event") to add an event; tap an item to open it.
import AppPage from '@/components/AppPage.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import { useOpenLinked } from '@/router/links'
import { readTables } from '@/sync/db'
import { useRows, useDeviceQuery, findRow } from '@/sync/useRows'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FullCalendar from '@fullcalendar/vue3'
import classicTheme from '@fullcalendar/vue3/themes/classic'
import dayGridPlugin from '@fullcalendar/vue3/daygrid'
import timeGridPlugin from '@fullcalendar/vue3/timegrid'
import interactionPlugin from '@fullcalendar/vue3/interaction'
import '@fullcalendar/vue3/skeleton.css'
import '@fullcalendar/vue3/themes/classic/theme.css'
import '@fullcalendar/vue3/themes/classic/palette.css'
import type { CalendarOptions, DateClickInfo, DatesSetInfo, EventClickInfo } from '@fullcalendar/vue3'
import EventEditor from '@/events/components/EventEditor.vue'
import CalendarItemDialog, { type CalendarView } from '@/events/components/CalendarItemDialog.vue'
import TaskEditor from '@/tasks/components/TaskEditor.vue'
import ConfirmTaskDelete from '@/tasks/components/ConfirmTaskDelete.vue'
import InvitedEventDialog from '@/events/components/InvitedEventDialog.vue'
import CancelEventDialog from '@/events/components/CancelEventDialog.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ShareFlow from '@/events/components/ShareFlow.vue'
import type { PersonToInvite, ShareTarget } from '@/events/sharing'
import { sayWhy } from '@/server/server'
import { takeStartWith } from '@/events/startWith'
import { useBrainStore } from '@/stores/brain'
import { useToday } from '@/composables/useToday'
import { calendarItems, myPlace, newEvent, nextWholeHour, shownToMe, type CalendarItem } from '@/events/rules'
import { addDays } from '@/time/days'
import { messages } from '@/messages'
import type { EventRow, TaskRow } from '@/sync/types'
import UndoLine from '@/components/UndoLine.vue'
import { hidesDone } from '@/ui/hideDone'
import { useUndoInPlace } from '@/composables/useUndoInPlace'
import { useCalendarDrag } from '@/events/useCalendarDrag'
import NewButton from '@/components/NewButton.vue'
import CheckBox from '@/components/CheckBox.vue'
import CloseX from '@/components/CloseX.vue'
import UnscheduledList from '@/events/components/UnscheduledList.vue'
import { useWideScreen } from '@/composables/useWideScreen'
import { unscheduledTasks } from '@/tasks/rules'
import { readKey, writeKey } from '@/ui/storage'
import AvailabilityCard from '@/events/components/AvailabilityCard.vue'
import { myUnavailable } from '@/events/availability'

const brain = useBrainStore()
const route = useRoute()
const router = useRouter()
const m = messages.calendar
const { today } = useToday()

type ViewName = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay'
const views: { name: ViewName; label: string }[] = [
  { name: 'dayGridMonth', label: m.views.month },
  { name: 'timeGridWeek', label: m.views.week },
  { name: 'timeGridDay', label: m.views.day },
]
const calendar = ref<InstanceType<typeof FullCalendar> | null>(null)
const api = () => calendar.value?.getApi()
// The calendar opens on the month (SPEC §5 Calendar).
const view = ref<ViewName>('dayGridMonth')
const title = ref('')
const range = ref<{ from: string; to: string }>({ from: today.value, to: today.value })

const events = useRows('events')
// SPEC §5 Tasks, Hide completed tasks: hidden ones don't take up a day's 3 places.
const hidesCompleted = hidesDone('tasks')
const items = useDeviceQuery<CalendarItem[]>(
  async (db, me) => calendarItems({ ...(await readTables(db, { tasks: 'tasks', events: 'events', invites: 'event_invites' })), me }, range.value.from, range.value.to, hidesCompleted),
  [],
  [range],
)
const emptyDay = computed(() => view.value === 'timeGridDay' && !items.value.some((i) => i.start.slice(0, 10) <= range.value.from && (i.end ?? i.start).slice(0, 10) >= range.value.from))

// SPEC §10 Scheduler: my not-available times, shaded in Week and Day (never shown to anyone else).
const availabilityDialog = ref<InstanceType<typeof AppDialog> | null>(null)
const myRules = useRows('availability_rules')
const myExceptions = useRows('availability_exceptions')
const unavailable = computed(() => (view.value === 'dayGridMonth' ? [] : myUnavailable(myRules.value, myExceptions.value, range.value.from, range.value.to)))
const shading = computed(() => unavailable.value.map((b) => ({ start: b.start, end: b.end, display: 'background', className: 'unavailable' })))


// SPEC §5 Calendar, Unscheduled: beside the calendar where there's room, and then open again next time on this device.
const allTasks = useRows('tasks')
const unscheduled = computed(() => unscheduledTasks(allTasks.value))
const roomBeside = useWideScreen(1024)
const LIST_KEY = 'my-brain:unscheduled-open'
const listOpen = ref(roomBeside.value && readKey(LIST_KEY) === '1')
function showList(show: boolean) {
  listOpen.value = show
  if (roomBeside.value) writeKey(LIST_KEY, show ? '1' : null)
}
// On a phone the month ends where the list starts: a short one grows to reach it, a tall one scrolls up to it. Week and
// Day are far taller than the screen, so the list just stays at the bottom.
const calendarBox = ref<HTMLElement | null>(null)
const monthHeight = ref<number | 'auto'>('auto')
const anyUnscheduled = computed(() => unscheduled.value.length > 0)
// An empty list is shorter, and another month can have other heights.
watch([listOpen, view, title, roomBeside, anyUnscheduled], async () => {
  monthHeight.value = 'auto'
  await nextTick()
  const box = calendarBox.value
  const list = document.getElementById('unscheduled')
  if (!box || !list || roomBeside.value || view.value !== 'dayGridMonth') return
  const { top, bottom, height } = box.getBoundingClientRect()
  // Where the list sits when it's at the bottom of the screen, whatever the scrolling.
  const listTop = window.innerHeight - parseFloat(getComputedStyle(list).bottom) - list.offsetHeight
  const room = listTop - (top + window.scrollY)
  if (height < room) {
    monthHeight.value = room - (box.offsetHeight - (box.firstElementChild as HTMLElement).offsetHeight)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } else if (bottom > listTop) window.scrollBy({ top: bottom - listTop, behavior: 'smooth' })
})

const undoable = useUndoInPlace()
// Invitations I received (SPEC §5): my own invite rows, read-only.
const myInvites = useRows('event_invites')
// SPEC §5 Calendar, Dragging.
const drag = useCalendarDrag({ today, undoable, saveEvent: (e) => saveEvent(e), tellGuests: (e) => tellGuests(e), offerNotice: (e) => offerNotice(e) })
const confirmMoveDialog = ref<InstanceType<typeof ConfirmDialog> | null>(null)
watch(drag.asked, (move) => move && confirmMoveDialog.value?.open())
async function moveAsked() {
  const moving = drag.confirmMove()
  confirmMoveDialog.value?.close()
  await moving
}

const options = computed<CalendarOptions>(() => ({
  plugins: [classicTheme, dayGridPlugin, timeGridPlugin, interactionPlugin],
  initialView: view.value,
  initialDate: typeof route.query.date === 'string' ? route.query.date : undefined,
  headerToolbar: false,
  height: monthHeight.value,
  firstDay: 0,
  nowIndicator: true,
  dayMaxEvents: 3,
  // "+2 more" fills the rest of its day, and its popup, which FullCalendar draws outside .cal-wrap, looks like the calendar.
  rowMoreLinkClass: 'cal-more',
  popoverClass: 'cal-wrap',
  scrollTime: '07:00:00',
  // Dark like the rest of the app (SPEC §3 Visual style).
  colorScheme: 'dark',
  events: [...items.value, ...shading.value],
  ...drag.options,
  // SPEC §5 Tasks, Sub-tasks: a scheduled sub-task shows its Parent Task's name beneath its title, in small text.
  eventContent: (arg: { event: { title: string; extendedProps: Record<string, unknown> } }) => {
    const parent = arg.event.extendedProps.parent
    if (typeof parent !== 'string' || !parent) return true
    const box = document.createElement('div')
    const title = document.createElement('div')
    title.textContent = arg.event.title
    const under = document.createElement('div')
    under.textContent = parent
    under.className = 'text-xs opacity-80'
    box.append(title, under)
    return { domNodes: [box] }
  },
  dateClick: (info: DateClickInfo) => startNew(info.dateStr.slice(0, 10), info.allDay ? null : info.dateStr.slice(11, 16)),
  // The tapped row is read when tapped: the calendar can show an item before a list of my rows has arrived.
  eventClick: async (info: EventClickInfo) => {
    info.jsEvent.preventDefault()
    const { kind, itemId, date, parent } = info.event.extendedProps as CalendarItem['extendedProps']
    if (kind === 'task') {
      const row = await findRow('tasks', itemId)
      if (row) viewItem.value = { kind, title: row.title, date, row, parent }
    } else {
      const row = await findRow('events', itemId)
      if (row) openEvent(row, date)
    }
  },
  datesSet: (info: DatesSetInfo) => {
    title.value = info.view.title
    // FullCalendar's end is exclusive.
    range.value = { from: info.startStr.slice(0, 10), to: addDays(info.endStr.slice(0, 10), -1) }
  },
}))

function changeView(name: ViewName) {
  view.value = name
  api()?.changeView(name)
}

// ---------- Events ----------
const editing = ref<EventRow | null>(null)
const isNew = ref(false)
// A new event starts at a time (the next whole hour, or the time tapped); All day is something I turn on (SPEC §5).
// Someone already added to a new event (SPEC §5 Profiles: New event from a connection's profile).
const startPeople = ref<PersonToInvite[]>([])
function startNew(date: string, time: string | null, people: PersonToInvite[] = []) {
  startPeople.value = people
  isNew.value = true
  editing.value = newEvent(brain.userId ?? '', date, time ?? nextWholeHour())
}
const viewing = ref<EventRow | null>(null)
const viewingInvite = computed(() => (viewing.value ? (myInvites.value.find((i) => i.event_id === viewing.value!.id && !i.deleted_at) ?? null) : null))

function openEvent(e: EventRow, date?: string) {
  // Someone else's event I was invited to opens with its answers; my own opens read-only, with Edit.
  if (myPlace(e, myInvites.value, brain.userId) !== 'mine') {
    viewing.value = e
    return
  }
  viewItem.value = { kind: 'event', title: e.title, date: date ?? e.start_date, row: e }
}

// ---------- Viewing my own items read-only, then editing them here (SPEC §5 Calendar) ----------
const viewItem = ref<CalendarView | null>(null)
const editingTask = ref<TaskRow | null>(null)
function editItem(item: CalendarView) {
  viewItem.value = null
  // SPEC §5 Tasks, Sub-tasks: a step has its own page.
  if (item.kind === 'task' && item.row.parent_id) void router.push({ name: 'subtask', params: { id: item.row.id } })
  else if (item.kind === 'task') editingTask.value = item.row
  else {
    isNew.value = false
    editing.value = item.row
  }
}
async function saveTask(t: TaskRow, tags: string[], steps: string[]) {
  await brain.saveTask(t, tags)
  await brain.addSteps(t.id, steps)
  editingTask.value = null
}
// SPEC §2 Confirm before impact: a task asks first (no Undo line).
const confirmTaskDelete = ref<InstanceType<typeof ConfirmTaskDelete> | null>(null)
async function deleteTask(id: string) {
  await brain.deleteTask(id)
  editingTask.value = null
}

// ---------- Inviting, and reaching guests one at a time (SPEC §5 Shared events) ----------
const inviteError = ref('')
const inviteNotice = ref('')
function shared(sent: number) {
  if (shareKind.value === 'invite') inviteNotice.value = messages.invites.shared(sent, shareTargets.value.length)
  shareTargets.value = []
}
const shareTargets = ref<ShareTarget[]>([])
const shareKind = ref<'invite' | 'cancel' | 'update'>('invite')
// Changing the date or time of an event people are invited to offers to let them know (SPEC §10 Connections).
const cm = messages.connections
const confirmNotify = ref<InstanceType<typeof ConfirmDialog> | null>(null)
const changedEvent = ref<EventRow | null>(null)
async function notifyChange() {
  const e = changedEvent.value
  confirmNotify.value?.close()
  if (e) await tellGuests(e)
}
function offerNotice(e: EventRow) {
  changedEvent.value = e
  confirmNotify.value?.open()
}
async function tellGuests(e: EventRow) {
  inviteError.value = ''
  try {
    const targets = await brain.tellEventChanged(e)
    if (targets.length) {
      shareKind.value = 'update'
      shareTargets.value = targets
    }
  } catch (err) {
    inviteError.value = sayWhy(err, { offline: messages.invites.offline, limit: messages.invites.changeFailed, failed: messages.invites.changeFailed })
  }
}

async function saveEvent(e: EventRow, people: PersonToInvite[] = []) {
  const saved = await brain.saveEventWithPeople(e, people)
  editing.value = null
  inviteError.value = ''
  inviteNotice.value = ''
  if (saved.offerChangeNotice) offerNotice(saved.event)
  if (saved.inviteFailed) {
    inviteError.value = { offline: messages.invites.offline, limit: messages.invites.overLimit, failed: messages.invites.failed }[saved.inviteFailed]
    return
  }
  if (!people.length) return
  shareKind.value = 'invite'
  inviteNotice.value = [saved.toMessage.length ? messages.invites.ready(saved.toMessage.length) : '', saved.inApp ? messages.invites.inApp(saved.inApp) : ''].filter(Boolean).join(' ')
  shareTargets.value = saved.toMessage
}

// ---------- Cancel and notify / drop out ----------
const cancelling = ref<EventRow | null>(null)
const cancelMode = ref<'cancel' | 'drop'>('cancel')
function startCancel(e: EventRow) {
  editing.value = null
  cancelMode.value = 'cancel'
  cancelling.value = e
}
function startDropOut(e: EventRow) {
  viewing.value = null
  cancelMode.value = 'drop'
  cancelling.value = e
}
function cancelled(targets: ShareTarget[]) {
  cancelling.value = null
  if (targets.length) {
    shareKind.value = 'cancel'
    shareTargets.value = targets
  }
}
async function deleteEvent(e: EventRow, confirmed = false) {
  const putBack = await brain.deleteEvent(e.id)
  editing.value = null
  // Without guests it went straight away, so it can come back (SPEC §2 Undo).
  if (!confirmed) undoable.offer(messages.undo.deleted(e.title), putBack)
}

// Opened from a link: ?date= (a reminder or search) goes to that day, also when the calendar is already open, and
// ?event= opens the event on its own day (alerts' links name only the event).
// A link to an event I said No to or dropped out of opens nothing (SPEC §5 Shared events).
const shownEvents = computed(() => events.value.filter((e) => shownToMe(e, myInvites.value, brain.userId)))
useOpenLinked('event', shownEvents, (e) => {
  // An event being edited stays open; one only being looked at gives way to the link.
  if (editing.value) return
  if (typeof route.query.date !== 'string') api()?.gotoDate(e.start_date)
  openEvent(e)
}, (query) => ({ date: query.date }))
watch(() => route.query.date, (date) => {
  if (typeof date === 'string') api()?.gotoDate(date)
})
onMounted(() => {
  if (typeof route.query.date === 'string') api()?.gotoDate(route.query.date)
  const person = takeStartWith()
  if (person) startNew(today.value, null, [person])
})
</script>
