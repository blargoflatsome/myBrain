// House rules from docs/rules/ that no ESLint plugin has (used by eslint.config.ts as `mentok/...`).
import { basename } from 'node:path'
import type { Rule } from 'eslint'
import { safeAreaToken, sharedLook } from './shared-looks'

/** docs/rules/coding.md: component files are PascalCase.vue. */
const pascalCaseFile: Rule.RuleModule = {
  meta: { type: 'suggestion', schema: [], messages: { name: 'Name the file in PascalCase (MyThing.vue).' } },
  create: (context) => ({
    Program(node) {
      if (!/^[A-Z][A-Za-z0-9]*\.vue$/.test(basename(context.filename))) context.report({ node, messageId: 'name' })
    },
  }),
}

/** docs/rules/coding.md: a component's script opens with a comment saying what it's for. */
const openingComment: Rule.RuleModule = {
  meta: { type: 'suggestion', schema: [], messages: { missing: 'Open the script with a comment saying what the component is for, with its spec section (// SPEC §5 Journal: ...).' } },
  create: (context) => ({
    Program(node) {
      const first = node.body[0]
      if (first && !context.sourceCode.getCommentsBefore(first).length) context.report({ node: first, messageId: 'missing' })
    },
  }),
}

/** docs/rules/coding.md: exported functions get a doc comment. An overload's comment covers the ones after it. */
const exportedDoc: Rule.RuleModule = {
  meta: { type: 'suggestion', schema: [], messages: { missing: 'Give this exported function a one-line /** */ saying what it does or why.' } },
  create: (context) => ({
    ExportNamedDeclaration(node) {
      const made = node.declaration
      const isFunction =
        made?.type === 'FunctionDeclaration' ||
        (made?.type === 'VariableDeclaration' && made.declarations.some((d) => d.init?.type === 'ArrowFunctionExpression' || d.init?.type === 'FunctionExpression'))
      if (!isFunction) return
      const siblings = node.parent.type === 'Program' ? node.parent.body : []
      const before = siblings[siblings.indexOf(node) - 1]
      // typescript-eslint's node for an overload, which ESLint's own types don't know.
      if (before?.type === 'ExportNamedDeclaration' && (before.declaration?.type as string | undefined) === 'TSDeclareFunction') return
      const comment = context.sourceCode.getCommentsBefore(node).at(-1)
      if (comment?.type !== 'Block' || !comment.value.startsWith('*')) context.report({ node, messageId: 'missing' })
    },
  }),
}

const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const HARD_CODED = new RegExp(
  String.raw`(?<![&\w/])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgb|hsl)a?\(\s*\d|\boklch\(\s*\d|-(?:${PALETTE})-\d{2,3}\b`,
  'gi',
)

/** docs/rules/coding.md: colours come from the theme tokens (src/style.css). Reads the whole file, <style> blocks included. */
const themeColours: Rule.RuleModule = {
  meta: { type: 'problem', schema: [], messages: { colour: "'{{found}}' is a hard-coded colour. Use a theme token from src/style.css." } },
  create: (context) => ({
    Program() {
      const { sourceCode } = context
      for (const m of sourceCode.text.matchAll(HARD_CODED)) {
        context.report({ loc: { start: sourceCode.getLocFromIndex(m.index), end: sourceCode.getLocFromIndex(m.index + m[0].length) }, messageId: 'colour', data: { found: m[0] } })
      }
    },
  }),
}

export default {
  rules: { 'pascal-case-file': pascalCaseFile, 'opening-comment': openingComment, 'exported-doc': exportedDoc, 'theme-colours': themeColours, 'shared-look': sharedLook, 'safe-area-token': safeAreaToken },
}
