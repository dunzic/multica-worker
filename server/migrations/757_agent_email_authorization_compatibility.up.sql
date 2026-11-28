-- Production databases that applied an earlier revision of 585 before
-- `authorized_lease_generation` existed already record 585 as applied, so the
-- normal migration runner never adds the column or its guards. New generated
-- email queries reference the column even though the current runtime path does
-- not call them. Bring those databases up to the schema the queries expect
-- without touching fresh databases, where 585 already created everything.
--
-- Add the column and its guards only when the column is absent. Adding the
-- checks as NOT VALID keeps existing rows installable while enforcing the
-- invariants for every new write; the backfill makes the old authorized rows
-- consistent first.
DO $$
DECLARE
    added_column boolean := false;
BEGIN
    IF to_regclass('email_message') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM information_schema.columns
           WHERE table_schema = current_schema()
             AND table_name = 'email_message'
             AND column_name = 'authorized_lease_generation'
       ) THEN
        ALTER TABLE email_message ADD COLUMN authorized_lease_generation BIGINT;
        added_column := true;
    END IF;

    IF added_column THEN
        UPDATE email_message
        SET authorized_lease_generation = lease_generation
        WHERE authorized_at IS NOT NULL
          AND authorized_lease_generation IS NULL;

        ALTER TABLE email_message
            ADD CONSTRAINT email_message_authorized_lease_generation_compat_check
            CHECK (authorized_lease_generation >= 0) NOT VALID;
        ALTER TABLE email_message
            ADD CONSTRAINT email_message_authorized_at_compat_pair
            CHECK ((authorized_at IS NULL) = (authorized_lease_generation IS NULL)) NOT VALID;
        ALTER TABLE email_message
            ADD CONSTRAINT email_message_authorized_lease_compat_match
            CHECK (authorized_lease_generation IS NULL OR authorized_lease_generation = lease_generation) NOT VALID;
    END IF;
END $$;

-- The same early 585 revision did not install the append-only guards. Keep the
-- function definition idempotent: a fresh database already has it from 585, and
-- replacing it with the same body is harmless.
CREATE OR REPLACE FUNCTION reject_agent_email_append_only_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' AND current_setting('multica.workspace_teardown', true) = 'on' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME;
END;
$$;

DO $$
BEGIN
    IF to_regclass('agent_email_policy_version') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM pg_trigger
           WHERE tgrelid = 'agent_email_policy_version'::regclass
             AND tgname = 'trg_agent_email_policy_version_append_only'
             AND NOT tgisinternal
       ) THEN
        CREATE TRIGGER trg_agent_email_policy_version_append_only
        BEFORE UPDATE OR DELETE ON agent_email_policy_version
        FOR EACH ROW EXECUTE FUNCTION reject_agent_email_append_only_update();
    END IF;

    IF to_regclass('agent_email_approval') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM pg_trigger
           WHERE tgrelid = 'agent_email_approval'::regclass
             AND tgname = 'trg_agent_email_approval_append_only'
             AND NOT tgisinternal
       ) THEN
        CREATE TRIGGER trg_agent_email_approval_append_only
        BEFORE UPDATE OR DELETE ON agent_email_approval
        FOR EACH ROW EXECUTE FUNCTION reject_agent_email_append_only_update();
    END IF;
END $$;
