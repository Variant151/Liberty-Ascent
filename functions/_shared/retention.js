/**
 * Shared summaries and button-use records are deleted 36 months after the day they were shared.
 * Totals are kept. privacy.html states this limit, so change both together.
 *
 * There is no scheduled job. Each time a visitor shares something, this either counts one finished
 * month or year into the permanent totals or, once none are waiting, returns the statements that
 * delete expired records, for the batch that stores the new one. So nothing is deleted before it
 * is counted, and a problem here never stops a visitor's summary from being saved.
 */
import { countPeriod, nextPeriod } from './permanent-totals.js';

const EXPIRED = "day_utc < date('now', '-36 months')";

export async function retireOldRecords(db, today) {
  try {
    const period = await nextPeriod(db, today);
    if (period) {
      // One period for each share keeps the request under D1's limit on queries.
      await db.batch(countPeriod(db, period, today));
      return [];
    }
  } catch (error) {
    console.error(`Permanent totals failed, so nothing was deleted: ${error.message}`);
    return [];
  }
  return [
    `DELETE FROM shared_program_results
     WHERE submission_id IN (SELECT id FROM shared_summaries WHERE ${EXPIRED})`,
    `DELETE FROM shared_summaries WHERE ${EXPIRED}`,
    // Events have no index on the day. Ids rise with time, so checking the oldest 100 avoids reading the whole table.
    `DELETE FROM shared_events
     WHERE id IN (SELECT id FROM shared_events ORDER BY id LIMIT 100) AND ${EXPIRED}`,
  ].map((sql) => db.prepare(sql));
}
