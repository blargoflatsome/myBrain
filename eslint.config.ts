import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import pluginVue from 'eslint-plugin-vue'

// SPEC §2 Every button is one button: only AppButton draws a <button>, so every button gets the disabled look, the
// double-press guard and the spinner. SPEC §2 Every field is one field: only the field components draw a text box,
// dropdown or checkbox, so they all look and size the same. SPEC §2 Every window is one window: only AppDialog draws a
// <dialog>, so every window has the same box. Look in src/components first.
const sharedControls = [
  { element: 'button', message: 'Use AppButton (src/components/AppButton.vue) with a kind; `bare` for a one-off click area.' },
  { element: 'input', message: 'Use TextInput, CheckBox, DateInput or TimeInput (src/components).' },
  { element: 'select', message: 'Use SelectField (src/components/SelectField.vue), or ChoiceChips for up to 10 options.' },
  { element: 'textarea', message: 'Use TextArea (src/components/TextArea.vue).' },
  { element: 'dialog', message: 'Use AppDialog (src/components/AppDialog.vue), or EditorDialog / ConfirmDialog.' },
]

export default defineConfigWithVueTs(
  { ignores: ['dist/**', 'coverage/**', 'playwright-report/**', 'test-results/**', '.netlify/**', 'tv-launcher/**'] },
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommended,
  {
    rules: {
      // Formatting rules that fight short one-line elements; layout is left to the author.
      'vue/singleline-html-element-content-newline': 'off',
      'vue/max-attributes-per-line': 'off',
      // Coding standard (wiki my-brain-ui): in a .vue file the template comes first, then the script.
      'vue/block-order': ['error', { order: ['template', 'script', 'style'] }],
      // wiki my-brain-ui: "+ New" buttons only on pages (*View.vue), in the PageHeading slot.
      'vue/no-restricted-syntax': ['error', { selector: "VElement[rawName='NewButton']", message: 'Put NewButton in the page’s PageHeading slot (a *View.vue file), not inside a component.' }],
      // wiki my-brain-ui: short choices are ChoiceChips; nothing draws its own chips.
      'no-restricted-imports': ['error', { paths: [
        { name: '@/ui/styles', importNames: ['chip'], message: 'Use ChoiceChips (src/components/ChoiceChips.vue) for a short choice.' },
        // SPEC §2 Buttons: one button component, so every button looks, sizes, disables and spins the same.
        { name: '@/ui/styles', importNames: ['primaryButton', 'primaryButtonSmall', 'secondaryButton', 'smallButton', 'rowAction', 'dangerButton', 'dangerOutline', 'warningButton', 'warningOutline', 'deleteLink', 'buttonLooks'], message: 'Use AppButton (src/components/AppButton.vue) with a kind.' },
        // SPEC §2 Every field is one field: text boxes, dropdowns and checkboxes have one component each.
        { name: '@/ui/styles', importNames: ['field', 'fieldOnPage', 'fieldCompact', 'fieldLooks'], message: 'Use TextInput, TextArea or SelectField (src/components) with a surface.' },
        { name: '@/ui/styles', importNames: ['checkbox', 'checkboxWarning'], message: 'Use CheckBox (src/components/CheckBox.vue).' },
        // Filter chips and Yes / Maybe / No answers have one component each.
        // SPEC §2 Every window is one window: the window boxes belong to AppDialog.
        { name: '@/ui/styles', importNames: ['dialogBox', 'confirmBox', 'dialogLooks'], message: 'Use AppDialog (src/components/AppDialog.vue) with a size.' },
        { name: '@/ui/styles', importNames: ['filterChip'], message: 'Use FilterChip (src/components/FilterChip.vue).' },
        { name: '@/ui/styles', importNames: ['choice'], message: 'Use ChoiceChips with `wide` (src/components/ChoiceChips.vue).' },
      ] }],
    },
  },
  {
    files: ['src/**/*.vue'],
    rules: {
      'vue/no-restricted-html-elements': ['error', ...sharedControls],
    },
  },
  {
    files: ['src/**/*View.vue'],
    rules: { 'vue/no-restricted-syntax': 'off' },
  },
  {
    // wiki my-brain-code and my-brain-database: pages read my data through src/sync/useRows.ts, which hides deleted rows and
    // follows sign-in, never from the device database directly.
    files: ['src/**/*.vue'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: "MemberExpression[object.name='brain'][property.name='db']", message: 'Read rows with useRows, useRow, useDeviceQuery, readRows or findRow (src/sync/useRows.ts).' },
        { selector: "ImportDeclaration[source.value='@/composables/useLiveQuery']", message: 'Read rows with useRows, useRow or useDeviceQuery (src/sync/useRows.ts).' },
        // wiki my-brain-code: only actions say I finished something (after saving it), so nothing kept depends on a screen.
        { selector: "ImportDeclaration[source.value='@/celebrate/bus'] ImportSpecifier[imported.name='achieved']", message: 'Say it from the action that saves it (src/<feature>/actions.ts or the brain store), not from a screen.' },
        // wiki my-brain-code: server functions go through one seam, which refuses offline and says why a call failed.
        { selector: "CallExpression[callee.property.name='rpc']", message: 'Call the server through src/server/server.ts (a brain action when it changes my tables), not supabase.rpc.' },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    // The assistant connector runs on the server with the assistant's own sign-in (SPEC §10), not through the app's seam.
    ignores: ['src/tests/**', 'src/server/server.ts', 'src/assistant/connector/**'],
    rules: { 'no-restricted-syntax': ['error', { selector: "CallExpression[callee.property.name='rpc']", message: 'Call the server through src/server/server.ts (a brain action when it changes my tables), not supabase.rpc.' }] },
  },
  {
    // A test file may define a few small components, one per case.
    files: ['src/tests/**/*.ts'],
    rules: { 'vue/one-component-per-file': 'off' },
  },
  {
    // writing-tests skill "Make them deterministic": a fixed wait passes on a fast machine and fails on a busy one (a
    // 50 ms sleep failed CI on 2026-11-24). A wait for something that must NOT happen has no result to wait for, so it
    // may stay, with an eslint-disable-next-line comment giving that reason.
    files: ['src/tests/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: "CallExpression[callee.property.name='waitForTimeout']", message: 'Wait for the result instead: expect(...).toBeVisible(), expect.poll(...).' },
        { selector: "NewExpression[callee.name='Promise'] CallExpression[callee.name='setTimeout']", message: 'Wait for the result instead: vi.waitFor(() => expect(...)).' },
        // A regex ending in $ also matches /welcome?next=/habits, so the check passes before the page changes.
        { selector: "CallExpression[callee.property.name='toHaveURL'] > Literal[regex.pattern=/\\$$/]:not([regex.pattern=/^\\^/])", message: "Check the path itself: expectPath(page, '/habits') from support/nav." },
      ],
    },
  },
  {
    // The chip style itself, and the toggles and radios that aren't a choice of one value.
    files: ['src/components/ChoiceChips.vue', 'src/components/HowOften.vue'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    // The shared controls themselves: each draws its own element with its own look.
    files: [
      'src/components/AppButton.vue',
      'src/components/TextInput.vue',
      'src/components/TextArea.vue',
      'src/components/SelectField.vue',
      'src/components/CheckBox.vue',
      'src/components/AppDialog.vue',
      'src/components/FilterChip.vue',
      // The date and time controls (native pickers on phones) and the slider control.
      'src/components/DateInput.vue',
      'src/components/TimeInput.vue',
      'src/reminders/components/SlideToComplete.vue',
    ],
    rules: { 'no-restricted-imports': 'off', 'vue/no-restricted-html-elements': 'off' },
  },
  {
    // The TV page is its own Chrome 63 build with plain CSS and no Tailwind (wiki my-brain-code): it can't use them.
    files: ['src/tv/screen/**'],
    rules: { 'vue/no-restricted-html-elements': 'off' },
  },
  {
    // wiki my-brain-ui: an item type made in more than one place has one *Fields component. These files only hold
    // the frame (window, type chips, Save) and must not draw their own fields.
    files: [
      'src/tasks/components/TaskEditor.vue',
      'src/vault/components/VaultItemEditor.vue',
      'src/quests/components/QuestEditor.vue',
      'src/habits/components/HabitEditor.vue',
      'src/capture/components/CaptureForm.vue',
      'src/capture/components/DestinationPicker.vue',
      'src/postits/components/PostItBoard.vue',
    ],
    rules: {
      'vue/no-restricted-html-elements': [
        'error',
        ...sharedControls,
        { element: ['TextInput', 'TextArea', 'SelectField', 'fieldset'], message: 'Use the item type’s *Fields component, TitleField, ChoiceChips or another shared field instead.' },
      ],
    },
  },
)
