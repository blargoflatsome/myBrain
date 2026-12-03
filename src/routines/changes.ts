// SPEC §5 Routines: the whole of a routine change, as rows to save. The app's actions and the assistant connector
// (SPEC §10) both call these and save what comes back, so a rule here reaches both.
import type { RoutineRow, RoutineRunRow } from '@/sync/types'
import { bestRoutineStreak } from '@/trophies/rules'
import { todayIn } from '@/time/days'

/**
 * Everything deleting a routine saves: the routine, keeping its best streak as the trophy rules work it out, so it goes
 * on counting toward Routine streak and the lifetime tally keeps it after the server removes it (SPEC §4 Keeping the
 * database small). Its steps, runs and step logs stay until the server removes the routine with them.
 */
export function routineGone(routine: RoutineRow, runs: readonly RoutineRunRow[], at: { now: Date; timeZone: string }): { routines: RoutineRow[] } {
  return { routines: [{ ...routine, best_streak: bestRoutineStreak(routine, runs, todayIn(at.timeZone, at.now)), deleted_at: at.now.toISOString() }] }
}
