import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import stylistic from '@stylistic/eslint-plugin'
import pluginVue from 'eslint-plugin-vue'
import mentok from './build/eslint-rules'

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
// docs/rules/code-map.md: icons come from one set.
const icons = { element: 'svg', message: 'Use AppIcon (src/components/AppIcon.vue), adding the icon to src/ui/icons.ts.' }

// docs/rules/ui.md: "+ New" buttons only on pages (*View.vue), in the PageHeading slot.
const newButton = { selector: "VElement[rawName='NewButton']", message: 'Put NewButton in the page’s PageHeading slot (a *View.vue file), not inside a component.' }
// docs/rules/coding.md: forms check on Save, never with the browser's pop-ups.
const novalidate = { selector: "VElement[rawName='form'] > VStartTag:not(:has(VAttribute[key.name='novalidate']))", message: 'Add novalidate and check the fields on Save (useFieldError).' }

// docs/rules/code-map.md: server functions go through one seam, which refuses offline and says why a call failed.
const rpc = { selector: "CallExpression[callee.property.name='rpc']", message: 'Call the server through src/server/server.ts (a brain action when it changes my tables), not supabase.rpc.' }
// docs/rules/coding.md: days are YYYY-MM-DD strings in my time zone, worked out in one place.
const days = [
  { selector: 'CallExpression[callee.property.name=/^(getHours|getMinutes|getDay|getDate|getMonth|setHours|setDate|setMonth|toDateString)$/]', message: 'Use the day and clock helpers in src/time/days.ts, which take a time zone.' },
  { selector: "CallExpression[callee.property.name=/^(slice|split|substring)$/][callee.object.callee.property.name='toISOString']", message: 'That is the day in UTC, not mine. Use todayIn, dayOf or addDays (src/time/days.ts).' },
]
// docs/rules/coding.md: typed input is untrusted; HTML is shown only through v-html and cleanHtml().
const rawHtml = [
  { selector: 'AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]', message: 'Show text, or v-html with cleanHtml().' },
  { selector: "CallExpression[callee.property.name='insertAdjacentHTML']", message: 'Show text, or v-html with cleanHtml().' },
]

export default defineConfigWithVueTs(
  { ignores: ['.claude/worktrees/**', 'dist/**', 'coverage/**', 'playwright-report/**', 'test-results/**', '.netlify/**', 'tv-launcher/**'] },
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.recommended,
  {
    rules: {
      // Formatting rules that fight short one-line elements; layout is left to the author.
      'vue/singleline-html-element-content-newline': 'off',
      'vue/max-attributes-per-line': 'off',
      // Coding standard (docs/rules/ui.md): in a .vue file the template comes first, then the script.
      'vue/block-order': ['error', { order: ['template', 'script', 'style'] }],
      'vue/no-restricted-syntax': ['error', newButton, novalidate],
      // docs/rules/coding.md: always <script setup lang="ts">.
      'vue/component-api-style': ['error', ['script-setup']],
      'vue/block-lang': ['error', { script: { lang: 'ts' } }],
      // docs/rules/ui.md: short choices are ChoiceChips; nothing draws its own chips.
      'no-restricted-imports': ['error', { paths: [
        { name: '@/ui/styles', importNames: ['chip'], message: 'Use ChoiceChips (src/components/ChoiceChips.vue) for a short choice.' },
        // SPEC §2 Buttons: one button component, so every button looks, sizes, disables and spins the same.
        { name: '@/ui/styles', importNames: ['buttonLooks'], message: 'Use AppButton (src/components/AppButton.vue) with a kind.' },
        // SPEC §2 Every field is one field: text boxes, dropdowns and checkboxes have one component each.
        { name: '@/ui/styles', importNames: ['fieldLooks'], message: 'Use TextInput, TextArea or SelectField (src/components) with a surface.' },
        { name: '@/ui/styles', importNames: ['checkbox', 'checkboxWarning'], message: 'Use CheckBox (src/components/CheckBox.vue).' },
        // Filter chips and Yes / Maybe / No answers have one component each.
        // SPEC §2 Every window is one window: the window boxes belong to AppDialog.
        { name: '@/ui/styles', importNames: ['dialogLooks'], message: 'Use AppDialog (src/components/AppDialog.vue) with a size.' },
        { name: '@/ui/styles', importNames: ['filterChip'], message: 'Use FilterChip (src/components/FilterChip.vue).' },
        { name: '@/ui/styles', importNames: ['choice'], message: 'Use ChoiceChips with `wide` (src/components/ChoiceChips.vue).' },
      ] }],
    },
  },
  {
    // docs/rules/coding.md: single quotes, no semicolons, trailing commas, 2 spaces.
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/quotes': ['error', 'single', { avoidEscape: true, allowTemplateLiterals: 'avoidEscape' }],
      '@stylistic/semi': ['error', 'never'],
      '@stylistic/comma-dangle': ['error', 'always-multiline'],
      '@stylistic/no-tabs': 'error',
      '@stylistic/indent': ['error', 2, { SwitchCase: 1, flatTernaryExpressions: true }],
    },
  },
  {
    // vue/script-indent does the same job in a .vue file.
    files: ['src/**/*.vue'],
    plugins: { mentok },
    rules: {
      '@stylistic/indent': 'off',
      'vue/script-indent': ['error', 2, { switchCase: 1 }],
      'vue/no-restricted-html-elements': ['error', ...sharedControls, icons],
      'mentok/pascal-case-file': 'error',
      'mentok/opening-comment': 'error',
    },
  },
  {
    // docs/rules/ui.md: every word lives in src/messages.ts; only symbols may sit in a template. The Privacy and Terms
    // pages keep their own text (H is the editor's Heading button), and the dev-only sign-in never reaches anyone else.
    files: ['src/**/*.vue'],
    ignores: ['src/**/PrivacyView.vue', 'src/**/TermsView.vue', 'src/auth/components/DevSignIn.vue'],
    rules: {
      'vue/no-bare-strings-in-template': ['error', {
        allowlist: [...'()[]{},.:;!?&+-*/=%#@|·•…–—"\'‹›←→↑↓✕✓✗⠿⤢⚠×', 'H'],
        attributes: { '/.+/': ['title', 'aria-label', 'aria-placeholder', 'aria-valuetext'], input: ['placeholder'], img: ['alt'] },
      }],
    },
  },
  {
    // AppIcon itself, and drawings that move or show a value, which a fixed icon can't.
    files: ['src/components/AppIcon.vue', 'src/components/CheckCircle.vue', 'src/habits/components/HabitItem.vue', 'src/journal/components/JournalStatsCard.vue', 'src/journal/components/SaveStatus.vue'],
    rules: { 'vue/no-restricted-html-elements': ['error', ...sharedControls] },
  },
  {
    files: ['src/**/*View.vue'],
    rules: { 'vue/no-restricted-syntax': ['error', novalidate] },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/tests/**', 'src/**/*.d.ts'],
    plugins: { mentok },
    rules: { 'mentok/exported-doc': 'error' },
  },
  {
    // The TV page has its own plain CSS (docs/rules/code-map.md).
    files: ['src/**/*.{ts,vue}'],
    ignores: ['src/tests/**', 'src/tv/screen/**'],
    plugins: { mentok },
    rules: { 'mentok/theme-colours': 'error' },
  },
  {
    // docs/rules/ui.md: a shared component's look is set once, in the component; a screen says only where it goes.
    files: ['src/**/*.vue'],
    ignores: ['src/tv/screen/**'],
    plugins: { mentok },
    rules: { 'mentok/shared-look': 'error', 'mentok/safe-area-token': 'error' },
  },
  {
    files: ['src/**/*.{ts,vue}'],
    ignores: ['src/tests/**', 'src/ui/storage.ts'],
    rules: { 'no-restricted-globals': ['error', { name: 'localStorage', message: 'Use readKey, writeKey, readJson or writeJson (src/ui/storage.ts), which never fail.' }] },
  },
  {
    files: ['src/**/*.{ts,vue}'],
    ignores: ['src/tests/**'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: [
        // docs/rules/coding.md: pages load when opened. The home page and the Dashboard it shows are the first page itself.
        { group: ['**/*View.vue', '!**/HomeView.vue', '!**/DashboardView.vue'], message: 'Load the page when it is opened: () => import(...).' },
        // docs/rules/code-map.md: Supabase is reached only through the seams listed below.
        { group: ['@/lib/supabase', '@supabase/supabase-js'], allowTypeImports: true, message: 'Go through src/server/server.ts, src/session/adapter.ts or a brain action.' },
      ] }],
    },
  },
  {
    // The Supabase seams, the dev-only sign-in, my data export, and the connector, which runs on the server.
    files: ['src/lib/supabase.ts', 'src/server/server.ts', 'src/session/adapter.ts', 'src/sync/supabaseRemote.ts', 'src/auth/components/DevSignIn.vue', 'src/account/export.ts', 'src/assistant/connector/**'],
    rules: { '@typescript-eslint/no-restricted-imports': 'off' },
  },
  {
    // docs/rules/code-map.md and database.md: pages read my data through src/sync/useRows.ts, which hides deleted rows and
    // follows sign-in, never from the device database directly.
    files: ['src/**/*.vue'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: "MemberExpression[object.name='brain'][property.name='db']", message: 'Read rows with useRows, useRow, useDeviceQuery, readRows or findRow (src/sync/useRows.ts).' },
        { selector: "ImportDeclaration[source.value='@/composables/useLiveQuery']", message: 'Read rows with useRows, useRow or useDeviceQuery (src/sync/useRows.ts).' },
        // docs/rules/code-map.md: only actions say I finished something (after saving it), so nothing kept depends on a screen.
        { selector: "ImportDeclaration[source.value='@/celebrate/bus'] ImportSpecifier[imported.name='achieved']", message: 'Say it from the action that saves it (src/<feature>/actions.ts or the brain store), not from a screen.' },
        rpc,
        ...days,
        ...rawHtml,
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/tests/**', 'src/time/**'],
    rules: { 'no-restricted-syntax': ['error', rpc, ...days, ...rawHtml] },
  },
  {
    // The assistant connector runs on the server with the assistant's own sign-in (SPEC §10), not through the app's seam.
    files: ['src/server/server.ts', 'src/assistant/connector/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...days, ...rawHtml] },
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
        { selector: "MemberExpression[property.name='scrollWidth']", message: 'Use expectNoSidewaysScroll(page) or (window) from e2e/support/layout.' },
        { selector: "NewExpression[callee.name='Promise'] CallExpression[callee.name='setTimeout']", message: 'Wait for the result instead: vi.waitFor(() => expect(...)).' },
        { selector: "MemberExpression[object.name=/^(test|it|describe)$/][property.name='only']", message: 'Remove .only: it leaves every other test out.' },
        { selector: "CallExpression[callee.object.name='test'][callee.property.name='skip'][arguments.length<2]", message: 'Say why the test is skipped.' },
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
    // The TV page is its own Chrome 63 build with plain CSS and no Tailwind (docs/rules/code-map.md): it can't use them.
    files: ['src/tv/screen/**'],
    rules: { 'vue/no-restricted-html-elements': 'off' },
  },
  {
    // docs/rules/ui.md: an item type made in more than one place has one *Fields component. These files only hold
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
        icons,
        { element: ['TextInput', 'TextArea', 'SelectField', 'fieldset'], message: 'Use the item type’s *Fields component, TitleField, ChoiceChips or another shared field instead.' },
      ],
    },
  },
)
