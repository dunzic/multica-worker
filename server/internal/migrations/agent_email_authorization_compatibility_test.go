package migrations

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Production recorded an earlier revision of 585 that did not include the
// authorized lease generation column or its guards. The compatibility
// migration must repair only databases missing the column, backfill existing
// authorizations, and leave fresh schemas alone.
func TestAgentEmailAuthorizationCompatibilityMigration(t *testing.T) {
	root := realMigrationsDir(t)
	upBytes, err := os.ReadFile(filepath.Join(root, "757_agent_email_authorization_compatibility.up.sql"))
	if err != nil {
		t.Fatal(err)
	}
	up := string(upBytes)
	for _, required := range []string{
		"column_name = 'authorized_lease_generation'",
		"ADD COLUMN authorized_lease_generation BIGINT",
		"SET authorized_lease_generation = lease_generation",
		"email_message_authorized_lease_generation_compat_check",
		"email_message_authorized_at_compat_pair",
		"email_message_authorized_lease_compat_match",
		"NOT VALID",
		"reject_agent_email_append_only_update",
		"trg_agent_email_policy_version_append_only",
		"trg_agent_email_approval_append_only",
	} {
		if !strings.Contains(up, required) {
			t.Fatalf("compatibility migration is missing %q", required)
		}
	}
	if strings.Contains(up, "DROP COLUMN") || strings.Contains(up, "CREATE INDEX") {
		t.Fatal("compatibility migration must be a repair-only, non-concurrent-index migration")
	}

	downBytes, err := os.ReadFile(filepath.Join(root, "757_agent_email_authorization_compatibility.down.sql"))
	if err != nil {
		t.Fatal(err)
	}
	down := string(downBytes)
	if !strings.Contains(down, "intentionally one-way") {
		t.Fatal("down migration must document why it is a one-way repair")
	}
	if strings.Contains(down, "DROP COLUMN") || strings.Contains(down, "DROP TRIGGER") {
		t.Fatal("down migration must not remove objects owned by 585")
	}
}
