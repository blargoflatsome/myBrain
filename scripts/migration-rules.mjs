// The rules of docs/rules/database.md that a migration's text can show: row security, policies, security definer
// functions, views, table columns and new constraints. Used by check-migrations.mjs.
const COLUMNS = ['id', 'user_id', 'created_at', 'updated_at', 'deleted_at']
const EXCEPTION = /--\s*rule exception:/i

/** The SQL with comments, quoted text and function bodies blanked (same length, so positions still match). */
function codeOnly(sql) {
  const blank = (m) => m.replace(/[^\n]/g, ' ')
  return sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$|'(?:[^']|'')*'/g, blank)
}

/** Each statement with where it starts, once comments, text and bodies are out of the way. */
function statements(code) {
  const found = []
  let at = 0
  for (const part of code.split(';')) {
    const start = at + part.search(/\S|$/)
    found.push({ text: part.trim().replace(/\s+/g, ' ').toLowerCase(), start })
    at += part.length + 1
  }
  return found.filter((s) => s.text)
}

const bare = (name) => name.replaceAll('"', '').replace(/^public\./, '')

/** What a new migration breaks: `{ line, message }` each. `earlier` is the SQL of the migrations before it. */
export function ruleProblems(sql, earlier = '') {
  const all = statements(codeOnly(sql))
  const lines = sql.split('\n')
  const madeBefore = new Set(statements(codeOnly(earlier)).map((s) => /^create (?:or replace )?function (\S+?) ?\(/.exec(s.text)?.[1]).filter(Boolean).map(bare))
  const created = new Set(all.map((s) => /^create table (?:if not exists )?(\S+?) ?(?:\(|$)/.exec(s.text)?.[1]).filter(Boolean).map(bare))
  const has = (test) => all.some((s) => test.test(s.text))
  const problems = []
  for (const { text, start } of all) {
    const line = sql.slice(0, start).split('\n').length
    if (EXCEPTION.test(lines[line - 2] ?? '') || EXCEPTION.test(lines[line - 1])) continue
    const say = (message) => problems.push({ line, message })

    const table = /^create table (?:if not exists )?(\S+?) ?\((.*)\)/.exec(text)
    if (table) {
      const name = bare(table[1])
      // Several tables at once are often done in a loop over their quoted names.
      const inLoop = /execute\s+format\([^;]*enable row level security/i.test(sql) && sql.includes(`'${name}'`)
      if (!inLoop && !has(new RegExp(`^alter table (?:only )?(?:public\\.)?"?${name}"? enable row level security`))) say(`${name}: turn on row level security`)
      const missing = COLUMNS.filter((c) => !new RegExp(`(?:^|,|\\() ?"?${c}"? `).test(`(${table[2]}`))
      if (missing.length) say(`${name}: needs ${missing.join(', ')}`)
    }

    if (/^create policy/.test(text)) {
      if (!/ to (authenticated|anon|service_role)\b/.test(text)) say('policy: name its role (to authenticated)')
      if (!/ for (select|insert|delete)\b/.test(text) && !/ with check ?\(/.test(text)) say('policy: an update (or for all) policy needs with check too')
      if (/(?<!select )auth\.uid\(\)/.test(text)) say('policy: write (select auth.uid()), so it runs once per query')
    }

    const fn = /^create (?:or replace )?function (\S+?) ?\(/.exec(text)
    if (fn && / security definer\b/.test(text)) {
      const name = bare(fn[1])
      // The '' itself is blanked with the other quoted text, so read it from the original.
      const original = sql.slice(start, start + 4000)
      if (!/set\s+search_path\s*(?:=|to)\s*''/i.test(original.split(/\$\w*\$/)[0])) say(`${name}: security definer needs set search_path = ''`)
      if (!madeBefore.has(name) && !has(new RegExp(`^revoke .* on function .*\\b${name}\\b.* from .*public`))) say(`${name}: revoke it from public, anon, then grant it to who may run it`)
    }

    if (/^create (?:or replace )?view/.test(text) && !/security_invoker ?= ?(true|on)/.test(text)) say('view: use with (security_invoker = true)')

    const constraint = /^alter table (?:only )?(\S+) .*\badd (?:constraint \S+ )?(?:check|foreign key)\b/.exec(text)
    if (constraint && !created.has(bare(constraint[1])) && !/ not valid\b/.test(text)) say(`${bare(constraint[1])}: a new constraint on an existing table needs not valid`)
  }

  // These are wrong wherever they appear, function bodies included.
  sql.split('\n').forEach((l, i) => {
    const code = l.replace(/--.*$/, '')
    if (EXCEPTION.test(l) || EXCEPTION.test(lines[i - 1] ?? '')) return
    if (/\bauth\.role\(\)/i.test(code)) problems.push({ line: i + 1, message: 'auth.role(): name the role in the policy (to authenticated)' })
    if (/user_metadata/i.test(code)) problems.push({ line: i + 1, message: 'user_metadata: anyone can change their own, so never decide by it' })
  })
  return problems
}
