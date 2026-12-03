// Runs the SQL rule checks in src/tests/db against the linked dev project and reports a clear result.
// Each check file is one DO block that raises "FAIL: <rule>" on the first broken rule, or "PASS: ..." at the
// very end. Raising is how it forces Postgres to roll back the fake test users, so the Supabase CLI always
// reports it as an error; this script reads that message and turns it into a normal pass/fail.
// It runs only against dev, and every check rolls back, so it confirms with --yes and needs no one to answer.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = 'src/tests/db'
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
let failed = 0
// A check with __TALLY_CASES__ gets the shared tally contract cases (src/tests/support/tallyCases.json) put in.
const tallyCases = JSON.stringify(JSON.parse(readFileSync('src/tests/support/tallyCases.json', 'utf8'))).replaceAll("'", "''")
const scratch = mkdtempSync(join(tmpdir(), 'my-brain-db-'))
function checkFile(file) {
  const sql = readFileSync(`${dir}/${file}`, 'utf8')
  if (!sql.includes('__TALLY_CASES__')) return `${dir}/${file}`
  const filled = join(scratch, file)
  writeFileSync(filled, sql.replace("'__TALLY_CASES__'", () => `'${tallyCases}'`))
  return filled
}

for (const file of files) {
  let output
  try {
    output = execFileSync('npx', ['supabase', 'db', 'query', '--remote', '--yes', '-f', checkFile(file)], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    })
  } catch (err) {
    output = `${err.stdout ?? ''}${err.stderr ?? ''}`
  }

  const pass = output.match(/PASS: ([^\\"\n]+)/)
  const fail = output.match(/FAIL: ([^\\"\n]+)/)
  if (pass && !fail) {
    console.log(`✔ ${file}: ${pass[1]}`)
  } else if (fail) {
    failed++
    console.log(`✘ ${file}: ${fail[1]}`)
  } else {
    failed++
    console.log(`✘ ${file}: did not finish. Supabase CLI output:\n${output}`)
  }
}

console.log(failed ? `\n${failed} of ${files.length} check files failed.` : `\nAll ${files.length} check files passed.`)
process.exit(failed ? 1 : 0)
