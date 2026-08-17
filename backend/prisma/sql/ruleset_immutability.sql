-- Rule-set immutability (honest-by-design principle #2).
-- A published rule_sets row can NEVER be updated or deleted: rules are pinned to accounts at
-- purchase and cannot change retroactively. New rules => a NEW version row. This trigger enforces
-- it at the DB layer, so no application bug (or admin console) can rewrite history.
--
-- Idempotent: safe to run on every boot (dev-server applies it after `prisma db push`, which does
-- not manage raw SQL). Also usable as a Prisma migration for the `migrate deploy` (Docker) path.

CREATE OR REPLACE FUNCTION aurumfunded_block_ruleset_mutation()
  RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'rule_sets are immutable: version % of program % cannot be % (create a new version instead)',
    COALESCE(OLD.version, NEW.version), COALESCE(OLD."programId", NEW."programId"), TG_OP
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_ruleset_immutable ON rule_sets;

CREATE TRIGGER trg_ruleset_immutable
  BEFORE UPDATE OR DELETE ON rule_sets
  FOR EACH ROW
  EXECUTE FUNCTION aurumfunded_block_ruleset_mutation();
