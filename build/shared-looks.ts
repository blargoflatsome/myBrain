// docs/rules/ui.md "One place for each look": a shared component's look is set in src/ui/styles.ts and the component,
// and a screen only says where it goes. Used by build/eslint-rules.ts as `mentok/shared-look` and `mentok/safe-area-token`.
import type { Rule } from 'eslint'

/** The parts of an ESTree or vue-eslint-parser node these rules read; the parser's own types don't cover both. */
interface Node {
  type: string
  [key: string]: unknown
}

/** The whole box is the component's own, so a caller passes no classes at all. */
const WINDOWS = ['AppDialog', 'EditorDialog', 'ConfirmDialog', 'TypeToConfirmDialog']
const CONTROLS = ['AppButton', 'NewButton', 'RowDelete', 'CloseX', 'ImportantStar', 'FilterChip', 'CheckCircle', 'DragHandle']
const FIELDS = ['TextInput', 'TextArea', 'SelectField', 'CheckBox', 'DateInput', 'TimeInput']
const SHARED = new Set([...WINDOWS, ...CONTROLS, ...FIELDS, 'AppIcon'])

/** Margin, place in a flex row or grid, width, position (translate, to centre on a point), and hidden: where a thing goes, not how it looks. */
const PLACEMENT =
  /^-?(?:m[trblxyse]?-.+|flex-(?:\d+|none|auto|initial)|grow(?:-.+)?|shrink(?:-.+)?|basis-.+|(?:self|justify-self|place-self|order|col|row)-.+|(?:min-|max-)?w-.+|static|relative|absolute|fixed|sticky|(?:top|right|bottom|left|start|end|inset)-.+|z-.+|hidden|invisible|translate-.+|(?:group|peer)(?:\/.+)?)$/
/** text-muted and the like, but not a text size (text-lg, text-[1rem]) or alignment. */
const TEXT_COLOUR = /^text-(?!(?:xs|sm|base|lg|\d*xl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)(?:\/|$)|\[|\()/
/** A line or a fill: what makes a `bare` button a box. */
const BOX = /^(?:border|ring|inset-ring)(?!-(?:0|none|transparent)$)(?:-.+)?$|^bg-(?!transparent$|none$).+/
/** A row may light up under the mouse or the keyboard without being a box. */
const PASSING = /^(?:group-|peer-)?(?:hover|active|focus|focus-visible|focus-within)(?:\/.+)?$/

/** `md:hover:-mt-2!` in parts: its variants (md, hover) and the class itself (-mt-2). Colons inside [] and () don't count. */
function parts(token: string) {
  const variants: string[] = []
  let depth = 0
  let from = 0
  for (let i = 0; i < token.length; i++) {
    const c = token[i]!
    if (c === '[' || c === '(') depth++
    else if (c === ']' || c === ')') depth--
    else if (c === ':' && !depth) {
      variants.push(token.slice(from, i))
      from = i + 1
    }
  }
  return { variants, name: token.slice(from).replace(/^!|!$/g, '') }
}

const words = (text: string) => text.split(/\s+/).filter(Boolean)

/** What a name in the template stands for in the script: its value, or `shared` for a look from src/ui/styles.ts. */
function scriptNames(program: Node) {
  const names = new Map<string, Node | 'shared'>()
  for (const s of program.body as Node[]) {
    if (s.type === 'ImportDeclaration' && (s.source as Node).value === '@/ui/styles') {
      for (const i of s.specifiers as Node[]) names.set((i.local as Node).name as string, 'shared')
    }
    if (s.type === 'FunctionDeclaration') names.set((s.id as Node).name as string, s)
    if (s.type === 'VariableDeclaration') {
      for (const d of s.declarations as Node[]) if (d.init) names.set((d.id as Node).name as string, d.init as Node)
    }
  }
  return names
}

/**
 * Every class an expression can give, whichever way its conditions go. A look brought in from src/ui/styles.ts comes
 * back in `looks`. What only a caller knows (a prop) can't be read here and is left alone.
 */
function classesIn(start: Node, names: Map<string, Node | 'shared'>) {
  const classes: string[] = []
  const looks: string[] = []
  const seen = new Set<string>()
  const visitAll = (nodes: unknown) => (nodes as (Node | null)[]).forEach((n) => n && visit(n))
  function visitName(name: string) {
    const value = names.get(name)
    if (!value || seen.has(name)) return
    seen.add(name)
    if (value === 'shared') looks.push(name)
    else visit(value)
  }
  function visit(n: Node): void {
    switch (n.type) {
      case 'Literal':
        if (typeof n.value === 'string') classes.push(...words(n.value))
        return
      case 'TemplateLiteral':
        for (const q of n.quasis as { value: { raw: string } }[]) classes.push(...words(q.value.raw))
        return visitAll(n.expressions)
      case 'ConditionalExpression':
        return visitAll([n.consequent, n.alternate])
      case 'LogicalExpression':
        return visitAll(n.operator === '&&' ? [n.right] : [n.left, n.right])
      case 'BinaryExpression':
        return n.operator === '+' ? visitAll([n.left, n.right]) : undefined
      case 'ArrayExpression':
        return visitAll(n.elements)
      case 'SpreadElement':
        return visit(n.argument as Node)
      case 'ObjectExpression':
        for (const p of n.properties as Node[]) {
          const key = p.key as Node | undefined
          if (key?.type === 'Literal') classes.push(...words(String(key.value)))
          // { selected: on } is the class "selected"; { [look]: on } is what `look` holds.
          else if (key?.type === 'Identifier' && !p.computed) classes.push(key.name as string)
          else if (key) visit(key)
        }
        return
      case 'Identifier':
        return visitName(n.name as string)
      case 'MemberExpression':
        // looks.big or looks[size]: any of the values it could be.
        return visitMembers(n.object as Node)
      case 'CallExpression': {
        const callee = n.callee as Node
        // ['a', 'b'].join(' ') and computed(() => ...)
        if (callee.type === 'MemberExpression') return visit(callee.object as Node)
        if (callee.type === 'Identifier' && callee.name === 'computed') return visitAll(n.arguments)
        return visit(callee)
      }
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
      case 'FunctionDeclaration':
        return visit(n.body as Node)
      case 'BlockStatement':
        return visitAll(n.body)
      case 'IfStatement':
        return visitAll([n.consequent, n.alternate])
      case 'ReturnStatement':
        return visitAll([n.argument])
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
      case 'TSNonNullExpression':
      case 'ChainExpression':
      case 'VFilterSequenceExpression':
        return visit(n.expression as Node)
    }
  }
  function visitMembers(object: Node) {
    const value = object.type === 'Identifier' ? names.get(object.name as string) : object
    if (value === 'shared') return void looks.push(object.name as string)
    let held = value
    while (held?.type === 'TSAsExpression' || held?.type === 'TSSatisfiesExpression') held = held.expression as Node
    if (held?.type === 'ObjectExpression') visitAll((held.properties as Node[]).map((p) => p.value))
    else if (held?.type === 'CallExpression') visit(held)
  }
  visit(start)
  return { classes, looks }
}

/** An attribute's name and value, written plainly (class="...") or bound (:class="..."). */
function attributes(element: Node) {
  return ((element.startTag as Node).attributes as Node[]).map((a) => {
    const key = a.key as Node
    const value = a.value as Node | null
    if (!a.directive) return { name: key.name as string, text: (value?.value as string | undefined) ?? '', expression: null }
    const bound = (key.name as Node).name === 'bind' ? (key.argument as Node | null) : null
    return { name: (bound?.name as string | undefined) ?? '', text: '', expression: (value?.expression as Node | null | undefined) ?? null }
  })
}

/** docs/rules/ui.md: screens place a shared component and pick a kind; they never restyle it. */
export const sharedLook: Rule.RuleModule = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      window: '{{component}} owns its whole box ({{found}}). Pick a `size`, or change dialogLooks in src/ui/styles.ts for every window.',
      look: '{{component}} sets its own look; here it takes only margin, width, flex or grid place and position, not {{found}}. Pick a kind, surface or option, or change it for everyone in src/ui/styles.ts.',
      bare: 'A `bare` button has no box, but this draws one ({{found}}). Pick a kind (buttonLooks in src/ui/styles.ts) or add one there.',
    },
  },
  create(context) {
    const services = context.sourceCode.parserServices as { defineTemplateBodyVisitor?: (visitor: Record<string, (node: Node) => void>) => Rule.RuleListener }
    let names: Map<string, Node | 'shared'> | undefined
    return services.defineTemplateBodyVisitor?.({
      VElement(element) {
        const component = element.rawName as string
        if (!SHARED.has(component)) return
        names ??= scriptNames(context.sourceCode.ast as unknown as Node)
        const attrs = attributes(element)
        const found = attrs
          .filter((a) => a.name === 'class')
          .map((a) => (a.expression ? classesIn(a.expression, names!) : { classes: words(a.text), looks: [] }))
        const classes = found.flatMap((f) => f.classes)
        const looks = found.flatMap((f) => f.looks)
        const bare = component === 'AppButton' && attrs.some((a) => a.name === 'kind' && a.text === 'bare')

        const wrong = bare
          // A look from src/ui/styles.ts is already set in one place, for the shared pieces built on a bare button.
          ? classes.filter((c) => {
            const { variants, name } = parts(c)
            return BOX.test(name) && !variants.some((v) => PASSING.test(v))
          })
          : [...looks, ...classes.filter((c) => {
            const { name } = parts(c)
            return WINDOWS.includes(component) || !(PLACEMENT.test(name) || (component === 'AppIcon' && TEXT_COLOUR.test(name)))
          })]
        if (!wrong.length) return
        // On the tag's first line, so an eslint-disable-next-line comment above the tag covers it.
        context.report({
          loc: (element.loc as { start: { line: number; column: number } }).start,
          messageId: bare ? 'bare' : WINDOWS.includes(component) ? 'window' : 'look',
          data: { component, found: [...new Set(wrong)].join(' ') },
        })
      },
    }) ?? {}
  },
}

/** docs/rules/ui.md: the room to leave around the screen's edges is worked out once, in src/style.css. */
export const safeAreaToken: Rule.RuleModule = {
  meta: { type: 'problem', schema: [], messages: { raw: 'Use var(--status-bar), var(--home-bar) or var(--notch-right) from src/style.css, not env(safe-area-inset-…).' } },
  create: (context) => ({
    Program() {
      const { sourceCode } = context
      for (const m of sourceCode.text.matchAll(/env\(\s*safe-area-inset-/g)) {
        context.report({ loc: { start: sourceCode.getLocFromIndex(m.index), end: sourceCode.getLocFromIndex(m.index + m[0].length) }, messageId: 'raw' })
      }
    },
  }),
}
