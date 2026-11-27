package migrations

import (
	"crypto/sha256"
	"fmt"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
)

const maxLegacyMigrationPrefix = 148

const (
	forkHistoricalMigrationStemCount   = 167
	forkHistoricalMigrationStemsSHA256 = "e1abab793a2d1c102bdee6f7e6769497674038236647000ba0f38d95af882933"
)

// forkPostMergeMigrationStems are the chat-collaboration, email-plugin and
// report-feedback migrations this fork shipped before the community line
// independently reused numeric prefixes 573-614. Deployed databases have
// already recorded these exact stems in schema_migrations, so they are frozen
// exactly like the 273-398 range: do not rename them, and tolerate one
// community stem beside each.
var forkPostMergeMigrationStems = map[string]struct{}{
	"573_chat_collaboration":                               {},
	"574_chat_collaboration_index":                         {},
	"575_chat_collaboration_index":                         {},
	"576_chat_collaboration_index":                         {},
	"577_chat_collaboration_index":                         {},
	"578_chat_collaboration_index":                         {},
	"579_chat_collaboration_index":                         {},
	"580_chat_collaboration_index":                         {},
	"581_chat_legacy_topic_index":                          {},
	"582_chat_history_backfill":                            {},
	"583_attachment_topic_scope":                           {},
	"584_attachment_storage_url_index":                     {},
	"585_agent_email_persistence":                          {},
	"586_agent_email_policy_id_unique":                     {},
	"587_agent_email_policy_version_unique":                {},
	"588_agent_email_policy_config_lookup":                 {},
	"589_agent_email_policy_state_unique":                  {},
	"590_agent_email_approval_id_unique":                   {},
	"591_agent_email_approval_latest_lookup":               {},
	"592_email_message_id_unique":                          {},
	"593_email_message_idempotency_unique":                 {},
	"594_email_message_queue":                              {},
	"595_agent_email_quota_message_unique":                 {},
	"596_agent_email_quota_provider_window":                {},
	"597_agent_email_quota_workspace_window":               {},
	"598_agent_email_quota_agent_window":                   {},
	"599_agent_email_quota_sender_window":                  {},
	"600_email_delivery_recipient_id_unique":               {},
	"601_email_delivery_recipient_message_unique":          {},
	"602_agent_email_approval_request_unique":              {},
	"603_email_message_expired_sending":                    {},
	"604_agent_email_task_authorization_snapshot":          {},
	"605_agent_email_queue_workspace_v2":                {},
	"606_drop_agent_email_queue_v1":                     {},
	"607_agent_email_expired_sending_workspace_v2":      {},
	"608_drop_agent_email_expired_sending_v1":           {},
	"610_disable_legacy_agent_email_task_snapshot_trigger": {},
	"611_report_feedback":                                  {},
	"612_report_feedback_schema_key":                       {},
	"613_report_feedback_row_key":                          {},
	"614_report_feedback_change_key":                       {},
}

// legacyDuplicateMigrationStems lists prefixes that were already duplicated
// before this lint existed. It is a frozen historical record, not an escape
// hatch: a new collision must be renumbered instead of added here. Prefix 362
// was briefly listed and is deliberately absent again — the later of the two
// migrations was renumbered to 376, which its idempotent DDL made safe.
var legacyDuplicateMigrationStems = map[string][]string{
	"020": {"020_issue_number", "020_task_session"},
	"026": {"026_comment_reactions", "026_task_messages"},
	"029": {"029_attachment", "029_daemon_token", "029_drop_daemon_pairing"},
	"032": {"032_drop_agent_triggers", "032_issue_search_index", "032_runtime_owner", "032_task_usage"},
	"033": {"033_chat", "033_comment_search_index"},
	"035": {"035_project_priority", "035_task_queue_issue_id_index"},
	"040": {"040_agent_custom_env", "040_chat_unread_since"},
	"041": {"041_agent_custom_args", "041_workspace_invitation"},
	"043": {"043_audit_reserved_slugs", "043_fix_orphaned_autopilot_runs"},
	"046": {"046_agent_mcp_config", "046_agent_unique_name", "046_drop_runtime_usage"},
	"050": {"050_add_onboarded_at_to_users", "050_agent_model", "050_issue_first_executed_at"},
	"060": {"060_add_user_language", "060_agent_description_length", "060_chat_session_runtime_id", "060_issue_origin_quick_create"},
	"065": {"065_backfill_onboarded_at", "065_project_resources"},
	"069": {"069_comment_resolved_at", "069_drop_task_last_heartbeat"},
	"079": {"079_autopilot_run_skipped_status", "079_backfill_api_invalid_request", "079_github_integration"},
	"083": {"083_attachment_chat_columns", "083_runtime_visibility"},
	"084": {"084_squad", "084_task_usage_dashboard_rollup"},
	"091": {"091_autopilot_webhook_triggers", "091_issue_start_date", "091_pr_ci_conflict"},
	"095": {"095_agent_thinking_level", "095_backfill_starter_content_state"},
	"096": {"096_autopilot_squad_assignee", "096_pending_check_suite", "096_user_profile_description"},
	"098": {"098_contact_sales_inquiries", "098_user_onboarding_runtime_choice"},
	"109": {"109_agent_task_waiting_local_directory", "109_drop_agent_skills_local", "109_issue_pull_request_close_intent", "109_lark_integration"},
	"111": {"111_issue_origin_lark_chat", "111_workspace_avatar"},
	"112": {"112_issue_dates_to_date", "112_lark_installation_bot_union_id"},
	"113": {"113_lark_inbound_dedup_per_installation", "113_sys_cron_executions"},
	"120": {"120_autopilot_subscriber", "120_comment_source_task_id", "120_github_pending_installation", "120_runtime_profile"},
	"122": {"122_lark_chat_session_binding_thread_reply", "122_task_handoff_note"},
	"124": {"124_autopilot_run_planned_at", "124_channel_generalization", "124_task_prepare_lease"},
	"127": {"127_issue_pull_request_reference_only", "127_task_squad_id", "127_user_composio_connection"},
	"128": {"128_agent_task_queue_runtime_mcp_overlay", "128_autopilot_collaborator", "128_comment_routing_escalation"},
}

var migrationPrefixPattern = regexp.MustCompile(`^(\d+)_`)

func TestMigrationFilesHaveMatchingDirections(t *testing.T) {
	files := migrationFilesForLint(t, "*.sql")

	directionsByStem := make(map[string]map[string]bool)
	for _, file := range files {
		stem, direction, ok := splitMigrationFilename(filepath.Base(file))
		if !ok {
			continue
		}
		if directionsByStem[stem] == nil {
			directionsByStem[stem] = make(map[string]bool)
		}
		directionsByStem[stem][direction] = true
	}

	for stem, directions := range directionsByStem {
		if !directions["up"] || !directions["down"] {
			t.Errorf("migration %s must have both .up.sql and .down.sql files", stem)
		}
	}
}

func TestMigrationNumericPrefixesStayUniqueAfterLegacySet(t *testing.T) {
	stemsByPrefix := migrationStemsByPrefix(t)
	assertForkHistoricalMigrationSet(t, stemsByPrefix)

	for prefix, stems := range stemsByPrefix {
		sort.Strings(stems)

		legacyStems, isLegacyDuplicate := legacyDuplicateMigrationStems[prefix]
		if isLegacyDuplicate {
			expected := append([]string(nil), legacyStems...)
			sort.Strings(expected)
			if !reflect.DeepEqual(stems, expected) {
				t.Errorf("legacy duplicate migration prefix %s changed: got %v, want %v; do not add to or rename historical duplicate-prefix migrations", prefix, stems, expected)
			}
			continue
		}

		// This fork shipped Role Source and durable channel-delivery migrations
		// 273–398 before merging the community line that independently reused
		// those numeric prefixes. Migration identity is the complete stem, and
		// deployed databases have already recorded the fork stems, so renumbering
		// them would replay DDL. Permit exactly one frozen fork stem and at most
		// one community stem at each affected prefix. The digest assertion above
		// prevents this compatibility rule from becoming an escape hatch.
		communityStems := make([]string, 0, len(stems))
		forkStemCount := 0
		for _, stem := range stems {
			if isForkHistoricalMigrationStem(stem) {
				forkStemCount++
				continue
			}
			communityStems = append(communityStems, stem)
		}
		if forkStemCount > 0 {
			if forkStemCount != 1 {
				t.Errorf("fork migration prefix %s has %d frozen stems in %v; want exactly one", prefix, forkStemCount, stems)
			}
			if len(communityStems) > 1 {
				t.Errorf("migration prefix %s is reused beyond its frozen fork stem: %v", prefix, stems)
			}
			continue
		}

		if len(stems) > 1 {
			t.Errorf("migration prefix %s is reused by %v; use the next unique prefix instead", prefix, stems)
		}
	}
}

func assertForkHistoricalMigrationSet(t *testing.T, stemsByPrefix map[string][]string) {
	t.Helper()

	var stems []string
	for _, candidates := range stemsByPrefix {
		for _, stem := range candidates {
			if isForkHistoricalMigrationStem(stem) {
				stems = append(stems, stem)
			}
		}
	}
	sort.Strings(stems)
	if len(stems) != forkHistoricalMigrationStemCount {
		t.Fatalf("frozen fork migration set has %d stems, want %d", len(stems), forkHistoricalMigrationStemCount)
	}
	digest := fmt.Sprintf("%x", sha256.Sum256([]byte(strings.Join(stems, "\n")+"\n")))
	if digest != forkHistoricalMigrationStemsSHA256 {
		t.Fatalf("frozen fork migration set changed: sha256=%s, want %s; do not add to or rename the deployed 273-398 migration history", digest, forkHistoricalMigrationStemsSHA256)
	}
}

func isForkHistoricalMigrationStem(stem string) bool {
	match := migrationPrefixPattern.FindStringSubmatch(stem)
	if match == nil {
		return false
	}
	prefix, err := strconv.Atoi(match[1])
	if err != nil {
		return false
	}

	switch {
	case prefix >= 273 && prefix <= 308:
		return strings.HasPrefix(stem, fmt.Sprintf("%03d_role_source_", prefix))
	case prefix >= 309 && prefix <= 315:
		return strings.HasPrefix(stem, fmt.Sprintf("%03d_channel_delivery", prefix))
	case prefix >= 316 && prefix <= 387:
		return strings.HasPrefix(stem, fmt.Sprintf("%03d_role_source_", prefix))
	case prefix >= 388 && prefix <= 396:
		return strings.HasPrefix(stem, fmt.Sprintf("%03d_channel_delivery_", prefix))
	case prefix == 397:
		return stem == "397_chat_message_assistant_task_index"
	case prefix == 398:
		return stem == "398_channel_delivery_retry_publish_due_index"
	default:
		_, ok := forkPostMergeMigrationStems[stem]
		return ok
	}
}

func TestNewMigrationPrefixesStartAfterLegacyRange(t *testing.T) {
	stemsByPrefix := migrationStemsByPrefix(t)

	for prefix, stems := range stemsByPrefix {
		n, err := strconv.Atoi(prefix)
		if err != nil {
			t.Fatalf("parse migration prefix %q: %v", prefix, err)
		}
		if n <= maxLegacyMigrationPrefix && !isKnownLegacyPrefix(prefix) {
			t.Errorf("migration prefix %s is in the frozen legacy range 001-%03d: %v; new migrations must start at %03d", prefix, maxLegacyMigrationPrefix, stems, maxLegacyMigrationPrefix+1)
		}
	}
}

func migrationStemsByPrefix(t *testing.T) map[string][]string {
	t.Helper()

	files := migrationFilesForLint(t, "*.up.sql")
	stemsByPrefix := make(map[string][]string)
	for _, file := range files {
		stem := strings.TrimSuffix(filepath.Base(file), ".up.sql")
		match := migrationPrefixPattern.FindStringSubmatch(stem)
		if match == nil {
			t.Fatalf("migration %s does not start with a numeric prefix followed by underscore", stem)
		}
		stemsByPrefix[match[1]] = append(stemsByPrefix[match[1]], stem)
	}
	return stemsByPrefix
}

func migrationFilesForLint(t *testing.T, pattern string) []string {
	t.Helper()

	dir := realMigrationsDir(t)
	files, err := filepath.Glob(filepath.Join(dir, pattern))
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Fatalf("no migration files matched %s in %s", pattern, dir)
	}
	sort.Strings(files)
	return files
}

func realMigrationsDir(t *testing.T) string {
	t.Helper()

	// Relative to the package directory go test runs in; runtime.Caller
	// would return a module path under -trimpath.
	dir, err := filepath.Abs(filepath.Join("..", "..", "migrations"))
	if err != nil {
		t.Fatalf("resolve migrations dir: %v", err)
	}
	return dir
}

func splitMigrationFilename(name string) (stem, direction string, ok bool) {
	for _, candidateDirection := range []string{"up", "down"} {
		suffix := fmt.Sprintf(".%s.sql", candidateDirection)
		if strings.HasSuffix(name, suffix) {
			return strings.TrimSuffix(name, suffix), candidateDirection, true
		}
	}
	return "", "", false
}

func isKnownLegacyPrefix(prefix string) bool {
	if _, ok := legacyDuplicateMigrationStems[prefix]; ok {
		return true
	}

	switch prefix {
	case "001", "002", "003", "004", "005", "006", "007", "008", "009", "010",
		"011", "012", "013", "014", "015", "016", "017", "018", "019", "021",
		"022", "023", "024", "025", "027", "028", "030", "031", "034", "036",
		"037", "038", "039", "042", "044", "045", "047", "048", "049", "051",
		"052", "053", "054", "055", "056", "057", "058", "059", "061", "062",
		"063", "064", "066", "067", "068", "072", "073", "074", "075", "076",
		"077", "078", "080", "081", "082", "085", "086", "087", "088", "089",
		"090", "092", "093", "094", "097", "100", "101", "102", "103", "104",
		"105", "106", "107", "108", "110", "114", "115", "116", "117", "118",
		"119", "121", "123", "125", "126", "129", "130", "131", "132", "133",
		"134", "135", "136", "137", "138", "139", "140", "141", "142", "143",
		"144", "145", "146", "147", "148":
		return true
	default:
		return false
	}
}
