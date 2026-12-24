-- One-time cleanup: removes household details and visit rows stored before sharing became opt-in.
-- Only rows in the old format match, so rounded summaries shared with consent are kept and
-- running it again is safe. Anonymous daily totals are kept.
DELETE FROM program_eligibility_events
WHERE submission_id IN (SELECT id FROM calculator_submissions WHERE input_json <> '{}' OR result_json <> '{}');
DELETE FROM calculator_submissions WHERE input_json <> '{}' OR result_json <> '{}';
DELETE FROM analytics_events WHERE length(created_at) > 10;
