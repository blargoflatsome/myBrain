// The database's tables and their columns as they stand now, worked out from supabase/migrations in order. Used by the
// tests' in-memory server (src/tests/support/memoryServer.ts), so a column the real server doesn't have is refused.
import { readdirSync, readFileSync } from 'node:fs'
import { bracketParts } from './sql-functions.mjs'

const dir = 'supabase/migrations'
// Comments, texts and function bodies can hold words that look like statements.
const NOT_STATEMENTS = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|(\$\w*\$)[\s\S]*?\1/g
const STATEMENT = /\b(create|alter|drop)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?:only\s+)?public\.(\w+)([^;]*)/gi
const TABLE_RULE = /^(constraint|primary|unique|check|foreign|exclude)\b/i

/** Map of table name → its column names. */
export function tableColumns() {
  const tables = new Map()
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(`${dir}/${file}`, 'utf8').replace(NOT_STATEMENTS, (part) => (part.startsWith('-') || part.startsWith('/') ? ' ' : "''"))
    for (const [, verb, table, rest] of sql.matchAll(STATEMENT)) {
      if (/drop/i.test(verb)) tables.delete(table)
      else if (/create/i.test(verb)) tables.set(table, new Set(bracketParts(rest, rest.indexOf('(')).filter((p) => !TABLE_RULE.test(p)).map((p) => p.split(/\s+/)[0])))
      else for (const change of bracketParts(`(${rest})`, 0)) alter(tables.get(table), change, file)
    }
  }
  return tables
}

function alter(columns, change, file) {
  const added = /^add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/i.exec(change)
  const dropped = /^drop\s+column\s+(?:if\s+exists\s+)?(\w+)/i.exec(change)
  const renamed = /^rename\s+column\s+(\w+)\s+to\s+(\w+)/i.exec(change)
  if (added) columns.add(added[1])
  else if (dropped) columns.delete(dropped[1])
  else if (renamed) {
    columns.delete(renamed[1])
    columns.add(renamed[2])
  } else if (/^rename\b|^(add|drop)\s+(?!constraint\b)/i.test(change)) throw new Error(`${file}: can't tell what this does to the table's columns: ${change}`)
}
