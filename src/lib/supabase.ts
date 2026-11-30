import { createClient, type SupabaseClient, type RealtimeChannel } from "@supabase/supabase-js";
import { 
  Task, 
  TeamMember, 
  CalendarEvent, 
  PersonalCalendarEvent, 
  Poll, 
  PollOption, 
  Notification, 
  TaskComment, 
  TaskStatus, 
  TaskPriority, 
  UserRole,
  normalizeEmail,
  OpinionArticle,
  ProbiTrackerState,
  IssueAssessmentEntry,
  IssueAssessments,
  AssessmentReply,
  DEFAULT_PROBI_CONGRATS_MESSAGE,
  SecMeet,
  SecMeetItem,
  SecMeetKind,
  SecMeetStatus,
  SecMeetProgress,
  AttendanceStatus,
  DispoResponses,
  DEFAULT_F2F_BUTTON_LABEL,
  DEFAULT_F2F_TEMPLATE_URL,
  DISPO_CATEGORIES,
  emptyDispo
} from "../types";
import { getOfficialDisplayName, resolveMemberEmail } from "./memberUtils";
import { MEDIUM_CANVA_LINK } from "./canvaTemplates";
import { isOnlineTask, taskKindOf } from "./taskRelease";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export type AppProfile = {
  id: string;
  email: string;
  full_name?: string | null;
  role?: string | null;
  college?: string | null;
  contact?: string | null;
  avatar_url?: string | null;
};

export interface TetrisHighScore {
  memberName: string;
  score: number;
  level: number;
  updatedAt: string;
  isCurrentUser: boolean;
}

// UUID validation helper
function ensureUuid(id?: string | null): string {
  if (typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return id;
  }
  return crypto.randomUUID();
}

// ============================================================================
// AUTHENTICATION
// ============================================================================

export async function getSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function onAuthStateChange(callback: (event: string, session: any) => void) {
  if (!supabase) return { unsubscribe: () => {} };
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return subscription;
}

export async function signInWithEmailPassword(email: string, password: string) {
  if (!supabase) throw new Error("Supabase client is not configured.");
  const cleanEmail = normalizeEmail(email).toLowerCase();
  return await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password: password.trim()
  });
}

export async function signOut() {
  if (!supabase) return;
  return await supabase.auth.signOut();
}

export async function fetchUserProfile(userId: string): Promise<AppProfile | null> {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    console.warn("User profile lookup failed:", error.message);
    return null;
  }
  return data as AppProfile | null;
}

export async function fetchUserProfileByEmail(email: string): Promise<AppProfile | null> {
  if (!supabase || !email) return null;
  const normalizedEmail = normalizeEmail(email).toLowerCase();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role")
    .ilike("email", normalizedEmail)
    .maybeSingle();

  if (error) {
    console.warn("Profile lookup by email failed:", error.message);
    return null;
  }
  return data as AppProfile | null;
}

// ============================================================================
// MEMBERS
// ============================================================================

export function memberFromDb(row: any): TeamMember {
  return {
    id: row.id,
    name: row.name || "",
    displayName: row.display_name || row.name || "",
    role: (row.role as UserRole) || "Layout Staffer",
    college: row.college || "",
    email: row.email || "",
    contact: row.contact || "",
    statusSem1: row.status_sem1 || "Active",
    statusSem2: row.status_sem2 || "Active",
    type: row.type || "layout",
    xp: row.xp ?? 0,
    level: row.level ?? 1,
    completedTasks: row.completed_tasks ?? 0,
    currentSemPubs: row.current_sem_pubs ?? 0,
    schedule: typeof row.schedule === "object" ? row.schedule : (row.schedule || ""),
    avatarUrl: row.avatar_url || undefined,
    pin: row.pin || undefined
  };
}

// A failed roster read used to leave the app with zero members, after which the
// directory and dashboards filled in placeholder data for all 10 accounts. Sort in
// JS so the read carries no schema-cache dependency, and let the server re-read the
// table with its service key whenever the browser read fails or comes back empty.
export async function fetchMembers(): Promise<TeamMember[]> {
  const byName = (list: TeamMember[]) =>
    list.sort((a, b) => (a.displayName || a.name || "").localeCompare(b.displayName || b.name || ""));

  if (supabase) {
    const { data, error } = await supabase.from("members").select("*");
    if (!error && (data || []).length > 0) {
      return byName((data || []).map(memberFromDb));
    }
    if (error) console.error("Error fetching members:", error.message);
  }

  try {
    const response = await fetch("/api/members");
    if (response.ok) {
      const rows = (await response.json()) as TeamMember[];
      if (Array.isArray(rows)) return byName(rows);
    }
  } catch (err) {
    console.error("Fallback roster read failed:", err);
  }

  return [];
}

export async function upsertMember(member: Partial<TeamMember>): Promise<void> {
  if (!supabase) return;
  const row = {
    id: member.id,
    name: member.name,
    display_name: member.displayName,
    role: member.role,
    college: member.college,
    email: member.email,
    contact: member.contact,
    status_sem1: member.statusSem1,
    status_sem2: member.statusSem2,
    type: member.type,
    xp: member.xp,
    level: member.level,
    completed_tasks: member.completedTasks,
    current_sem_pubs: member.currentSemPubs,
    schedule: typeof member.schedule === "string" ? { note: member.schedule } : member.schedule,
    avatar_url: member.avatarUrl,
    updated_at: new Date().toISOString()
  };
  const { error } = await supabase.from("members").upsert(row, { onConflict: "id" });
  if (error) console.error("Error upserting member:", error.message);
}

// ============================================================================
// TASKS
// ============================================================================

export function taskFromDb(row: any): Task {
  // The tasks table has no assignee columns; the assigned artist's display name lives
  // in illus_layout, so the assignee email is re-derived from the member registry.
  const illusLayout = row.illus_layout || "Unassigned";
  const title = row.title || "";
  const typeOfRelease = row.type_of_release || "Online Article";
  // Rows saved before task_kind existed carry no pipeline marker, so the kind is
  // resolved here once and every screen reads the same answer.
  const taskKind = row.task_kind || taskKindOf({ title, typeOfRelease });
  return {
    id: row.id,
    title,
    typeOfRelease,
    taskKind,
    typeOfContent: row.type_of_content || "feats artx",
    writer: row.writer || "",
    illusLayout,
    assigneeEmail: resolveMemberEmail(illusLayout) || undefined,
    assigneeName: illusLayout !== "Unassigned" ? illusLayout : undefined,
    graphics: row.graphics || "",
    progress: (row.progress as TaskStatus) || "Not Started",
    writeup: row.writeup || "",
    priority: (row.priority as TaskPriority) || "Medium",
    releaseDate: row.release_date || "",
    time: row.time || undefined,
    estimatedHours: row.estimated_hours != null ? Number(row.estimated_hours) : undefined,
    actualHours: row.actual_hours != null ? Number(row.actual_hours) : undefined,
    notes: row.notes || "",
    reviewers: Array.isArray(row.reviewers) ? row.reviewers : [],
    files: Array.isArray(row.files) ? row.files : [],
    commentsCount: row.comments_count != null ? Number(row.comments_count) : 0,
    revisionCount: row.revision_count != null ? Number(row.revision_count) : 0,
    lastUpdated: row.last_updated || row.updated_at || new Date().toISOString(),
    canvaLink: row.canva_link || undefined,
    // ?? so a link the editors cleared stays cleared; NULL (never set) still
    // falls back to the standard Medium template for pubmat tasks.
    mediumCanvaLink: row.medium_canva_link ?? (isOnlineTask({ title, typeOfRelease, taskKind }) ? MEDIUM_CANVA_LINK : undefined),
    pubmatLink: row.pubmat_link || undefined,
    draftLink: row.draft_link || undefined,
    addedToLayout: row.added_to_layout || undefined,
    graphicsIllus: row.graphics_illus || undefined,
    onlineHandler: row.online_handler || undefined,
    sourceSheetTitle: row.source_sheet_title || undefined,
    isPendingConfirmation: Boolean(row.is_pending_confirmation)
  };
}

export function taskToDb(task: Partial<Task>): any {
  const id = ensureUuid(task.id);
  // assignee_email/assignee_name do not exist in the tasks table; the assignment is
  // persisted through illus_layout (the artist display name) instead.
  const assigneeLabel =
    task.illusLayout && task.illusLayout !== "Unassigned"
      ? task.illusLayout
      : task.assigneeName ||
        (task.assigneeEmail ? getOfficialDisplayName(task.assigneeEmail) : "") ||
        "Unassigned";
  return {
    id,
    title: task.title ?? "Untitled Task",
    type_of_release: task.typeOfRelease ?? "Online Article",
    task_kind: task.taskKind ?? null,
    type_of_content: task.typeOfContent ?? "feats artx",
    writer: task.writer ?? "",
    illus_layout: assigneeLabel,
    graphics: task.graphics ?? "",
    progress: task.progress ?? "Not Started",
    writeup: task.writeup ?? "",
    priority: task.priority ?? "Medium",
    release_date: task.releaseDate ?? "",
    time: task.time ?? null,
    estimated_hours: task.estimatedHours != null ? task.estimatedHours : null,
    actual_hours: task.actualHours != null ? task.actualHours : null,
    notes: task.notes ?? "",
    reviewers: Array.isArray(task.reviewers) ? task.reviewers : [],
    files: Array.isArray(task.files) ? task.files : [],
    comments_count: task.commentsCount ?? 0,
    revision_count: task.revisionCount ?? 0,
    last_updated: task.lastUpdated ? new Date(task.lastUpdated).toISOString() : new Date().toISOString(),
    canva_link: task.canvaLink ?? null,
    medium_canva_link: task.mediumCanvaLink ?? null,
    pubmat_link: task.pubmatLink ?? null,
    draft_link: task.draftLink ?? null,
    added_to_layout: task.addedToLayout ?? null,
    graphics_illus: task.graphicsIllus ?? null,
    online_handler: task.onlineHandler ?? null,
    source_sheet_title: task.sourceSheetTitle ?? null,
    is_pending_confirmation: Boolean(task.isPendingConfirmation),
    updated_at: new Date().toISOString()
  };
}

export async function fetchTasks(): Promise<Task[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("tasks").select("*").order("created_at", { ascending: false });
  if (error) {
    console.error("Error fetching tasks:", error.message);
    return [];
  }
  return (data || []).map(taskFromDb);
}

export async function upsertTask(task: Partial<Task>): Promise<Task | null> {
  if (!supabase) return null;
  const dbPayload = taskToDb(task);
  let { data, error } = await supabase.from("tasks").upsert(dbPayload).select().single();
  // Retry without any column the deployed schema doesn't have yet (migration not
  // applied), e.g. "Could not find the 'x' column of 'tasks' in the schema cache".
  let attempts = 0;
  while (error?.code === "PGRST204" && attempts < 3) {
    const missingColumn = /'([^']+)' column/.exec(error.message || "")?.[1];
    if (!missingColumn || !(missingColumn in dbPayload)) break;
    delete dbPayload[missingColumn];
    ({ data, error } = await supabase.from("tasks").upsert(dbPayload).select().single());
    attempts++;
  }
  if (error) {
    console.error("Error saving task to Supabase:", error.message);
    return null;
  }
  return taskFromDb(data);
}

export async function deleteTask(taskId: string): Promise<boolean> {
  if (!supabase || !taskId) return false;
  const { error } = await supabase.from("tasks").delete().eq("id", taskId);
  if (error) {
    console.error("Error deleting task:", error.message);
    return false;
  }
  return true;
}

// ============================================================================
// TASK COMMENTS
// ============================================================================

const COMMENT_IMAGE_ENVELOPE = "__MKULE_COMMENT_V1__";
const isCommentImageDataUrl = (value: unknown): value is string =>
  typeof value === "string" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(value);

export function commentFromDb(row: any): TaskComment {
  const storedText = row.text || "";
  let text = storedText;
  let images: string[] | undefined;
  let editedAt: string | undefined;
  let removedAt: string | undefined;
  let isSystem = false;
  if (storedText.startsWith(COMMENT_IMAGE_ENVELOPE)) {
    try {
      const payload = JSON.parse(storedText.slice(COMMENT_IMAGE_ENVELOPE.length));
      text = typeof payload.text === "string" ? payload.text : "";
      images = Array.isArray(payload.images) ? payload.images.filter(isCommentImageDataUrl).slice(0, 5) : [];
      editedAt = typeof payload.editedAt === "string" ? payload.editedAt : undefined;
      removedAt = typeof payload.removedAt === "string" ? payload.removedAt : undefined;
      isSystem = payload.isSystem === true;
    } catch {
      text = storedText;
    }
  }
  return {
    id: row.id,
    taskId: row.task_id,
    authorName: row.author_name || "Staff",
    authorEmail: row.author_email || "",
    text,
    timestamp: row.timestamp || row.created_at || new Date().toISOString(),
    ...(images?.length ? { images } : {}),
    ...(editedAt ? { editedAt } : {}),
    ...(removedAt ? { removedAt } : {}),
    ...(isSystem ? { isSystem } : {})
  };
}

function commentTextForDb(comment: Partial<TaskComment>): string {
  const images = Array.isArray(comment.images) ? comment.images.filter(isCommentImageDataUrl).slice(0, 5) : [];
  const text = comment.text || "";
  if (!images.length && !comment.editedAt && !comment.removedAt && !comment.isSystem) return text;
  return `${COMMENT_IMAGE_ENVELOPE}${JSON.stringify({
    text,
    images,
    ...(comment.editedAt ? { editedAt: comment.editedAt } : {}),
    ...(comment.removedAt ? { removedAt: comment.removedAt } : {}),
    ...(comment.isSystem ? { isSystem: true } : {})
  })}`;
}

export async function fetchComments(taskId?: string): Promise<TaskComment[]> {
  if (!supabase) return [];
  let query = supabase.from("task_comments").select("*").order("timestamp", { ascending: true });
  if (taskId) query = query.eq("task_id", taskId);
  const { data, error } = await query;
  if (error) {
    console.error("Error fetching comments:", error.message);
    return [];
  }
  return (data || []).map(commentFromDb);
}

export async function createComment(comment: Partial<TaskComment>): Promise<TaskComment | null> {
  if (!supabase || !comment.taskId) return null;
  const text = comment.text || "";
  const images = Array.isArray(comment.images) ? comment.images.filter(isCommentImageDataUrl).slice(0, 5) : [];
  if (!text.trim() && images.length === 0) return null;
  const id = ensureUuid(comment.id);
  const row = {
    id,
    task_id: comment.taskId,
    author_name: comment.authorName || "Staff",
    author_email: comment.authorEmail || "",
    text: commentTextForDb(comment),
    timestamp: comment.timestamp ? new Date(comment.timestamp).toISOString() : new Date().toISOString()
  };
  const { data, error } = await supabase.from("task_comments").insert(row).select().single();
  if (error) {
    console.error("Error creating comment:", error.message);
    return null;
  }
  return commentFromDb(data);
}

export async function updateComment(comment: Partial<TaskComment>): Promise<TaskComment | null> {
  if (!supabase || !comment.id) return null;
  const { data, error } = await supabase
    .from("task_comments")
    .update({ text: commentTextForDb(comment) })
    .eq("id", comment.id)
    .select()
    .maybeSingle();
  if (error || !data) {
    if (error) console.error("Error updating comment:", error.message);
    return null;
  }
  return commentFromDb(data);
}

export async function deleteComment(commentId: string): Promise<boolean> {
  if (!supabase || !commentId) return false;
  const { error } = await supabase.from("task_comments").delete().eq("id", commentId);
  return !error;
}

// Re-key every message of a replaced task onto its successor task so workspace
// chats (issue and online) keep their history when a task is re-dispatched,
// re-imported, or regenerated with a new id. Only explicit message deletion
// (removedAt) ever takes a message out of a chat.
export async function retargetComments(fromTaskId: string, toTaskId: string): Promise<boolean> {
  if (!supabase || !fromTaskId || !toTaskId || fromTaskId === toTaskId) return false;
  const { error } = await supabase
    .from("task_comments")
    .update({ task_id: toTaskId })
    .eq("task_id", fromTaskId);
  if (error) {
    console.error("Error retargeting comments:", error.message);
    return false;
  }
  return true;
}

// ============================================================================
// CALENDAR EVENTS (Desk/Team Calendar)
// ============================================================================

export function calendarEventFromDb(row: any): CalendarEvent {
  return {
    id: row.id,
    title: row.title || "",
    start: row.start_at ? row.start_at.substring(0, 10) : "",
    end: row.ends_at ? row.ends_at.substring(0, 10) : undefined,
    type: (row.type as any) || "meeting",
    description: row.description || ""
  };
}

export async function fetchCalendarEvents(): Promise<CalendarEvent[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("calendar_events").select("*").order("start_at", { ascending: true });
  if (error) {
    console.error("Error fetching calendar events:", error.message);
    return [];
  }
  return (data || []).map(calendarEventFromDb);
}

export async function upsertCalendarEvent(event: Partial<CalendarEvent>): Promise<CalendarEvent | null> {
  if (!supabase) return null;
  const id = ensureUuid(event.id);
  const startDate = event.start ? (event.start.includes("T") ? event.start : `${event.start}T00:00:00.000Z`) : new Date().toISOString();
  const endDate = event.end ? (event.end.includes("T") ? event.end : `${event.end}T23:59:59.000Z`) : null;
  const row = {
    id,
    title: event.title || "Meeting",
    start_at: startDate,
    ends_at: endDate,
    type: event.type || "meeting",
    description: event.description || ""
  };
  const { data, error } = await supabase.from("calendar_events").upsert(row).select().single();
  if (error) {
    console.error("Error saving calendar event:", error.message);
    return null;
  }
  return calendarEventFromDb(data);
}

export async function deleteCalendarEvent(id: string): Promise<boolean> {
  if (!supabase || !id) return false;
  const { error } = await supabase.from("calendar_events").delete().eq("id", id);
  return !error;
}

// ============================================================================
// PERSONAL CALENDAR EVENTS
// ============================================================================

export function personalEventFromDb(row: any): PersonalCalendarEvent {
  return {
    id: row.id,
    userEmail: row.user_email,
    title: row.title || "",
    date: row.date || "",
    time: row.time || undefined,
    notes: row.notes || undefined,
    category: (row.category as any) || "Personal",
    completed: Boolean(row.completed),
    createdAt: row.created_at
  };
}

export async function fetchPersonalEvents(userEmail: string): Promise<PersonalCalendarEvent[]> {
  if (!supabase || !userEmail) return [];
  const cleanEmail = normalizeEmail(userEmail).toLowerCase();
  const { data, error } = await supabase
    .from("personal_calendar_events")
    .select("*")
    .ilike("user_email", cleanEmail)
    .order("date", { ascending: true });
  if (error) {
    console.error("Error fetching personal events:", error.message);
    return [];
  }
  return (data || []).map(personalEventFromDb);
}

export async function upsertPersonalEvent(event: Partial<PersonalCalendarEvent>): Promise<PersonalCalendarEvent | null> {
  if (!supabase || !event.userEmail || !event.title) return null;
  const id = ensureUuid(event.id);
  const row = {
    id,
    user_email: normalizeEmail(event.userEmail).toLowerCase(),
    title: event.title,
    date: event.date,
    time: event.time || null,
    notes: event.notes || null,
    category: event.category || "Personal",
    completed: Boolean(event.completed)
  };
  const { data, error } = await supabase.from("personal_calendar_events").upsert(row).select().single();
  if (error) {
    console.error("Error saving personal event:", error.message);
    return null;
  }
  return personalEventFromDb(data);
}

export async function deletePersonalEvent(id: string, userEmail?: string): Promise<boolean> {
  if (!supabase || !id) return false;
  let query = supabase.from("personal_calendar_events").delete().eq("id", id);
  if (userEmail) query = query.ilike("user_email", normalizeEmail(userEmail).toLowerCase());
  const { error } = await query;
  return !error;
}

// ============================================================================
// POLLS & POLL OPTIONS
// ============================================================================

export async function fetchPolls(): Promise<Poll[]> {
  if (!supabase) return [];
  const { data: pollsData, error: pollsErr } = await supabase.from("polls").select("*").order("created_at", { ascending: false });
  if (pollsErr) {
    console.error("Error fetching polls:", pollsErr.message);
    return [];
  }
  const { data: optionsData, error: optionsErr } = await supabase.from("poll_options").select("*").order("created_at", { ascending: true }).order("id", { ascending: true });
  if (optionsErr) {
    console.error("Error fetching poll options:", optionsErr.message);
  }

  const optionsByPoll = new Map<string, PollOption[]>();
  for (const opt of (optionsData || [])) {
    const list = optionsByPoll.get(opt.poll_id) || [];
    list.push({
      id: opt.id,
      text: opt.text || "",
      votes: Array.isArray(opt.votes) ? opt.votes : []
    });
    optionsByPoll.set(opt.poll_id, list);
  }

  return (pollsData || []).map((p: any) => ({
    id: p.id,
    question: p.question || "",
    options: optionsByPoll.get(p.id) || [],
    category: p.category || "design",
    anonymous: Boolean(p.anonymous),
    active: Boolean(p.active),
    endsAt: p.ends_at || "",
    creator: p.creator || "",
    allowMemberOptions: Boolean(p.allow_member_options)
  }));
}

export async function createPoll(poll: Partial<Poll>): Promise<Poll | null> {
  if (!supabase || !poll.question) return null;
  const pollId = ensureUuid(poll.id);
  const pollRow = {
    id: pollId,
    question: poll.question,
    category: poll.category || "design",
    anonymous: Boolean(poll.anonymous),
    active: poll.active !== false,
    ends_at: poll.endsAt ? new Date(poll.endsAt).toISOString() : null,
    creator: poll.creator || "",
    allow_member_options: Boolean(poll.allowMemberOptions)
  };
  const { data: insertedPoll, error: pollErr } = await supabase.from("polls").insert(pollRow).select().single();
  if (pollErr) {
    console.error("Error creating poll:", pollErr.message);
    return null;
  }

  const optionRows = (poll.options || []).map((opt, index) => ({
    id: ensureUuid(opt.id),
    poll_id: pollId,
    text: opt.text,
    votes: Array.isArray(opt.votes) ? opt.votes : [],
    // created_at is the only orderable column on poll_options; stagger it per
    // option so fetches can restore the order the options were added in
    created_at: new Date(Date.now() + index).toISOString()
  }));

  if (optionRows.length > 0) {
    const { error: optErr } = await supabase.from("poll_options").insert(optionRows);
    if (optErr) console.error("Error creating poll options:", optErr.message);
  }

  return {
    id: insertedPoll.id,
    question: insertedPoll.question,
    options: optionRows.map(o => ({ id: o.id, text: o.text, votes: o.votes })),
    category: insertedPoll.category,
    anonymous: Boolean(insertedPoll.anonymous),
    active: Boolean(insertedPoll.active),
    endsAt: insertedPoll.ends_at || "",
    creator: insertedPoll.creator,
    allowMemberOptions: Boolean(insertedPoll.allow_member_options)
  };
}

// Opens or closes a poll for options contributed by layout members.
export async function updatePollMemberOptions(pollId: string, allow: boolean): Promise<boolean> {
  if (!supabase || !pollId) return false;
  const { error } = await supabase
    .from("polls")
    .update({ allow_member_options: allow, updated_at: new Date().toISOString() })
    .eq("id", pollId);
  if (error) console.error("Error updating poll settings:", error.message);
  return !error;
}

// Adds a response choice to an existing poll. The caller keeps the same option id in
// its local state, so realtime refreshes from the database do not duplicate the row.
export async function createPollOption(
  pollId: string,
  optionId: string,
  text: string
): Promise<boolean> {
  if (!supabase || !pollId || !text.trim()) return false;
  const { error } = await supabase.from("poll_options").insert({
    id: ensureUuid(optionId),
    poll_id: pollId,
    text: text.trim(),
    votes: []
  });
  if (error) console.error("Error adding poll option:", error.message);
  return !error;
}

export async function updatePollOptionVotes(optionId: string, votes: string[]): Promise<boolean> {
  if (!supabase || !optionId) return false;
  const { error } = await supabase.from("poll_options").update({ votes }).eq("id", optionId);
  return !error;
}

export async function deletePoll(pollId: string): Promise<boolean> {
  if (!supabase || !pollId) return false;
  const { error } = await supabase.from("polls").delete().eq("id", pollId);
  return !error;
}

// ============================================================================
// NOTIFICATIONS
// ============================================================================

// The notifications table has no per-account column, so the intended recipients are
// stored inside read_by as "target:<email>" entries alongside plain read-receipt emails.
const TARGET_PREFIX = "target:";

export function notificationFromDb(row: any): Notification {
  const rawReadBy: string[] = Array.isArray(row.read_by) ? row.read_by : [];
  return {
    id: row.id,
    title: row.title || "",
    message: row.message || "",
    type: row.type || "info",
    timestamp: row.timestamp || row.created_at || new Date().toISOString(),
    readBy: rawReadBy.filter((entry) => !entry.startsWith(TARGET_PREFIX)),
    targetEmails: rawReadBy
      .filter((entry) => entry.startsWith(TARGET_PREFIX))
      .map((entry) => entry.slice(TARGET_PREFIX.length))
  };
}

export async function fetchNotifications(): Promise<Notification[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("notifications").select("*").order("timestamp", { ascending: false }).limit(50);
  if (error) {
    console.error("Error fetching notifications:", error.message);
    return [];
  }
  return (data || []).map(notificationFromDb);
}

export async function createNotification(n: Partial<Notification>): Promise<Notification | null> {
  if (!supabase || !n.title) return null;
  const id = ensureUuid(n.id);
  const targets = Array.from(new Set(
    (n.targetEmails || [])
      .map((email) => normalizeEmail(email).toLowerCase())
      .filter(Boolean)
  ));
  const row = {
    id,
    title: n.title,
    message: n.message || "",
    type: n.type || "info",
    timestamp: n.timestamp ? new Date(n.timestamp).toISOString() : new Date().toISOString(),
    read_by: [...(Array.isArray(n.readBy) ? n.readBy : []), ...targets.map((email) => `${TARGET_PREFIX}${email}`)]
  };
  const { data, error } = await supabase.from("notifications").insert(row).select().single();
  if (error) {
    console.error("Error inserting notification:", error.message);
    return null;
  }
  return notificationFromDb(data);
}

export async function markNotificationRead(id: string, userEmail: string): Promise<void> {
  if (!supabase || !id || !userEmail) return;
  const { data } = await supabase.from("notifications").select("read_by").eq("id", id).maybeSingle();
  const currentReadBy: string[] = Array.isArray(data?.read_by) ? data.read_by : [];
  if (!currentReadBy.includes(userEmail)) {
    await supabase.from("notifications").update({
      read_by: [...currentReadBy, userEmail]
    }).eq("id", id);
  }
}

// ============================================================================
// ANNOUNCEMENTS
// ============================================================================

export async function fetchAnnouncements(): Promise<any[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("announcements").select("*").order("created_at", { ascending: false });
  if (error) {
    console.error("Error fetching announcements:", error.message);
    return [];
  }
  return data || [];
}

export async function createAnnouncement(ann: { id?: string; title: string; content: string; author?: string; date?: string }): Promise<any> {
  if (!supabase) return null;
  const id = ensureUuid(ann.id);
  const row = {
    id,
    title: ann.title,
    content: ann.content,
    author: ann.author || "Layout Desk",
    date: ann.date || new Date().toISOString().substring(0, 10),
    created_at: new Date().toISOString()
  };
  const { data, error } = await supabase.from("announcements").insert(row).select().single();
  if (error) console.error("Error inserting announcement:", error.message);
  return data;
}

export async function deleteAnnouncement(id: string): Promise<boolean> {
  if (!supabase) return false;
  const uuid = ensureUuid(id);
  const { error } = await supabase.from("announcements").delete().eq("id", uuid);
  if (error) {
    console.error("Error deleting announcement:", error.message);
    return false;
  }
  return true;
}

// ============================================================================
// ISSUE SHEETS & SHARED APP STATE
// ============================================================================

export async function fetchIssueSheets(): Promise<any[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("app_state").select("data").eq("id", "issue_sheets").maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.warn("Issue sheets fetch failed:", error.message);
    return null;
  }
  if (!data?.data) return null;
  return Array.isArray(data.data) ? data.data : null;
}

export async function saveIssueSheets(sheets: any[]): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("app_state").upsert({
    id: "issue_sheets",
    data: sheets,
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error saving issue sheets to app_state:", error.message);
    return false;
  }
  return true;
}

// ============================================================================
// CANVA TEMPLATE DIRECTORY (shared team state via app_state)
// ============================================================================

export interface CanvaDirectoryState {
  links: Record<string, string>;
  custom: Array<{ id: string; name: string; category: string; defaultLink: string; isCustom?: boolean }>;
  removed: string[];
}

function normalizeCanvaState(d: any): CanvaDirectoryState {
  return {
    links: d && typeof d.links === "object" && d.links ? d.links : {},
    custom: d && Array.isArray(d.custom) ? d.custom : [],
    removed: d && Array.isArray(d.removed) ? d.removed : []
  };
}

export async function fetchCanvaState(): Promise<CanvaDirectoryState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("app_state").select("data").eq("id", "canva_templates").maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.warn("Canva templates fetch failed:", error.message);
    return null;
  }
  if (!data?.data || typeof data.data !== "object") return null;
  return normalizeCanvaState(data.data);
}

export async function saveCanvaState(state: CanvaDirectoryState): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("app_state").upsert({
    id: "canva_templates",
    data: state,
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error saving canva templates to app_state:", error.message);
    return false;
  }
  return true;
}

export function subscribeToCanvaState(onChange: (state: CanvaDirectoryState) => void): () => void {
  if (!supabase) return () => {};
  const channelName = `mkule-canva-${Math.random().toString(36).substring(2, 9)}`;
  const channel: RealtimeChannel = supabase.channel(channelName);
  channel.on("postgres_changes", { event: "*", schema: "public", table: "app_state" }, (payload) => {
    const rec = payload.new as any;
    if (rec && rec.id === "canva_templates" && rec.data) {
      onChange(normalizeCanvaState(rec.data));
    }
  });
  channel.subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

// ============================================================================
// MEMBER "LAST OPENED" ACTIVITY (shared team state via app_state)
// ============================================================================

// Timestamps are stored as a single app_state row keyed "member_logins" holding a
// map of normalized member email -> ISO timestamp. Kept in app_state so the feature
// needs no schema migration; only Editor/Deputy views surface it in the UI.
export type MemberLoginMap = Record<string, string>;

export async function fetchMemberLogins(): Promise<MemberLoginMap> {
  if (!supabase) return {};
  const { data, error } = await supabase.from("app_state").select("data").eq("id", "member_logins").maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.warn("Member logins fetch failed:", error.message);
    return {};
  }
  if (!data?.data || typeof data.data !== "object") return {};
  return data.data as MemberLoginMap;
}

export async function recordMemberLogin(email: string): Promise<MemberLoginMap | null> {
  if (!supabase || !email) return null;
  const key = normalizeEmail(email).toLowerCase();
  const existing = await fetchMemberLogins();
  const next: MemberLoginMap = { ...existing, [key]: new Date().toISOString() };
  const { error } = await supabase.from("app_state").upsert({
    id: "member_logins",
    data: next,
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error recording member login:", error.message);
    return null;
  }
  return next;
}

// ============================================================================
// REALTIME SUBSCRIPTION MANAGER
// ============================================================================

export interface RealtimeHandlers {
  onTasksChange?: () => void;
  onCommentsChange?: (payload: any) => void;
  onCalendarChange?: () => void;
  onPersonalEventsChange?: () => void;
  onPollsChange?: () => void;
  onNotificationsChange?: (payload: any) => void;
  onAnnouncementsChange?: () => void;
  onMembersChange?: () => void;
  onIssueSheetsChange?: (data: any) => void;
  onIssueAssessmentsChange?: (data: any) => void;
  onMemberLoginsChange?: (data: MemberLoginMap) => void;
  /** Meetings, items, attendance and minutes. Progress is deliberately not on
      the channel — a broadcast would carry one member's Dispo Check answers to
      everyone subscribed, which the policies forbid. */
  onSecMeetsChange?: () => void;
}

export function subscribeToLayoutRealtime(handlers: RealtimeHandlers): () => void {
  if (!supabase) return () => {};

  const channelName = `mkule-realtime-${Math.random().toString(36).substring(2, 9)}`;
  const channel: RealtimeChannel = supabase.channel(channelName);

  channel
    .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => {
      handlers.onTasksChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "task_comments" }, (payload) => {
      handlers.onCommentsChange?.(payload);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, () => {
      handlers.onCalendarChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "personal_calendar_events" }, () => {
      handlers.onPersonalEventsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "polls" }, () => {
      handlers.onPollsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "poll_options" }, () => {
      handlers.onPollsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, (payload) => {
      handlers.onNotificationsChange?.(payload);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "announcements" }, () => {
      handlers.onAnnouncementsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "members" }, () => {
      handlers.onMembersChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "app_state" }, (payload) => {
      const rec = payload.new as any;
      if (!rec) return;
      if (rec.id === "issue_sheets") {
        handlers.onIssueSheetsChange?.(rec.data);
      } else if (rec.id === "member_logins" && rec.data && typeof rec.data === "object") {
        handlers.onMemberLoginsChange?.(rec.data as MemberLoginMap);
      } else if (rec.id === "issue_assessments") {
        handlers.onIssueAssessmentsChange?.(rec.data);
      }
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sec_meets" }, () => {
      handlers.onSecMeetsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sec_meet_items" }, () => {
      handlers.onSecMeetsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sec_meet_attendance" }, () => {
      handlers.onSecMeetsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sec_meet_minutes" }, () => {
      handlers.onSecMeetsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sec_meet_sync_dispo" }, () => {
      handlers.onSecMeetsChange?.();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "sec_meet_f2f_templates" }, () => {
      handlers.onSecMeetsChange?.();
    });

  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") {
      // Connected to Realtime
    }
  });

  return () => {
    supabase.removeChannel(channel);
  };
}

/* ------------------- Probi Tracker state (app_state row) ------------------- */
export async function fetchTetrisHighScores(): Promise<TetrisHighScore[]> {
  if (!supabase) throw new Error("Tetris leaderboard is unavailable without a Supabase connection.");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    console.error("Error reading the Tetris leaderboard session:", sessionError.message);
    throw new Error(sessionError.message);
  }

  const { data, error } = await supabase
    .from("tetris_high_scores")
    .select("user_id, member_name, score, level, updated_at")
    .order("score", { ascending: false })
    .order("level", { ascending: false })
    .order("updated_at", { ascending: true })
    .limit(10);
  if (error) {
    console.error("Error loading Tetris high scores:", error.message);
    throw new Error(error.message);
  }

  const currentUserId = sessionData.session?.user.id;
  return (data || []).map((row: any) => ({
    memberName: String(row.member_name ?? "Layout member"),
    score: Number(row.score) || 0,
    level: Number(row.level) || 1,
    updatedAt: String(row.updated_at ?? ""),
    isCurrentUser: String(row.user_id) === currentUserId
  }));
}

export async function submitTetrisHighScore(memberName: string, score: number, level: number): Promise<void> {
  if (!supabase) throw new Error("Tetris score could not be saved without a Supabase connection.");
  const { error } = await supabase.rpc("submit_tetris_high_score", {
    p_member_name: memberName.trim(),
    p_score: score,
    p_level: level
  });
  if (error) {
    console.error("Error saving Tetris high score:", error.message);
    throw new Error(error.message);
  }
}

export async function fetchProbiTrackerState(): Promise<ProbiTrackerState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("app_state").select("data").eq("id", "probi_tracker").maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.warn("Probi tracker fetch failed:", error.message);
    return null;
  }
  if (!data?.data || typeof data.data !== "object") return null;
  const d = data.data as any;
  return {
    congratsMessage:
      typeof d.congratsMessage === "string" && d.congratsMessage.trim()
        ? d.congratsMessage
        : DEFAULT_PROBI_CONGRATS_MESSAGE,
    articles: Array.isArray(d.articles) ? (d.articles as OpinionArticle[]) : []
  };
}

export async function saveProbiTrackerState(state: ProbiTrackerState): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("app_state").upsert({
    id: "probi_tracker",
    data: state,
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error saving probi tracker to app_state:", error.message);
    return false;
  }
  return true;
}

/* ------------------- Issue Assessment desk (app_state row) ------------------- */

const clampStars = (value: unknown): number => {
  const stars = Number(value);
  if (!Number.isFinite(stars) || stars < 1) return 0;
  return Math.min(5, Math.round(stars));
};

function issueAssessmentsFromDb(raw: unknown): IssueAssessments {
  if (!raw || typeof raw !== "object") return {};
  const next: IssueAssessments = {};
  Object.entries(raw as Record<string, any>).forEach(([issueKey, byMember]) => {
    if (!byMember || typeof byMember !== "object") return;
    next[issueKey] = {};
    Object.entries(byMember as Record<string, any>).forEach(([email, byPage]) => {
      if (!byPage || typeof byPage !== "object") return;
      next[issueKey][normalizeEmail(email)] = {};
      Object.entries(byPage as Record<string, any>).forEach(([page, entry]) => {
        if (!entry || typeof entry !== "object") return;
        // A single free-text comment was the first shape of this field; keep
        // anything already written readable by folding it into the bullet list.
        const bullets = Array.isArray(entry.bullets)
          ? entry.bullets.map((line: unknown) => String(line ?? "")).map((line: string) => line.trim()).filter(Boolean)
          : typeof entry.comment === "string" && entry.comment.trim() ? [entry.comment.trim()] : [];
        const reply = entry.reply && typeof entry.reply === "object" && typeof entry.reply.text === "string" && entry.reply.text.trim()
          ? { text: entry.reply.text.trim(), by: String(entry.reply.by ?? ""), at: String(entry.reply.at ?? "") }
          : null;
        next[issueKey][normalizeEmail(email)][page] = {
          layout: clampStars(entry.layout),
          typography: clampStars(entry.typography),
          images: clampStars(entry.images),
          bullets,
          reply,
          updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date().toISOString()
        };
      });
    });
  });
  return next;
}

export async function fetchIssueAssessments(): Promise<IssueAssessments> {
  if (!supabase) return {};
  const { data, error } = await supabase.from("app_state").select("data").eq("id", "issue_assessments").maybeSingle();
  if (error && error.code !== "PGRST116") {
    console.warn("Issue assessments fetch failed:", error.message);
    return {};
  }
  return issueAssessmentsFromDb(data?.data);
}

/**
 * Writes one member's rating for one page. app_state keeps the whole board in a
 * single row, so the stored blob is re-read and merged first: without that, two
 * members submitting at the same time would each overwrite the other's rows.
 */
export async function submitIssueAssessment(input: {
  issueKey: string;
  memberEmail: string;
  page: number;
  entry: IssueAssessmentEntry;
}): Promise<IssueAssessments | null> {
  if (!supabase) return null;
  const email = normalizeEmail(input.memberEmail);
  const { error: readError, data: current } = await supabase
    .from("app_state").select("data").eq("id", "issue_assessments").maybeSingle();
  if (readError && readError.code !== "PGRST116") {
    console.error("Error reading issue assessments:", readError.message);
    return null;
  }

  const merged = issueAssessmentsFromDb(current?.data);
  merged[input.issueKey] = {
    ...(merged[input.issueKey] || {}),
    [email]: {
      ...((merged[input.issueKey] || {})[email] || {}),
      [String(input.page)]: input.entry
    }
  };

  const { error } = await supabase.from("app_state").upsert({
    id: "issue_assessments",
    data: merged,
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error saving issue assessment:", error.message);
    return null;
  }
  return merged;
}

/**
 * A lead's answer to one member's notes on one page. The reply is stored inside
 * that member's own entry so it reads as a thread, which means this write reaches
 * into someone else's slot — only the reply field is replaced, so their ratings
 * and bullets survive.
 */
export async function saveIssueAssessmentReply(input: {
  issueKey: string;
  memberEmail: string;
  page: number;
  reply: AssessmentReply | null;
}): Promise<IssueAssessments | null> {
  if (!supabase) return null;
  const email = normalizeEmail(input.memberEmail);
  const { error: readError, data: current } = await supabase
    .from("app_state").select("data").eq("id", "issue_assessments").maybeSingle();
  if (readError && readError.code !== "PGRST116") {
    console.error("Error reading issue assessments:", readError.message);
    return null;
  }

  const merged = issueAssessmentsFromDb(current?.data);
  const pageKey = String(input.page);
  const existing = merged[input.issueKey]?.[email]?.[pageKey] || {
    layout: 0, typography: 0, images: 0, bullets: [], updatedAt: new Date().toISOString()
  };
  merged[input.issueKey] = {
    ...(merged[input.issueKey] || {}),
    [email]: {
      ...(merged[input.issueKey]?.[email] || {}),
      [pageKey]: { ...existing, reply: input.reply, updatedAt: new Date().toISOString() }
    }
  };

  const { error } = await supabase.from("app_state").upsert({
    id: "issue_assessments",
    data: merged,
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error saving assessment reply:", error.message);
    return null;
  }
  return merged;
}

// ============================================================================
// SECMEETS (SECTION MEETINGS)
//
// These are real tables, not an app_state blob, because async progress has to
// be private per member: row level security can only restrict what a session
// reads if each member's answers sit in their own row. The policies in
// supabase/migrations/20261117000000_sec_meets.sql are what actually enforce
// the permission matrix, so every helper here writes only what the caller is
// allowed to write and treats a refused write as a refusal.
// ============================================================================

function secMeetItemFromDb(row: any): SecMeetItem & { meetingId: string } {
  return {
    id: String(row.id),
    meetingId: String(row.meeting_id),
    kind: row.kind === "task" ? "task" : "agenda",
    itemKind: row.item_kind === "dispo" ? "dispo" : "checklist",
    position: Number(row.position) || 0,
    title: String(row.title ?? "")
  };
}

function dispoFromDb(raw: unknown): DispoResponses | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const next = emptyDispo();
  let filled = false;
  DISPO_CATEGORIES.forEach(({ key }) => {
    const value = typeof source[key] === "string" ? (source[key] as string) : "";
    next[key] = value;
    if (value.trim()) filled = true;
  });
  return filled ? next : null;
}

function secMeetStatusFromDb(raw: unknown): SecMeetStatus {
  return raw === "Completed" || raw === "In Progress" ? raw : "Not Started";
}

function secMeetKindFromDb(raw: unknown): SecMeetKind {
  return raw === "asynchronous" || raw === "hybrid" || raw === "online" ? raw : "f2f";
}

/**
 * Every meeting with its agenda, tasks, attendance and minutes in one pass.
 * Progress is fetched separately because a member only ever receives their own
 * rows there, and the caller needs to know whose rows it is holding.
 */
export async function fetchSecMeets(): Promise<SecMeet[]> {
  if (!supabase) return [];
  const [meetsRes, itemsRes, attendanceRes, minutesRes, syncDispoRes, f2fTemplatesRes] = await Promise.all([
    supabase.from("sec_meets").select("*").order("seq", { ascending: true }),
    supabase.from("sec_meet_items").select("*"),
    supabase.from("sec_meet_attendance").select("*"),
    supabase.from("sec_meet_minutes").select("*"),
    supabase.from("sec_meet_sync_dispo").select("*"),
    supabase.from("sec_meet_f2f_templates").select("*")
  ]);

  if (meetsRes.error) {
    console.warn("SecMeets fetch failed:", meetsRes.error.message);
    return [];
  }
  if (syncDispoRes.error) {
    console.warn("Meeting Dispo Check fetch failed:", syncDispoRes.error.message);
  }
  if (f2fTemplatesRes.error) {
    console.warn("F2F template links fetch failed:", f2fTemplatesRes.error.message);
  }

  const items = (itemsRes.data || []).map(secMeetItemFromDb);
  const minutesById = new Map(
    (minutesRes.data || []).map((row: any) => [String(row.meeting_id), row])
  );
  const attendanceByMeeting = new Map<string, Record<string, AttendanceStatus>>();
  (attendanceRes.data || []).forEach((row: any) => {
    const meetingId = String(row.meeting_id);
    const current = attendanceByMeeting.get(meetingId) || {};
    current[normalizeEmail(row.member_email).toLowerCase()] = row.status as AttendanceStatus;
    attendanceByMeeting.set(meetingId, current);
  });
  const dispoByMeeting = new Map<string, Record<string, DispoResponses>>();
  (syncDispoRes.data || []).forEach((row: any) => {
    const meetingId = String(row.meeting_id);
    const current = dispoByMeeting.get(meetingId) || {};
    current[normalizeEmail(row.member_email).toLowerCase()] = dispoFromDb(row.dispo) || emptyDispo();
    dispoByMeeting.set(meetingId, current);
  });
  const f2fTemplateByMeeting = new Map<string, { url: string; buttonLabel: string }>();
  (f2fTemplatesRes.data || []).forEach((row: any) => {
    f2fTemplateByMeeting.set(String(row.meeting_id), {
      url: String(row.template_url ?? ""),
      buttonLabel: String(row.button_label ?? DEFAULT_F2F_BUTTON_LABEL)
    });
  });

  return (meetsRes.data || []).map((row: any) => {
    const meetingId = String(row.id);
    const mine = items.filter((item) => item.meetingId === meetingId);
    const minutesRow = minutesById.get(meetingId);
    return {
      id: meetingId,
      seq: Number(row.seq) || 0,
      title: String(row.title ?? ""),
      kind: secMeetKindFromDb(row.kind),
      f2fTemplateUrl: f2fTemplateByMeeting.get(meetingId)?.url || "",
      f2fButtonLabel: f2fTemplateByMeeting.get(meetingId)?.buttonLabel || DEFAULT_F2F_BUTTON_LABEL,
      status: secMeetStatusFromDb(row.status),
      meetingDate: String(row.meeting_date ?? ""),
      details: String(row.details ?? ""),
      agenda: mine.filter((item) => item.kind === "agenda").sort((a, b) => a.position - b.position),
      tasks: mine.filter((item) => item.kind === "task").sort((a, b) => a.position - b.position),
      minutes: String(minutesRow?.minutes ?? ""),
      agendaMinutes: minutesRow?.agenda_sections && typeof minutesRow.agenda_sections === "object"
        ? Object.fromEntries(Object.entries(minutesRow.agenda_sections).map(([id, value]) => [id, String(value ?? "")]))
        : {},
      minutesUpdatedBy: String(minutesRow?.updated_by ?? ""),
      dispoCheck: dispoByMeeting.get(meetingId) || {},
      attendance: attendanceByMeeting.get(meetingId) || {}
    } as SecMeet;
  });
}

/**
 * Whatever progress the session is allowed to see: a member gets their own
 * rows, the Editor and Deputy get everybody's. The filter is the database's,
 * not this function's.
 */
export async function fetchSecMeetProgress(meetingIds: string[]): Promise<SecMeetProgress[]> {
  if (!supabase || meetingIds.length === 0) return [];
  const { data, error } = await supabase
    .from("sec_meet_progress")
    .select("item_id, meeting_id, member_email, done, dispo, updated_at")
    .in("meeting_id", meetingIds);
  if (error) {
    console.warn("SecMeets progress fetch failed:", error.message);
    return [];
  }
  return (data || []).map((row: any) => ({
    itemId: String(row.item_id),
    memberEmail: normalizeEmail(row.member_email).toLowerCase(),
    done: Boolean(row.done),
    dispo: dispoFromDb(row.dispo),
    updatedAt: String(row.updated_at ?? new Date().toISOString())
  }));
}

export async function createSecMeet(input: {
  title: string;
  kind: SecMeetKind;
  meetingDate?: string;
  details?: string;
  status?: SecMeetStatus;
  createdBy?: string;
}): Promise<SecMeet | null> {
  if (!supabase) return null;
  // seq is the "Xth Layout SecMeet" number in the exported minutes, so it is
  // simply one past the last meeting the Editor already made.
  const { data: existing } = await supabase
    .from("sec_meets").select("seq").order("seq", { ascending: false }).limit(1);
  const nextSeq = (existing && existing.length > 0 ? Number(existing[0].seq) : 0) + 1;

  const { data, error } = await supabase.from("sec_meets").insert({
    seq: nextSeq,
    title: input.title.trim(),
    kind: input.kind,
    status: input.status || "Not Started",
    meeting_date: input.meetingDate || null,
    details: input.details || null,
    // created_by points at profiles, so an id that is not a real uuid is left
    // null rather than invented — ensureUuid would generate one and break the FK.
    created_by: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.createdBy || "")
      ? input.createdBy
      : null,
    updated_at: new Date().toISOString()
  }).select().single();

  if (error) {
    console.error("Error creating section meeting:", error.message);
    return null;
  }
  if (input.kind !== "asynchronous") {
    const { error: linkError } = await supabase.from("sec_meet_f2f_templates").insert({
      meeting_id: data.id,
      template_url: DEFAULT_F2F_TEMPLATE_URL,
      button_label: DEFAULT_F2F_BUTTON_LABEL
    });
    if (linkError) {
      console.error("Error creating F2F template link:", linkError.message);
      const { error: cleanupError } = await supabase.from("sec_meets").delete().eq("id", data.id);
      if (cleanupError) {
        console.error("Error removing section meeting after template link failure:", cleanupError.message);
      }
      return null;
    }
  }
  const meets = await fetchSecMeets();
  return meets.find((meet) => meet.id === String(data.id)) || null;
}

export async function updateSecMeet(
  meetingId: string,
  patch: Partial<Pick<SecMeet, "title" | "status" | "meetingDate" | "details" | "kind">>
): Promise<boolean> {
  if (!supabase) return false;
  if (patch.kind && patch.kind !== "asynchronous") {
    const { error } = await supabase.from("sec_meet_f2f_templates").upsert({
      meeting_id: meetingId,
      template_url: DEFAULT_F2F_TEMPLATE_URL,
      button_label: DEFAULT_F2F_BUTTON_LABEL
    }, { onConflict: "meeting_id", ignoreDuplicates: true });
    if (error) {
      console.error("Error preparing template link for section meeting:", error.message);
      return false;
    }
  }
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.meetingDate !== undefined) row.meeting_date = patch.meetingDate || null;
  if (patch.details !== undefined) row.details = patch.details || null;
  if (patch.kind !== undefined) row.kind = patch.kind;

  const { error } = await supabase.from("sec_meets").update(row).eq("id", meetingId);
  if (error) {
    console.error("Error updating section meeting:", error.message);
    return false;
  }
  return true;
}

/** Saves the template and optionally completes the link-based meeting. */
export async function saveSecMeetF2FTemplate(
  meetingId: string,
  templateUrl: string,
  buttonLabel: string,
  completeMeeting = true
): Promise<boolean> {
  if (!supabase || !templateUrl.trim() || !buttonLabel.trim()) return false;
  const { error } = await supabase.from("sec_meet_f2f_templates").upsert({
    meeting_id: meetingId,
    template_url: templateUrl.trim(),
    button_label: buttonLabel.trim(),
    updated_at: new Date().toISOString()
  }, { onConflict: "meeting_id" });
  if (error) {
    console.error("Error saving F2F template link:", error.message);
    return false;
  }
  return completeMeeting ? updateSecMeet(meetingId, { status: "Completed" }) : true;
}

export async function deleteSecMeet(meetingId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("sec_meets").delete().eq("id", meetingId);
  if (error) {
    console.error("Error deleting section meeting:", error.message);
    return false;
  }
  return true;
}

export async function addSecMeetItem(input: {
  meetingId: string;
  kind: "agenda" | "task";
  title: string;
  itemKind?: "checklist" | "dispo";
}): Promise<boolean> {
  if (!supabase || !input.title.trim()) return false;
  const { data: siblings } = await supabase
    .from("sec_meet_items").select("position")
    .eq("meeting_id", input.meetingId).eq("kind", input.kind)
    .order("position", { ascending: false }).limit(1);
  const nextPosition = (siblings && siblings.length > 0 ? Number(siblings[0].position) : 0) + 1;

  const { error } = await supabase.from("sec_meet_items").insert({
    meeting_id: input.meetingId,
    kind: input.kind,
    item_kind: input.itemKind || "checklist",
    position: nextPosition,
    title: input.title.trim(),
    updated_at: new Date().toISOString()
  });
  if (error) {
    console.error("Error adding meeting item:", error.message);
    return false;
  }
  return true;
}

export async function updateSecMeetItem(itemId: string, title: string): Promise<boolean> {
  if (!supabase || !title.trim()) return false;
  const { error } = await supabase.from("sec_meet_items")
    .update({ title: title.trim(), updated_at: new Date().toISOString() })
    .eq("id", itemId);
  if (error) {
    console.error("Error renaming meeting item:", error.message);
    return false;
  }
  return true;
}

/**
 * Deleting a task also drops every member's progress row on it, which the
 * cascade in the schema does; the caller still has to re-read afterwards so no
 * stale row survives in state.
 */
export async function deleteSecMeetItem(itemId: string): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("sec_meet_items").delete().eq("id", itemId);
  if (error) {
    console.error("Error deleting meeting item:", error.message);
    return false;
  }
  return true;
}

/** Rearranges one meeting's agenda or task list into the order given. */
export async function reorderSecMeetItems(orderedIds: string[]): Promise<boolean> {
  if (!supabase || orderedIds.length === 0) return false;
  const rows = orderedIds.map((id, index) => ({
    id,
    position: index + 1,
    updated_at: new Date().toISOString()
  }));
  const { error } = await supabase.from("sec_meet_items").upsert(rows, { onConflict: "id" });
  if (error) {
    console.error("Error reordering meeting items:", error.message);
    return false;
  }
  return true;
}

/** Passing null clears the mark again, which deletes the row. */
export async function setSecMeetAttendance(
  meetingId: string,
  memberEmail: string,
  status: AttendanceStatus | null
): Promise<boolean> {
  if (!supabase) return false;
  const email = normalizeEmail(memberEmail).toLowerCase();
  const { error } = status
    ? await supabase.from("sec_meet_attendance").upsert({
        meeting_id: meetingId,
        member_email: email,
        status,
        updated_at: new Date().toISOString()
      }, { onConflict: "meeting_id,member_email" })
    : await supabase.from("sec_meet_attendance").delete()
        .eq("meeting_id", meetingId).eq("member_email", email);
  if (error) {
    console.error("Error saving attendance:", error.message);
    return false;
  }
  return true;
}

export async function saveSecMeetMinutes(
  meetingId: string,
  minutes: string,
  updatedBy: string,
  agendaSections: Record<string, string>
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("sec_meet_minutes").upsert({
    meeting_id: meetingId,
    minutes,
    agenda_sections: agendaSections,
    updated_by: updatedBy,
    updated_at: new Date().toISOString()
  }, { onConflict: "meeting_id" });
  if (error) {
    console.error("Error saving minutes:", error.message);
    return false;
  }
  return true;
}

/** Saves the lead-entered Dispo Check row for one member. */
export async function saveSecMeetDispo(
  meetingId: string,
  memberEmail: string,
  responses: DispoResponses
): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("sec_meet_sync_dispo").upsert({
    meeting_id: meetingId,
    member_email: normalizeEmail(memberEmail).toLowerCase(),
    dispo: responses,
    updated_at: new Date().toISOString()
  }, { onConflict: "meeting_id,member_email" });
  if (error) {
    console.error("Error saving Dispo Check:", error.message);
    return false;
  }
  return true;
}

/**
 * Writes the caller's own progress row on one async task. The insert and update
 * policies both require member_email to match the signed-in address, so this
 * cannot be pointed at somebody else even if the caller tries.
 */
export async function saveSecMeetProgress(input: {
  itemId: string;
  meetingId: string;
  memberEmail: string;
  done: boolean;
  dispo?: DispoResponses | null;
}): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("sec_meet_progress").upsert({
    item_id: input.itemId,
    meeting_id: input.meetingId,
    member_email: normalizeEmail(input.memberEmail).toLowerCase(),
    done: input.done,
    dispo: input.dispo ?? null,
    updated_at: new Date().toISOString()
  }, { onConflict: "item_id,member_email" });
  if (error) {
    console.error("Error saving task progress:", error.message);
    return false;
  }
  return true;
}
