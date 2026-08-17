-- Breach-record immutability (honest-by-design, anti-opaque guarantee).
-- A breach_records row is permanent evidence: rule, threshold, observed value, equity snapshot, open
-- positions, timestamp. It can NEVER be updated or deleted, so a breach can't be quietly rewritten or
-- erased. Enforced at the DB layer — no application bug or admin console can tamper with the evidence.
--
-- Idempotent: applied on every boot after `prisma db push` (which does not manage raw SQL).

CREATE OR REPLACE FUNCTION aurumfunded_block_breach_mutation()
  RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'breach_records are immutable evidence and cannot be % (id %)',
    TG_OP, COALESCE(OLD.id, NEW.id)
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_breach_immutable ON breach_records;

CREATE TRIGGER trg_breach_immutable
  BEFORE UPDATE OR DELETE ON breach_records
  FOR EACH ROW
  EXECUTE FUNCTION aurumfunded_block_breach_mutation();
