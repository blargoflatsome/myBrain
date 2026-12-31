# Screens, wording and styling

Adds to [coding.md](coding.md). Rules marked **(lint)** fail the build.

- Post It paper colours are the only hard-coded colours (an exception to [coding.md](coding.md)).

## Wording
- Every word the app shows lives in `src/messages.ts`; messages needing values are small functions (`deleteItem: (title) => ...`).
- "Past you" only for what the user set up or did earlier; something they do now is plain "you". Messages to other people (guests, invitees) are plain, from the user.
- Keep Jordan's joke lines; write no jokes yourself.
- Long-form pages (Privacy, Terms) keep their text in their own page file.

## Styling and shared forms
- **Reuse first:** before writing a UI element or helper, look in `src/components`, `src/composables` and `src/ui` and use what's there. **(lint)** `jscpd` fails on copied code.
- Colours from theme tokens in `src/style.css`; class lists from `src/ui/styles.ts`.
- **Every button is `AppButton`** with a `kind` (`to` / `href` for button-looking links). Card or section buttons are `primarySmall` and `small`; `primary` / `secondary` are for windows and forms. An async `@click` gets the spinner and double-press guard for free; a submit button gets `:busy`. **(lint)** nothing else imports the button looks.
- **One form per item type:** `<Type>Fields.vue` (`TaskFields`, `HabitFields`, `QuestFields`, `VaultItemFields`; Post Its share `PostItColors`). Capture, editors and Orphans only hold the frame. **(lint)** they can't draw their own `input`, `select`, `textarea` or `fieldset` (list in `eslint.config.ts`; add new ones there).
- **One control per kind of choice:** up to 10 fixed options `ChoiceChips`, longer lists a `select` (`BucketChoice`); `TitleField`, `DateInput`, `TimeInput`, `NotesEditor`, `WeekdayPicker`, `HowOften`, `PriorityPicker`. **(lint)** only `ChoiceChips` and listed toggles use `chip`.
- **"+ New"** (`NewButton`) goes in `PageHeading`'s slot on the page, also for a tab inside a page. **(lint)** components can't use it.
- A shared field reads its label from one place in `messages.ts`; no per-screen labels.

## Accessibility
- Windows trap and return focus through `src/a11y/focus.ts`.
- A save refused for one field uses `useFieldError()`: `v-field-error`, `<FieldError :of>`, `refuse(message)` moves focus there; each Save clears earlier refusals. A whole-save failure stays a `role="alert"` message.

## Security and speed
- `v-html` only with `cleanHtml()`; typed links through `linkTarget()`. Full rules: SPEC §8.
- Windows build contents only while open (`EditorDialog.vue`, `v-if`). Always-on parts read only what they need.
- The typed-date library loads only where a date can be typed (`src/time/typedDate.ts`).
