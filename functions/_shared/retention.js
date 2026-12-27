/**
 * Shared summaries and button-use records are deleted 36 months after the day they were shared.
 * Totals are kept. privacy.html states this limit, so change both together.
 *
 * Returns statements for the same batch that stores a new record, so there is no scheduled job
 * to look after. The site never stores another record without clearing the expired ones.
 */
const EXPIRED = "day_utc < date('now', '-36 months')";

export function deleteExpired(db) {
  return [
    `DELETE FROM shared_program_results
     WHERE submission_id IN (SELECT id FROM shared_summaries WHERE ${EXPIRED})`,
    `DELETE FROM shared_summaries WHERE ${EXPIRED}`,
    // Events have no index on the day. Ids rise with time, so checking the oldest 100 avoids reading the whole table.
    `DELETE FROM shared_events
     WHERE id IN (SELECT id FROM shared_events ORDER BY id LIMIT 100) AND ${EXPIRED}`,
  ].map((sql) => db.prepare(sql));
}
