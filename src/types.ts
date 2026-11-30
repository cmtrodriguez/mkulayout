export type UserRole = 
  | 'Layout Editor' 
  | 'Layout Deputy' 
  | 'Layout Staffer' 
  | 'Layout Probi'
  // Backwards compatibility aliases
  | 'Online Layout Head' 
  | 'Layout Staff Member' 
  | 'Publication Editor-in-Chief';

export function normalizeEmail(email?: string | null): string {
  if (!email) return "";
  const trimmed = email.trim();
  if (/rxtiannn@gmail|mkulayout\.upm@gmail\.com/i.test(trimmed)) {
    return "ctrodriguez2@up.edu.ph";
  }
  return trimmed;
}

export interface ScheduleEntry {
  day: "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
  timeSlot: string; // e.g. "7am", "8am", "9am", ... "8pm"
  subject: string;
}

export interface MemberSchedule {
  summary?: string;
  unavailableDays?: string[]; // whole-day unavailable highlighted columns
  entries?: ScheduleEntry[];
  monday?: string;
  tuesday?: string;
  wednesday?: string;
  thursday?: string;
  friday?: string;
  saturday?: string;
  sunday?: string;
  lastUpdated?: string;
}

export interface PersonalCalendarEvent {
  id: string;
  userEmail: string;
  title: string;
  date: string; // YYYY-MM-DD
  time?: string;
  notes?: string;
  category?: "Reminder" | "Task Target" | "Meeting" | "Personal";
  completed?: boolean;
  createdAt?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  displayName?: string;
  role: UserRole;
  college: string;
  email: string;
  contact: string;
  statusSem1: 'Active' | 'LOA' | 'Inactive';
  statusSem2: 'Active' | 'LOA' | 'Inactive';
  type: 'layout' | 'illustrator' | 'editor';
  xp: number;
  level: number;
  completedTasks: number;
  currentSemPubs?: number;
  schedule?: MemberSchedule | string;
  avatarUrl?: string;
  pin?: string;
}

export type TaskStatus = 
  | 'Not Started' 
  | 'Assigned' 
  | 'In Progress' 
  | 'For Review' 
  | 'Revision Needed' 
  | 'Approved' 
  | 'Completed' 
  | 'Archived' 
  | 'Shelved' 
  | 'drafting' 
  | 'for posting';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface Task {
  id: string;
  title: string;
  typeOfRelease: string; // member-facing format label: "Online Article", "Issue Article", "Multimedia", ...
  taskKind?: string; // hidden pipeline marker: "Issue Task" | "Online Task"
  typeOfContent: string; // e.g. "feats artx", "op artx", "cult artx", "editorial", "illustration", "photo essay"
  writer: string;
  illusLayout: string; // E.g., "Christian", "Leyan"
  assigneeEmail?: string; // canonical member email used for cross-device matching
  assigneeName?: string; // canonical assigned name label
  graphics?: string; // E.g., "Carl", "Zam"
  progress: TaskStatus;
  writeup: string;
  priority: TaskPriority;
  releaseDate: string; // e.g. "AUGUST 28", "SEPTEMBER 3"
  time?: string;
  estimatedHours?: number;
  actualHours?: number;
  notes?: string;
  reviewers?: string[]; // list of reviewer names
  files: string[]; // Mock file paths/names
  commentsCount: number;
  revisionCount: number;
  lastUpdated: string;
  canvaLink?: string; // e.g. Canva design link for staff
  mediumCanvaLink?: string;
  pubmatLink?: string; // Google Drive or Illustration link for pubmat
  isPendingConfirmation?: boolean;
  draftLink?: string;
  addedToLayout?: string;
  graphicsIllus?: string;
  onlineHandler?: string;
  sourceIssueRowId?: string;
  sourceSheetTitle?: string; // name of the issue sheet the task came from (e.g. "1K1-2")
}

export interface CalendarEvent {
  id: string;
  title: string;
  start: string; // ISO date format "YYYY-MM-DD"
  end?: string;
  type: 'deadline' | 'meeting' | 'workshop' | 'release';
  description?: string;
}

export interface PollOption {
  id: string;
  text: string;
  votes: string[]; // array of emails
}

export interface Poll {
  id: string;
  question: string;
  options: PollOption[];
  category: 'design' | 'meeting' | 'editorial' | 'theme' | 'other';
  anonymous: boolean;
  active: boolean;
  endsAt: string; // ISO timestamp
  creator: string;
  allowMemberOptions?: boolean; // set by the editor/deputy: layout members may add their own option
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'assignment' | 'deadline' | 'revision' | 'poll' | 'birthday';
  timestamp: string;
  readBy: string[]; // array of emails
  targetEmails?: string[]; // accounts this alert is addressed to; persisted in read_by
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorName: string;
  authorEmail: string;
  text: string;
  timestamp: string;
  images?: string[];
  editedAt?: string;
  removedAt?: string;
  // System indicators are posted by the app itself (e.g. approval status) and
  // are never attributed to — or editable by — any member.
  isSystem?: boolean;
}

export interface LayoutCritiqueResponse {
  score: number; // overall score out of 100
  critique: string; // Markdown formatted AI feedback
  accessibilityCheck: {
    passed: boolean;
    issues: string[];
    contrastRatio?: string;
  };
  recommendations: string[]; // key improvements
}


/* Probi graduation tracking */
export interface OpinionArticle {
  id: string;
  memberEmail: string;
  memberName: string;
  docLink: string;
  submittedAt: string;
  status: "Submitted" | "Done";
  doneBy?: string;
  doneAt?: string;
}

export interface ProbiTrackerState {
  congratsMessage: string;
  articles: OpinionArticle[];
}

export const DEFAULT_PROBI_CONGRATS_MESSAGE =
  "Congratulations! You have graduated as a layout probi; may you carry the same determination as you continue your journey as a layout staffer.";

/* Issue Assessment desk — one rating set per page, per member, per issue */
export interface AssessmentReply {
  text: string;
  by: string;   // the editor or deputy who answered
  at: string;
}

export interface IssueAssessmentEntry {
  layout: number;      // Layout & Balance, 1-5 (5 highest), 0 = not rated
  typography: number;  // Typography & Readability
  images: number;      // Images & Graphics
  bullets: string[];   // the member's own notes for that page
  reply?: AssessmentReply | null; // a lead's answer to those notes
  updatedAt: string;
}

/** issueKey -> member email -> page number -> that member's assessment */
export type IssueAssessments = Record<string, Record<string, Record<string, IssueAssessmentEntry>>>;

// Each column asks one thing a layout member can actually answer while looking
// at the page, so a 4 and a 5 mean the same thing to everyone.
export const ASSESSMENT_QUESTIONS = [
  {
    key: "layout",
    label: "Layout & Balance",
    question: "Are the columns, margins and gutters on the grid, with nothing crowded, orphaned or drifting off the page?",
  },
  {
    key: "typography",
    label: "Typography & Readability",
    question: "Is every text block readable at print size, with the correct family, size, leading and no broken or mismatched styles?",
  },
  {
    key: "images",
    label: "Images & Graphics",
    question: "Is every photo or graphic sharp and correctly cropped, with a caption and credit that match what it shows?",
  },
] as const;

export type AssessmentQuestionKey = (typeof ASSESSMENT_QUESTIONS)[number]["key"];

/* ------------------------------------------------------------------------ */
/* SecMeets — Section Meetings                                               */
/* ------------------------------------------------------------------------ */

export type SecMeetKind = "f2f" | "asynchronous" | "hybrid" | "online";
export type SecMeetStatus = "Not Started" | "In Progress" | "Completed";
export const DEFAULT_F2F_TEMPLATE_URL =
  "https://docs.google.com/document/d/1jIxbYSnxb_SHBpAf6zxohQIiklMaHESkhSttNMzlJgQ/edit?usp=sharing";
export const DEFAULT_F2F_BUTTON_LABEL = "Open F2F minutes template";

/** The four states the official minutes template records. A checkbox cannot
    produce "late" or "excused", so attendance is this set plus "unmarked". */
export type AttendanceStatus = "P" | "L" | "E" | "A";

export const ATTENDANCE_STATES: { value: AttendanceStatus; meaning: string }[] = [
  { value: "P", meaning: "Present" },
  { value: "L", meaning: "Late" },
  { value: "E", meaning: "Excused" },
  { value: "A", meaning: "Absent" },
];

export interface SecMeetItem {
  id: string;
  kind: "agenda" | "task";
  /** "dispo" renders the four-category Dispo Check instead of a plain tick. */
  itemKind: "checklist" | "dispo";
  position: number;
  title: string;
}

export interface SecMeet {
  id: string;
  seq: number;
  title: string;
  kind: SecMeetKind;
  f2fTemplateUrl: string;
  f2fButtonLabel: string;
  status: SecMeetStatus;
  /** YYYY-MM-DD, empty until the Editor sets it. */
  meetingDate: string;
  details: string;
  agenda: SecMeetItem[];
  tasks: SecMeetItem[];
  minutes: string;
  /** Minutes keyed by agenda-item ID, so editing agenda order never detaches notes. */
  agendaMinutes: Record<string, string>;
  minutesUpdatedBy: string;
  /** Lead-entered Dispo Check keyed by normalized member email. */
  dispoCheck: Record<string, DispoResponses>;
  /** member email -> attendance state; absent means unmarked. */
  attendance: Record<string, AttendanceStatus>;
}

/** The Dispo Check's four categories. `label` is what the desk shows, `column`
    is the exact header the minutes template prints. */
export type DispoCategory = "personal" | "pagAaral" | "pagIbig" | "pinansyal";

export const DISPO_CATEGORIES: { key: DispoCategory; label: string; column: string }[] = [
  { key: "personal", label: "Personal", column: "PERSONAL" },
  { key: "pagAaral", label: "Pag-aaral", column: "PAG-AARAL" },
  { key: "pagIbig", label: "Pag-ibig/Pamilya", column: "PAG-IBIG/PAMILYA" },
  { key: "pinansyal", label: "Pinansyal", column: "PINANSYA" },
];

export type DispoResponses = Record<DispoCategory, string>;

export function emptyDispo(): DispoResponses {
  return { personal: "", pagAaral: "", pagIbig: "", pinansyal: "" };
}

/** A member's row on one async task. Members only ever hold their own. */
export interface SecMeetProgress {
  itemId: string;
  memberEmail: string;
  done: boolean;
  dispo: DispoResponses | null;
  updatedAt: string;
}
