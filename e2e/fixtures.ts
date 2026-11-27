/**
 * TestApiClient — lightweight API helper for E2E test data setup/teardown.
 *
 * Uses raw fetch so E2E tests have zero build-time coupling to the web app.
 */

import "./env";
import pg from "pg";

// `||` (not `??`) so an empty `NEXT_PUBLIC_API_URL=` in .env still falls
// back to localhost. dotenv sets unset-vs-empty both as "" — treating them
// the same matches user intent.
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || `http://localhost:${process.env.PORT || "8080"}`;
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://multica:multica@localhost:5432/multica?sslmode=disable";

interface TestWorkspace {
  id: string;
  name: string;
  slug: string;
}

export type TestIssueStatus =
  | "backlog"
  | "todo"
  | "in_progress"
  | "in_review"
  | "done"
  | "blocked"
  | "cancelled";

export type TestIssuePriority = "urgent" | "high" | "medium" | "low" | "none";

export interface TestTableIssueSeed {
  title: string;
  status?: TestIssueStatus;
  priority?: TestIssuePriority;
  parentIssueId?: string | null;
  position?: number;
}

export interface TestTableIssue {
  id: string;
  title: string;
  status: TestIssueStatus;
  number: number;
}

export class TestApiClient {
  private token: string | null = null;
  private workspaceSlug: string | null = null;
  private workspaceId: string | null = null;
  private email: string | null = null;
  private createdIssueIds: string[] = [];
  private createdProjectIds: string[] = [];
  private createdDocIds: string[] = [];
  private createdDocFolderIds: string[] = [];
  private seededIssueIds: string[] = [];
  private createdAttachmentIds: string[] = [];
  private createdPropertyIds: string[] = [];

  async login(email: string, name: string) {
    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    try {
      // Keep each E2E login isolated so previous test runs do not trip the
      // per-email send-code rate limit.
      await client.query("DELETE FROM verification_code WHERE email = $1", [email]);

      // Step 1: Send verification code
      const sendRes = await fetch(`${API_BASE}/auth/send-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!sendRes.ok) {
        throw new Error(`send-code failed: ${sendRes.status}`);
      }

      // Step 2: Read code from database
      const result = await client.query(
        "SELECT code FROM verification_code WHERE email = $1 AND used = FALSE AND expires_at > now() ORDER BY created_at DESC LIMIT 1",
        [email],
      );
      if (result.rows.length === 0) {
        throw new Error(`No verification code found for ${email}`);
      }

      const configuredDevCode = process.env.MULTICA_DEV_VERIFICATION_CODE?.trim();
      const code = configuredDevCode || result.rows[0].code;

      // Step 3: Verify code to get JWT
      const verifyRes = await fetch(`${API_BASE}/auth/verify-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      if (!verifyRes.ok) {
        throw new Error(`verify-code failed: ${verifyRes.status}`);
      }
      const data = await verifyRes.json();

      this.token = data.token;
      this.email = email;

      // Update user name if needed
      if (name && data.user?.name !== name) {
        await this.authedFetch("/api/me", {
          method: "PATCH",
          body: JSON.stringify({ name }),
        });
      }

      await client.query("DELETE FROM verification_code WHERE email = $1", [email]);

      return data;
    } finally {
      await client.end();
    }
  }

  async getWorkspaces(): Promise<TestWorkspace[]> {
    const res = await this.authedFetch("/api/workspaces");
    return res.json();
  }

  setWorkspaceId(id: string) {
    this.workspaceId = id;
  }

  setWorkspaceSlug(slug: string) {
    this.workspaceSlug = slug;
  }

  async ensureWorkspace(name = "E2E Workspace", slug = "e2e-workspace") {
    const workspaces = await this.getWorkspaces();
    const workspace = workspaces.find((item) => item.slug === slug) ?? workspaces[0];
    if (workspace) {
      this.workspaceId = workspace.id;
      this.workspaceSlug = workspace.slug;
      return workspace;
    }

    const res = await this.authedFetch("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name, slug }),
    });
    if (res.ok) {
      const created = (await res.json()) as TestWorkspace;
      this.workspaceId = created.id;
      this.workspaceSlug = created.slug;
      return created;
    }

    const refreshed = await this.getWorkspaces();
    const created = refreshed.find((item) => item.slug === slug) ?? refreshed[0];
    if (created) {
      this.workspaceId = created.id;
      this.workspaceSlug = created.slug;
      return created;
    }

    throw new Error(`Failed to ensure workspace ${slug}: ${res.status} ${res.statusText}`);
  }

  async markUserOnboarded() {
    if (!this.email) {
      throw new Error("Cannot mark E2E user onboarded before login");
    }

    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    try {
      const result = await client.query(
        `
          UPDATE "user"
          SET
            onboarded_at = COALESCE(onboarded_at, now()),
            onboarding_questionnaire = COALESCE(onboarding_questionnaire, '{}'::jsonb)
              || '{"source":["friends_colleagues"],"source_other":null,"source_skipped":false}'::jsonb
          WHERE email = $1
        `,
        [this.email],
      );
      if (result.rowCount !== 1) {
        throw new Error(`Failed to mark E2E user onboarded: ${this.email}`);
      }
    } finally {
      await client.end();
    }
  }

  async createDoc(title: string, content: string, folderId?: string) {
    const res = await this.authedFetch("/api/docs", {method: "POST", body: JSON.stringify({title, content, folder_id: folderId})});
    if (!res.ok) throw new Error(`create doc: ${res.status} ${await res.text()}`);
    const doc = await res.json() as {id: string; revision: number; title: string; content: string};
    this.createdDocIds.push(doc.id); return doc;
  }
  /** `flush` first stores what editors typed into a live doc; without collab it is ignored. */
  async getDoc(id: string, { flush = false } = {}) {
    const res = await this.authedFetch(`/api/docs/${id}${flush ? "?flush=true" : ""}`);
    if (!res.ok) throw new Error(`get doc: ${res.status}`);
    return await res.json() as {id: string; revision: number; title: string; content: string; folder_id: string | null; version_count: number};
  }
  async updateDoc(id: string, base: number, content: string) {
    const res = await this.authedFetch(`/api/docs/${id}`, {method: "PATCH", body: JSON.stringify({base_revision: base, content})});
    if (!res.ok) throw new Error(`update doc: ${res.status} ${await res.text()}`);
    return await res.json() as {revision: number};
  }
  async createDocFolder(title: string) {
    const res = await this.authedFetch("/api/doc-folders", {method: "POST", body: JSON.stringify({title})});
    if (!res.ok) throw new Error(`create folder: ${res.status}`);
    const folder = await res.json() as {id: string}; this.createdDocFolderIds.push(folder.id); return folder;
  }

  /** Create a project and register it for cleanup. */
  async createProject(title: string, opts?: Record<string, unknown>) {
    const res = await this.authedFetch("/api/projects", {
      method: "POST",
      body: JSON.stringify({ title, ...opts }),
    });
    if (!res.ok) {
      throw new Error(`create project failed: ${res.status} ${await res.text()}`);
    }
    const project = await res.json();
    this.createdProjectIds.push(project.id);
    return project as { id: string; title: string; status: string };
  }

  /** Create a workspace custom property definition; archived on cleanup. */
  async createProperty(name: string, type = "text", config?: { options: { name: string; color: string }[] }) {
    const res = await this.authedFetch("/api/properties", {
      method: "POST",
      body: JSON.stringify({ name, type, config }),
    });
    if (!res.ok) {
      throw new Error(`create property failed: ${res.status} ${await res.text()}`);
    }
    const property = await res.json();
    this.createdPropertyIds.push(property.id);
    return property as { id: string; name: string; config: { options?: { id: string; name: string; color: string }[] } };
  }

  async updateProject(id: string, updates: Record<string, unknown>) {
    const res = await this.authedFetch(`/api/projects/${id}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      throw new Error(`update project failed: ${res.status} ${await res.text()}`);
    }
    return res.json();
  }

  async deleteProject(id: string) {
    await this.authedFetch(`/api/projects/${id}`, { method: "DELETE" });
  }

  async createIssue(title: string, opts?: Record<string, unknown>) {
    const res = await this.authedFetch("/api/issues", {
      method: "POST",
      body: JSON.stringify({ title, ...opts }),
    });
    const issue = await res.json();
    this.createdIssueIds.push(issue.id);
    return issue;
  }

  /**
   * Insert a large, deterministic issue fixture in one transaction.
   *
   * Browser E2E coverage for cursor-backed Table views needs 1,000+ rows,
   * which would make setup itself dominate the test if every row went through
   * the HTTP create endpoint. These rows intentionally contain no dependent
   * records; cleanup deletes exactly the returned IDs from the isolated E2E
   * workspace.
   */
  async seedTableIssues(rows: TestTableIssueSeed[]): Promise<TestTableIssue[]> {
    if (rows.length === 0) return [];
    if (!this.workspaceId || !this.email) {
      throw new Error("Cannot seed table issues before login and workspace setup");
    }

    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    try {
      await client.query("BEGIN");
      const userResult = await client.query<{ id: string }>(
        `SELECT id FROM "user" WHERE email = $1`,
        [this.email],
      );
      const creatorId = userResult.rows[0]?.id;
      if (!creatorId) {
        throw new Error(`Cannot resolve E2E creator for ${this.email}`);
      }

      const counterResult = await client.query<{ issue_counter: number }>(
        `
          UPDATE workspace
          SET issue_counter = issue_counter + $2
          WHERE id = $1
          RETURNING issue_counter
        `,
        [this.workspaceId, rows.length],
      );
      const finalCounter = Number(counterResult.rows[0]?.issue_counter);
      if (!Number.isFinite(finalCounter)) {
        throw new Error(`Cannot reserve issue numbers for workspace ${this.workspaceId}`);
      }
      const firstNumber = finalCounter - rows.length + 1;

      const inserted = await client.query<TestTableIssue>(
        `
          INSERT INTO issue (
            workspace_id,
            title,
            status,
            priority,
            creator_type,
            creator_id,
            parent_issue_id,
            position,
            number
          )
          SELECT
            $1::uuid,
            fixture.title,
            fixture.status,
            fixture.priority,
            'member',
            $2::uuid,
            fixture.parent_issue_id,
            fixture.position,
            fixture.number
          FROM unnest(
            $3::text[],
            $4::text[],
            $5::text[],
            $6::uuid[],
            $7::double precision[],
            $8::integer[]
          ) WITH ORDINALITY AS fixture(
            title,
            status,
            priority,
            parent_issue_id,
            position,
            number,
            ordinal
          )
          ORDER BY fixture.ordinal
          RETURNING id, title, status, number
        `,
        [
          this.workspaceId,
          creatorId,
          rows.map((row) => row.title),
          rows.map((row) => row.status ?? "backlog"),
          rows.map((row) => row.priority ?? "none"),
          rows.map((row) => row.parentIssueId ?? null),
          rows.map((row, index) => row.position ?? index + 1),
          rows.map((_row, index) => firstNumber + index),
        ],
      );
      await client.query("COMMIT");
      this.seededIssueIds.push(...inserted.rows.map((row) => row.id));
      return inserted.rows;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      await client.end();
    }
  }

  async deleteIssue(id: string) {
    await this.authedFetch(`/api/issues/${id}`, { method: "DELETE" });
  }

  async createComment(issueId: string, content: string, opts?: { parent_id?: string; attachment_ids?: string[] }) {
    const res = await this.authedFetch(`/api/issues/${issueId}/comments`, {
      method: "POST",
      body: JSON.stringify({ content, ...opts }),
    });
    if (!res.ok) {
      throw new Error(`create comment failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as { id: string };
  }

  async uploadAttachment(filename: string, bytes: Uint8Array, issueId: string) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)]), filename);
    form.append("issue_id", issueId);
    const res = await this.authedFetch("/api/upload-file", { method: "POST", body: form });
    if (!res.ok) throw new Error(`upload failed: ${res.status}`);
    const attachment = await res.json() as { id: string; filename: string; markdown_url: string };
    this.createdAttachmentIds.push(attachment.id);
    return attachment;
  }

  async attachmentResponse(id: string, action: "download" | "office-preview" | "preview-location", signal?: AbortSignal) {
    return this.authedFetch(`/api/attachments/${id}/${action}`, { signal });
  }

  /** Collaboration fixtures use the actual permission-filtered API. */
  async currentUserId(): Promise<string> {
    const response = await this.authedFetch("/api/me");
    if (!response.ok) throw new Error(`read test user failed: ${response.status}`);
    const user = await response.json() as { id: string };
    return user.id;
  }

  async createGroup(title: string, memberIds: string[]) {
    const response = await this.authedFetch("/api/v2/conversations", {
      method: "POST", body: JSON.stringify({ kind: "group", title, participants: memberIds.map((id) => ({ type: "member", id })) }),
    });
    if (!response.ok) throw new Error(`create test group failed: ${response.status}`);
    return await response.json() as { id: string };
  }

  async groupTopics(id: string) {
    const response = await this.authedFetch(`/api/v2/conversations/${id}/topics`);
    if (!response.ok) throw new Error(`list test topics failed: ${response.status}`);
    return await response.json() as { id: string; title: string | null }[];
  }

  async createGroupTopic(id: string, title: string) {
    const response = await this.authedFetch(`/api/v2/conversations/${id}/topics`, { method: "POST", body: JSON.stringify({ title }) });
    if (!response.ok) throw new Error(`create test topic failed: ${response.status}`);
    return await response.json() as { id: string };
  }

  async sendGroupMessage(topicId: string, content: string, attachmentIds: string[] = []) {
    const response = await this.authedFetch(`/api/v2/topics/${topicId}/messages`, { method: "POST", body: JSON.stringify({ content, attachment_ids: attachmentIds }) });
    if (!response.ok) throw new Error(`send test group message failed: ${response.status}`);
    return await response.json() as { message: { id: string }; task_ids: string[] };
  }

  async uploadTopicAttachment(topicId: string, filename: string, bytes: Uint8Array) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)]), filename);
    form.append("topic_id", topicId);
    const response = await this.authedFetch("/api/upload-file", { method: "POST", body: form });
    if (!response.ok) throw new Error(`upload test topic attachment failed: ${response.status}`);
    const attachment = await response.json() as { id: string; markdown_url: string };
    this.createdAttachmentIds.push(attachment.id);
    return attachment;
  }

  async removeGroupParticipant(conversationId: string, userId: string) {
    const response = await this.authedFetch(`/api/v2/conversations/${conversationId}/participants/member/${userId}`, { method: "DELETE" });
    if (!response.ok) throw new Error(`remove test group participant failed: ${response.status}`);
  }

  /** Uses the same workspace/auth boundary as report previews. */
  async reportFeedbackResponse(id: string, action = "", method = "GET", body?: unknown) {
    return this.authedFetch(`/api/attachments/${encodeURIComponent(id)}/report-feedback${action ? "/" + action : ""}`, {
      method, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  /** For an isolated test workspace, removed with deleteWorkspace after the test.
   * The inert cloud runtime never launches a real agent. */
  async createChatSessionFixture() {
    if (!this.workspaceId || !this.email) throw new Error("Chat fixture requires a workspace and user");
    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    let agentId: string;
    try {
      await client.query("BEGIN");
      const runtime = await client.query<{ id: string }>(
        `INSERT INTO agent_runtime (workspace_id, name, runtime_mode, provider, status, device_info, metadata, last_seen_at)
         VALUES ($1, 'E2E chat runtime', 'cloud', 'e2e_chat_runtime', 'online', 'E2E chat runtime', '{}'::jsonb, now())
         RETURNING id`,
        [this.workspaceId],
      );
      const agent = await client.query<{ id: string }>(
        `INSERT INTO agent (workspace_id, name, description, runtime_mode, runtime_config, runtime_id, visibility, max_concurrent_tasks, owner_id)
         SELECT $1, 'E2E Chat Agent', '', 'cloud', '{}'::jsonb, $2, 'workspace', 1, id FROM "user" WHERE email = $3
         RETURNING id`,
        [this.workspaceId, runtime.rows[0].id, this.email],
      );
      if (agent.rows.length !== 1) throw new Error("E2E chat owner missing");
      agentId = agent.rows[0].id;
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      await client.end();
    }
    // Use the public create path so an empty first-party session has the
    // durable explicitly-created marker required by the visibility gate.
    const res = await this.authedFetch("/api/chat/sessions", {
      method: "POST",
      body: JSON.stringify({ agent_id: agentId, title: "E2E Chat Attachment Session" }),
    });
    if (!res.ok) throw new Error(`create chat session failed: ${res.status} ${await res.text()}`);
    const session = (await res.json()) as { id: string };
    return session;
  }

  async uploadChatAttachment(sessionId: string, filename: string, bytes: Uint8Array) {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(bytes)], { type: "image/png" }), filename);
    form.append("chat_session_id", sessionId);
    const res = await this.authedFetch("/api/upload-file", { method: "POST", body: form });
    if (!res.ok) throw new Error(`chat upload failed: ${res.status} ${await res.text()}`);
    const attachment = (await res.json()) as {
      id: string; url: string; chat_session_id: string | null; chat_message_id: string | null;
    };
    this.createdAttachmentIds.push(attachment.id);
    return attachment;
  }

  async sendChatMessage(sessionId: string, content: string, attachmentIds: string[]) {
    return this.authedFetch(`/api/chat/sessions/${sessionId}/messages`, {
      method: "POST",
      body: JSON.stringify({ content, attachment_ids: attachmentIds }),
    });
  }

  async seedCommentNotification(issueId: string, commentId: string, title: string) {
    if (!this.workspaceId || !this.email) throw new Error("Select a workspace before seeding a notification");
    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    try {
      await client.query(
        `INSERT INTO inbox_item (workspace_id, recipient_type, recipient_id, actor_type, actor_id, type, issue_id, title, details)
         SELECT $1, 'member', id, 'member', id, 'new_comment', $2, $3, $4::jsonb FROM "user" WHERE email = $5`,
        [this.workspaceId, issueId, title, JSON.stringify({ comment_id: commentId }), this.email],
      );
    } finally {
      await client.end();
    }
  }

  /** Seed an owned runtime without launching an actual agent tool. */
  async seedRuntime(name: string): Promise<string> {
    if (!this.workspaceId || !this.email) throw new Error("Select a workspace before seeding a runtime");
    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    try {
      const result = await client.query(
        `INSERT INTO agent_runtime (workspace_id, name, runtime_mode, provider, status, owner_id, last_seen_at)
         SELECT $1, $2, 'local', 'claude', 'online', id, now() FROM "user" WHERE email = $3 RETURNING id`,
        [this.workspaceId, name, this.email],
      );
      return result.rows[0].id as string;
    } finally {
      await client.end();
    }
  }

  /** Adds an existing user to this client's workspace and returns the member id. */
  async addMemberByEmail(email: string, role: "admin" | "member" = "member"): Promise<string> {
    if (!this.workspaceId) throw new Error("Cannot add a member before a workspace is selected");
    const client = new pg.Client(DATABASE_URL);
    await client.connect();
    try {
      const result = await client.query(
        `INSERT INTO member (workspace_id, user_id, role)
         SELECT $1, id, $3 FROM "user" WHERE email = $2
         RETURNING id`,
        [this.workspaceId, email, role],
      );
      if (result.rowCount !== 1) throw new Error(`No user with email ${email}`);
      return result.rows[0].id as string;
    } finally {
      await client.end();
    }
  }

  async removeMember(memberId: string) {
    const res = await this.authedFetch(`/api/workspaces/${this.workspaceId}/members/${memberId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error(`remove member failed: ${res.status} ${await res.text()}`);
    }
  }

  /** Deletes this client's workspace; only for workspaces a test created. */
  async deleteWorkspace() {
    if (!this.workspaceId) return;
    const res = await this.authedFetch(`/api/workspaces/${this.workspaceId}`, { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(`delete workspace failed: ${res.status} ${await res.text()}`);
  }

  async updateWorkspaceName(name: string) {
    if (!this.workspaceId) throw new Error("No workspace selected");
    const res = await this.authedFetch(`/api/workspaces/${this.workspaceId}`, {
      method: "PATCH", body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`update workspace failed: ${res.status} ${await res.text()}`);
  }

  /** Server-side issue search, for comparing against what the UI shows. */
  async searchIssues(q: string, opts: { includeClosed?: boolean; limit?: number } = {}) {
    const params = new URLSearchParams({ q, limit: String(opts.limit ?? 20) });
    if (opts.includeClosed) params.set("include_closed", "true");
    const res = await this.authedFetch(`/api/issues/search?${params}`);
    if (!res.ok) {
      throw new Error(`search issues failed: ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as { issues: { id: string; identifier: string; title: string }[] };
  }

  async updateIssue(id: string, updates: Record<string, unknown>) {
    const res = await this.authedFetch(`/api/issues/${id}`, {
      method: "PUT",
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      throw new Error(`update issue failed: ${res.status} ${await res.text()}`);
    }
    return res.json();
  }

  async getIssue(id: string) {
    const res = await this.authedFetch(`/api/issues/${id}`);
    if (!res.ok) throw new Error(`get issue: ${res.status}`);
    return await res.json() as {id: string; status: string; description: string | null; description_revision?: number};
  }

  /** The local edit `multica issue edit-description` sends. */
  async editIssueDescription(id: string, oldText: string, newText: string) {
    const res = await this.authedFetch(`/api/issues/${id}/description/edits`, {
      method: "POST",
      body: JSON.stringify({ edits: [{ old_text: oldText, new_text: newText }] }),
    });
    if (!res.ok) throw new Error(`edit issue description: ${res.status} ${await res.text()}`);
    return await res.json() as {description: string | null};
  }

  async listIssueActivity(id: string) {
    const res = await this.authedFetch(`/api/issues/${id}/timeline`);
    if (!res.ok) throw new Error(`issue timeline: ${res.status}`);
    const entries = await res.json() as {type: string; action?: string; actor_id: string; details?: Record<string, string>}[];
    return entries.filter((entry) => entry.type === "activity");
  }

  /** Clean up all issues created during this test. */
  async cleanup() {
    for (const id of this.createdAttachmentIds) {
      await this.authedFetch(`/api/attachments/${id}`, { method: "DELETE" });
    }
    this.createdAttachmentIds = [];
    for (const id of this.createdDocIds) await this.authedFetch(`/api/docs/${id}`, {method: "DELETE"});
    this.createdDocIds = [];
    for (const id of this.createdDocFolderIds.reverse()) await this.authedFetch(`/api/doc-folders/${id}`, {method: "DELETE"});
    this.createdDocFolderIds = [];

    if (this.seededIssueIds.length > 0 && this.workspaceId) {
      const client = new pg.Client(DATABASE_URL);
      await client.connect();
      try {
        await client.query(
          `DELETE FROM issue WHERE workspace_id = $1 AND id = ANY($2::uuid[])`,
          [this.workspaceId, this.seededIssueIds],
        );
      } finally {
        await client.end();
      }
      this.seededIssueIds = [];
    }
    for (const id of this.createdIssueIds) {
      try {
        await this.deleteIssue(id);
      } catch {
        /* ignore — may already be deleted */
      }
    }
    this.createdIssueIds = [];
    // Projects last: an issue delete leaves no project reference behind, and
    // dropping the project first would strand the issues in the list.
    for (const id of this.createdProjectIds) {
      try {
        await this.deleteProject(id);
      } catch {
        /* ignore — may already be deleted */
      }
    }
    this.createdProjectIds = [];
    // Definitions cannot be deleted, only archived; archiving takes them out
    // of every picker so later tests see the catalog they expect.
    for (const id of this.createdPropertyIds) {
      try {
        await this.authedFetch(`/api/properties/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ archived: true }),
        });
      } catch {
        /* ignore */
      }
    }
    this.createdPropertyIds = [];
  }

  getToken() {
    return this.token;
  }

  async createGroupChatFixture(title: string) {
    const me = await this.authedFetch("/api/me");
    if (!me.ok) throw new Error(`Read group creator: ${me.status}`);
    const user = (await me.json()) as { id: string };
    const response = await this.authedFetch("/api/v2/conversations", {
      method: "POST",
      body: JSON.stringify({ kind: "group", title, participants: [{ type: "member", id: user.id }] }),
    });
    if (!response.ok) throw new Error(`Create group: ${response.status} ${await response.text()}`);
    const conversation = (await response.json()) as { id: string };
    const created = await this.authedFetch(`/api/v2/conversations/${conversation.id}/topics`, {
      method: "POST", body: JSON.stringify({ title: "Batch upload" }),
    });
    if (!created.ok) throw new Error(`Create topic: ${created.status} ${await created.text()}`);
    const topic = (await created.json()) as { id: string };
    return { conversationId: conversation.id, topicId: topic.id };
  }

  getEmail() {
    if (!this.email) {
      throw new Error("Test API client is not logged in");
    }
    return this.email;
  }

  private async authedFetch(path: string, init?: RequestInit) {
    const headers: Record<string, string> = {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...((init?.headers as Record<string, string>) ?? {}),
    };
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;
    if (this.workspaceSlug) headers["X-Workspace-Slug"] = this.workspaceSlug;
    else if (this.workspaceId) headers["X-Workspace-ID"] = this.workspaceId;
    return fetch(`${API_BASE}${path}`, { ...init, headers });
  }
}
