// wiki my-brain-database: every migration works with the code already on main, because prod gets it before CI passes.
// Fails when a migration that main doesn't have yet removes or reshapes something (drops a table, column, function,
// view or type; renames; changes a column's type; makes a column required). Those take two steps: add the new shape
// first, drop the old one in a later step once main no longer uses it. A statement that is safe anyway (main no longer
// uses it, or it is dropped and created again unchanged for main's calls) says why on its line or the line above:
// `-- safe for main: <why>`. Run by `npm run lint`, so CI runs it too. Pass files to check just those.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const DIR = 'supabase/migrations'
const RISKY = [
  [/\bdrop\s+(table|column|function|view|materialized\s+view|type)\b/i, 'drops'],
  [/\brename\b/i, 'renames'],
  [/\balter\s+column\s+\S+\s+(set\s+data\s+)?type\b/i, "changes a column's type"],
  [/\bset\s+not\s+null\b/i, 'makes a column required'],
]
const SAFE = /--\s*safe for main:/i

function onMain() {
  try {
    const out = execFileSync('git', ['ls-tree', '-r', '--name-only', 'origin/main', '--', DIR], { encoding: 'utf8' })
    return new Set(out.split('\n').filter(Boolean))
  } catch {
    return null
  }
}

let files = process.argv.slice(2)
if (!files.length) {
  const main = onMain()
  if (!main) {
    if (process.env.CI) {
      console.error('Migrations: origin/main is missing, so new migrations cannot be told apart. Fetch it first.')
      process.exit(1)
    }
    console.log('Migrations: no origin/main here, skipped.')
    process.exit(0)
  }
  files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).map((f) => `${DIR}/${f}`).filter((f) => !main.has(f))
}

const problems = []
for (const file of files.filter((f) => existsSync(f))) {
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, i) => {
    const code = line.replace(/--.*$/, '')
    for (const [pattern, what] of RISKY) {
      if (pattern.test(code) && !SAFE.test(line) && !SAFE.test(lines[i - 1] ?? '')) {
        problems.push(`${file}:${i + 1} ${what}: ${line.trim()}`)
      }
    }
  })
}
if (problems.length) {
  console.error(
    'Migrations must work with the code on main (wiki my-brain-database): add the new shape first, drop the old one in a\n' +
      'later step. If this is safe, say why on the line or the line above: -- safe for main: <why>\n  ' +
      problems.join('\n  '),
  )
  process.exit(1)
}
console.log(`Migrations: ${files.length} new, none removes or reshapes what main uses.`)
