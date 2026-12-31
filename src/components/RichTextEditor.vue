<template>
  <div>
    <!-- Full screen moves the whole box (same editor, same text) into its own window below, so it sits above any window
         it was opened from, and Escape leaves full screen without closing that window. -->
    <Teleport defer :to="`#${fullScreenId}`" :disabled="!fullScreen">
      <div
        data-rich-box
        class="flex flex-col overflow-hidden border border-control bg-surface text-ink focus-within:border-accent"
        :class="fullScreen ? 'h-full rounded-none border-0' : 'rounded-xl'"
      >
        <!-- Toolbar buttons never take focus from the writing, so the phone keyboard stays open and typing continues. -->
        <div
          v-if="editor"
          class="flex items-center gap-1 border-b border-line p-1"
          role="toolbar"
          :aria-label="`${m.toolbar}: ${label}`"
          @mousedown.prevent
        >
          <!-- Formatting buttons scroll sideways on narrow screens; Full screen stays pinned on the right. -->
          <div class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [&>button]:shrink-0">
            <AppButton
              v-for="mk in marks"
              :key="mk.key"
              kind="bare"
              :class="[btn(editor.isActive(mk.key)), mk.cls]"
              :aria-label="mk.label"
              :aria-pressed="editor.isActive(mk.key)"
              @click="toggleMark(mk.key)"
            >
              <span aria-hidden="true">{{ mk.text }}</span>
            </AppButton>
            <AppButton
              kind="bare"
              :class="btn(editor.isActive('heading', { level: 2 }))"
              :aria-label="m.heading"
              :aria-pressed="editor.isActive('heading', { level: 2 })"
              @click="editor.chain().focus().toggleHeading({ level: 2 }).run()"
            >
              <span aria-hidden="true">H</span>
            </AppButton>
            <AppButton
              kind="bare"
              :class="btn(editor.isActive('bulletList'))"
              :aria-label="m.bullets"
              :aria-pressed="editor.isActive('bulletList')"
              @click="editor.chain().focus().toggleBulletList().run()"
            >
              <span aria-hidden="true">•</span>
            </AppButton>
            <AppButton
              kind="bare"
              :class="btn(editor.isActive('orderedList'))"
              :aria-label="m.numbers"
              :aria-pressed="editor.isActive('orderedList')"
              @click="editor.chain().focus().toggleOrderedList().run()"
            >
              <span aria-hidden="true" class="before:content-['1.']" />
            </AppButton>
            <AppButton
              kind="bare"
              :class="btn(editor.isActive('taskList'))"
              :aria-label="m.checklist"
              :aria-pressed="editor.isActive('taskList')"
              @click="editor.chain().focus().toggleTaskList().run()"
            >
              <AppIcon name="checklist" />
            </AppButton>
            <AppButton
              kind="bare"
              :class="btn(editor.isActive('blockquote'))"
              :aria-label="m.quote"
              :aria-pressed="editor.isActive('blockquote')"
              @click="editor.chain().focus().toggleBlockquote().run()"
            >
              <AppIcon name="quote" />
            </AppButton>
            <AppButton kind="bare" :class="btn(editor.isActive('link'))" :aria-label="m.link" :aria-pressed="editor.isActive('link')" @click="openLink">
              <AppIcon name="link" />
            </AppButton>
          </div>
          <AppButton
            kind="bare"
            :class="[btn(false), 'shrink-0 border-l border-line', fullScreen ? 'px-3 font-semibold' : 'text-lg']"
            :aria-label="fullScreen ? m.exitFullScreen : m.fullScreen"
            :title="fullScreen ? m.exitFullScreen : m.fullScreen"
            :aria-pressed="fullScreen"
            @click="toggleFullScreen"
          >
            <span v-if="fullScreen">{{ m.exitFullScreen }}</span><span v-else aria-hidden="true">⤢</span>
          </AppButton>
        </div>

        <form v-if="linkOpen" class="flex gap-2 border-b border-line p-2" novalidate @submit.prevent="applyLink">
          <TextInput
            ref="linkBox" v-model="linkUrl"
            surface="custom"
            class="min-h-10 flex-1 rounded-lg border border-line bg-bg px-2 text-base text-ink"
            type="text"
            autocomplete="url"
            inputmode="url"
            :aria-label="m.linkAddress"
            :placeholder="m.linkPlaceholder"
          />
          <AppButton type="submit" kind="primarySmall">{{ m.linkApply }}</AppButton>
          <AppButton kind="bare" class="min-h-10 rounded-lg border border-line px-3 text-sm" @click="linkOpen = false">{{ m.linkCancel }}</AppButton>
        </form>

        <EditorContent
          :editor="editor"
          class="flex-1 cursor-text overflow-y-auto px-3 py-2 text-base"
          :class="fullScreen ? 'mx-auto w-full max-w-2xl text-lg' : ''"
          :style="fullScreen ? undefined : { minHeight: minHeight ?? '16rem' }"
          @click="editor?.commands.focus()"
        />
      </div>
    </Teleport>
    <AppDialog
      :id="fullScreenId" ref="fullScreenWindow"
      size="custom"
      class="m-0 h-dvh max-h-none w-full max-w-none border-0 bg-surface p-0 text-ink"
      :aria-label="label"
      @cancel="onCancel"
      @close="fullScreen = false"
    />
  </div>
</template>

<script setup lang="ts">
// SPEC §5 Journal: a formatted-text editor (bold, italic, underline, strikethrough, headings, lists, checklists,
// quotes, links) that can be opened full screen for easier typing.
import TextInput from '@/components/TextInput.vue'
import AppDialog from '@/components/AppDialog.vue'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import { onBeforeUnmount, nextTick, ref, useId, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { toEditorHtml } from '@/journal/body'
import { messages } from '@/messages'

const props = defineProps<{ modelValue: string; label: string; placeholder?: string; minHeight?: string; autofocus?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [html: string]; blur: []; focus: [] }>()
const m = messages.editor

const editor = useEditor({
  content: toEditorHtml(props.modelValue),
  // Opened to write straight away (a new Post It, or editing one): focus at the end once the editor is ready.
  autofocus: props.autofocus ? 'end' : false,
  extensions: [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false,
      codeBlock: false,
      horizontalRule: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['http', 'https', 'mailto', 'tel'] },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: props.placeholder ?? '' }),
  ],
  editorProps: {
    attributes: { 'aria-label': props.label, 'aria-multiline': 'true', role: 'textbox', class: 'rich outline-none' },
    // The editor cancels every Escape it sees, so the window around it (full screen, Capture) would never hear it.
    // Returning true makes it leave Escape alone, uncancelled, and the window closes as usual (SPEC §2 Windows).
    handleDOMEvents: { keydown: (_view, event) => event.key === 'Escape' },
  },
  onUpdate: ({ editor: e }) => emit('update:modelValue', e.getHTML()),
  onBlur: () => emit('blur'),
  // When the writing gets focus (autofocus included), so a parent can scroll its whole form into view.
  onFocus: () => emit('focus'),
})

// Keep the editor in step when the saved text changes from elsewhere (another device), but not while typing.
watch(
  () => props.modelValue,
  (value) => {
    const e = editor.value
    if (!e || e.isFocused || e.getHTML() === value) return
    e.commands.setContent(toEditorHtml(value), { emitUpdate: false })
  },
)
onBeforeUnmount(() => editor.value?.destroy())
/** Put the cursor at the end of the writing (a new checklist line, SPEC §5 Tasks Steps). */
defineExpose({ focusEnd: () => editor.value?.commands.focus('end') })

type Mark = 'bold' | 'italic' | 'underline' | 'strike'
const marks: { key: Mark; label: string; text: string; cls: string }[] = [
  { key: 'bold', label: m.bold, text: 'B', cls: 'font-bold' },
  { key: 'italic', label: m.italic, text: 'I', cls: 'italic' },
  { key: 'underline', label: m.underline, text: 'U', cls: 'underline' },
  { key: 'strike', label: m.strike, text: 'S', cls: 'line-through' },
]
function toggleMark(key: Mark) {
  const chain = editor.value?.chain().focus()
  if (!chain) return
  if (key === 'bold') chain.toggleBold().run()
  else if (key === 'italic') chain.toggleItalic().run()
  else if (key === 'underline') chain.toggleUnderline().run()
  else chain.toggleStrike().run()
}

// ---------- Links: a small inline box instead of a browser prompt ----------
const linkOpen = ref(false)
const linkUrl = ref('')
const linkBox = ref<{ focus: () => void } | null>(null)
async function openLink() {
  linkUrl.value = (editor.value?.getAttributes('link').href as string | undefined) ?? ''
  linkOpen.value = true
  await nextTick()
  linkBox.value?.focus()
}
function applyLink() {
  const e = editor.value
  if (!e) return
  let url = linkUrl.value.trim()
  if (!url) {
    e.chain().focus().extendMarkRange('link').unsetLink().run()
  } else {
    if (!/^(https?:|mailto:|tel:)/i.test(url)) url = `https://${url}`
    if (e.state.selection.empty && !e.isActive('link')) {
      e.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run()
    } else {
      e.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    }
  }
  linkOpen.value = false
}

// ---------- Full screen ----------
const fullScreen = ref(false)
const fullScreenId = `rte-full-${useId()}`
const fullScreenWindow = ref<InstanceType<typeof AppDialog> | null>(null)
async function toggleFullScreen() {
  if (fullScreen.value) {
    // Closing puts the box back (@close); focus goes back to what had it before, like any window (SPEC §2).
    fullScreenWindow.value?.close()
    return
  }
  // Open the window before moving the box in: moving the writing drops its focus, and the window remembers what had
  // focus when it opened.
  fullScreenWindow.value?.showModal()
  fullScreen.value = true
  await nextTick()
  editor.value?.commands.focus('end')
}
// Escape closes the link box first; the next Escape leaves full screen (the window's close puts the box back).
function onCancel(event: Event) {
  if (!linkOpen.value) return
  event.preventDefault()
  linkOpen.value = false
}

const btn = (on: boolean) => [
  'flex min-h-11 min-w-11 items-center justify-center rounded-lg px-1.5 text-sm',
  on ? 'bg-accent text-accent-ink' : 'text-ink hover:bg-bg',
]
</script>
