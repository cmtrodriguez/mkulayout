import React, { useState, useEffect, useRef, useCallback } from "react";
import { AnimatePresence, motion } from "motion/react";
import { 
  LayoutGrid, FileSpreadsheet, Kanban, GraduationCap, Calendar, 
  HelpCircle, Bot, Users, Bell, AlertOctagon, Plus, X, Shield, Ban, Trash2,
  Sparkles, ShieldCheck, HeartPulse, CheckSquare, RefreshCw, BookOpen,
  Menu, LogOut, Link2, Sun, Moon, FileText, CheckCircle2, ExternalLink, Loader2, User, ArrowRight, BarChart3, Monitor, Globe, CalendarCheck
} from "lucide-react";

// Sub Components
import DashboardOverview from "./components/DashboardOverview";
import AssignmentsList from "./components/AssignmentsList";
import MeetingPolls from "./components/MeetingPolls";
import TeamDirectory from "./components/TeamDirectory";
import CalendarView from "./components/CalendarView";
import TaskDetailsModal from "./components/TaskDetailsModal";
import LoginPage from "./components/LoginPage";
import QuickAccessHub from "./components/QuickAccessHub";
import ProfileSettings from "./components/ProfileSettings";
import { LayoutStaffDashboard, EicDashboard } from "./components/RoleDashboards";
import { CanvaDirectory } from "./components/CanvaDirectory";
import IssueAssessment from "./components/IssueAssessment";
import GuidelinesDesk from "./components/GuidelinesDesk";
import SecMeets from "./components/SecMeets";
import SecMeetMinutesModal from "./components/SecMeetMinutesModal";
import { OFFICIAL_MEMBERS_MAP, getPreferredFirstName, resolveLayoutAssignee, resolveMemberEmail, getEditorDeputyEmails } from "./lib/memberUtils";
import { AccentTheme, applyAccentCssVars } from "./lib/accentTheme";
import { seededUuid } from "./lib/seededUuid";
import { applyTaskEditToPair } from "./lib/taskPairSync";
import { effectiveTaskPriority, toISOFormatDate } from "./lib/taskDate";
import { getCanvaLinkForContent, getPubmatCanvaTemplates, ISSUE_TEMPLATE_LINK, MEDIUM_CANVA_LINK, normalizeContentCategory } from "./lib/canvaTemplates";
import { GUIDELINE_SECTIONS } from "./lib/indesignGuidelines";
import { ONLINE_LAYOUT_SECTIONS } from "./lib/onlineLayoutGuidelines";
import { ISSUE_TASK, ONLINE_TASK, isPrintTask, isOnlineTask, releaseFormatLabel, stripPubmatSuffix, taskKindOf, withPubmatSuffix } from "./lib/taskRelease";
import { supabase, fetchUserProfileByEmail, fetchTasks, fetchMembers, fetchComments, fetchCalendarEvents, fetchPolls, fetchAnnouncements, fetchNotifications, fetchIssueSheets, upsertTask, deleteTask, upsertMember, createComment, updateComment, retargetComments, upsertCalendarEvent, deleteCalendarEvent, createPoll, createPollOption, updatePollMemberOptions, updatePollOptionVotes, deletePoll, createNotification, markNotificationRead, createAnnouncement, saveIssueSheets, fetchMemberLogins, recordMemberLogin, subscribeToLayoutRealtime, fetchProbiTrackerState, saveProbiTrackerState, fetchIssueAssessments, submitIssueAssessment, saveIssueAssessmentReply, fetchSecMeets, fetchSecMeetProgress, type MemberLoginMap } from "./lib/supabase";
import mkuleImg from "./mkule.png";

// Domain Models
import { Task, TeamMember, CalendarEvent, Poll, Notification, TaskComment, UserRole, normalizeEmail, OpinionArticle, ProbiTrackerState, DEFAULT_PROBI_CONGRATS_MESSAGE, IssueAssessmentEntry, IssueAssessments, AssessmentReply, SecMeet, SecMeetProgress } from "./types";

// Short two-tone ping played when a new notification lands in the bell feed.
function playNotificationPing() {
  try {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    const playTone = (freq: number, start: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + 0.3);
    };
    playTone(880, 0);
    playTone(1174.66, 0.12);
    setTimeout(() => { ctx.close().catch(() => {}); }, 800);
  } catch {
    // Autoplay policy or unsupported browser — stay silent.
  }
}

type DeskTab = { id: string; label: string; icon: React.ComponentType<{ className?: string }> };

// The sidebar and the mobile sheet are the same list in two skins.
function DeskTabButton({
  tab, isActive, variant, onSelect
}: { tab: DeskTab; isActive: boolean; variant: "desktop" | "mobile"; onSelect: () => void }) {
  const Icon = tab.icon;
  if (variant === "mobile") {
    return (
      <button
        onClick={onSelect}
        className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold tracking-wide flex items-center gap-3 transition-all text-left cursor-pointer ${
          isActive
            ? "bg-gradient-to-r from-brand-maroon to-brand-maroon-dark text-white shadow-sm"
            : "text-neutral-300 hover:text-white hover:bg-neutral-900"
        }`}
      >
        <Icon className="w-4 h-4 shrink-0 text-red-500" />
        <span>{tab.label}</span>
      </button>
    );
  }
  return (
    <button
      onClick={onSelect}
      className={`w-full px-4 py-3 rounded-2xl text-xs font-bold tracking-wide flex items-center gap-3 transition-all cursor-pointer text-left ${
        isActive
          ? "bg-gradient-to-r from-brand-maroon to-brand-maroon-dark text-white font-black shadow-lg shadow-red-950/40 border-l-4 border-white"
          : "text-neutral-400 hover:text-white hover:bg-neutral-900/80"
      }`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="truncate">{tab.label}</span>
    </button>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  
  // Data State
  const [tasks, setTasks] = useState<Task[]>([]);
  // Mirror of `tasks` kept in sync so commitTasks can compute the next list from the
  // latest value even when several mutations land in the same render batch.
  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [memberLogins, setMemberLogins] = useState<MemberLoginMap>({});
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [probiTracker, setProbiTracker] = useState<ProbiTrackerState>({ congratsMessage: DEFAULT_PROBI_CONGRATS_MESSAGE, articles: [] });
  const [issueAssessments, setIssueAssessments] = useState<IssueAssessments>({});
  const [secMeets, setSecMeets] = useState<SecMeet[]>([]);
  // Only the rows this session may see: a member's own, or every row for the
  // Editor and Deputy. Row level security decides which, not this component.
  const [secMeetProgress, setSecMeetProgress] = useState<SecMeetProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const bootTimeRef = useRef<number>(Date.now());

  // Live clock for the Desk Active Console header (ticks every second).
  const [currentDateTime, setCurrentDateTime] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentDateTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // User Authentication & Role States
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState<UserRole>("Layout Staff Member");
  const [userEmail, setUserEmail] = useState("");
  const [userName, setUserName] = useState("");

  const issueSheetTemplate = [
    { id: "issue-row-1", page: "1", section: "Front", title: "MM Front Cover", writer: "", graphics: "", layout: "Xtian", online: "", progress: "In Progress" },
    { id: "issue-row-2", page: "2", section: "Editorial", title: "", writer: "Con & Christian", graphics: "", layout: "Christian", online: "", progress: "" },
    { id: "issue-row-3", page: "3", section: "News", title: "Climate Disinformation in Agriculture", writer: "", graphics: "", layout: "Christian", online: "Issa", progress: "" },
    { id: "issue-row-4", page: "4-5", section: "Features", title: "Kababaihan sa LR", writer: "", graphics: "", layout: "Zoe", online: "Zoe", progress: "" },
    { id: "issue-row-5", page: "6", section: "Cult", title: "Porma ng Pagtatanim", writer: "", graphics: "", layout: "Iris", online: "Eve", progress: "" },
    { id: "issue-row-6", page: "", section: "Opinion", title: "Career Fatigue", writer: "Cath", graphics: "", layout: "Ronz", online: "", progress: "" },
    { id: "issue-row-7", page: "7", section: "Opinion", title: "", writer: "Nell", graphics: "", layout: "Xtian", online: "Eve", progress: "" },
    { id: "issue-row-8", page: "8", section: "Cult", title: "Farmer Tula about Kanin", writer: "Jhe", graphics: "", layout: "Jhe", online: "", progress: "" }
  ];

  const [issueSheets, setIssueSheets] = useState<Array<{ id: string; title: string; rows: Array<{ id: string; page: string; section: string; title: string; writer: string; graphics: string; layout: string; online: string; progress: string; draftLink?: string }> }>>(() => {
    // Issue sheets are shared team data, so the backend copy (loaded in the
    // fetch effect below) is authoritative. Local storage is only a seed cache
    // so the first paint is not empty before the network round-trip.
    try {
      const saved = localStorage.getItem("mkule_issue_publication_sheets");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore malformed local storage values
    }
    return [{ id: "issue-sheet-1", title: "Issue Pages Sheet", rows: issueSheetTemplate }];
  });
  const issueSheetsRef = useRef(issueSheets);
  issueSheetsRef.current = issueSheets;

  // Persist issue sheets to the shared backend so every account sees the same rows.
  const persistIssueSheets = (sheets: typeof issueSheets) => {
    setIssueSheets(sheets);
    issueSheetsRef.current = sheets;
    localStorage.setItem("mkule_issue_publication_sheets", JSON.stringify(sheets));
    saveIssueSheets(sheets).catch(() => {
      // Fallback: also try the legacy /api/state endpoint
      pushStateToBackend({ issueSheets: sheets });
    });
  };

  // Functional-updater form that always computes from the freshest ref and persists.
  const updateIssueSheets = (updater: (prev: typeof issueSheets) => typeof issueSheets) => {
    persistIssueSheets(updater(issueSheetsRef.current));
  };
  const [currentIssueSheetId, setCurrentIssueSheetId] = useState(() => {
    try {
      const saved = localStorage.getItem("mkule_issue_publication_current_sheet");
      if (saved) return saved;
    } catch {
      // ignore malformed local storage values
    }
    return "issue-sheet-1";
  });

  const currentIssueSheet = issueSheets.find((sheet) => sheet.id === currentIssueSheetId) ?? issueSheets[0];
  const issueRows = currentIssueSheet?.rows ?? [];
  const issueSheetTitle = currentIssueSheet?.title ?? "Issue Pages Sheet";

  // Issue tasks are scoped to the currently selected sheet: a task belongs to a
  // sheet only when it was dispatched from one of that sheet's rows. A freshly
  // added sheet has no rows yet, so its Issue Tasks section starts blank.
  const currentSheetRowIds = new Set(issueRows.map((row) => row.id));
  const isCompletedTask = (task: Task) =>
    task.progress === "Completed" || task.progress === "Approved" || task.progress === "Archived" || task.progress === "Shelved";
  const issueTaskCards = tasks
    .filter((task) => {
      if (!isPrintTask(task)) return false;
      const rowId = (task as any).sourceIssueRowId;
      return !!rowId && currentSheetRowIds.has(rowId);
    })
    // Assigned/pending tasks surface on top; completed ones stay listed but sink
    // to the bottom (they are greyed out in the card markup below).
    .sort((a, b) => Number(isCompletedTask(a)) - Number(isCompletedTask(b)));

  // Accessibility State (Passed to Panel)
  const [highContrast, setHighContrast] = useState(false);
  const [dyslexicFont, setDyslexicFont] = useState(false);
  const [fontSizeMultiplier, setFontSizeMultiplier] = useState(1);
  const [speechEnabled, setSpeechEnabled] = useState(false);

  // Theme & Appearance State (persisted per-account, defaults to light)
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(() => {
    return (localStorage.getItem("mkule_accent") as AccentTheme) || "maroon";
  });

  // Guards the persist effect so loading a saved theme (or switching accounts)
  // never writes the previous account's value onto the new account's key.
  const themeSkipPersist = useRef(false);
  const wasAuthenticatedRef = useRef(false);
  // Guards "last opened" recording so it fires once per app load, not on every
  // background token refresh, matching the "each app open" semantics.
  const memberLoginRecordedRef = useRef(false);
  const themeKeyFor = (email: string) => `mkule_theme_${email.toLowerCase()}`;

  // Load the signed-in account's own theme preference; light when unset.
  useEffect(() => {
    themeSkipPersist.current = true;
    if (!userEmail) {
      setDarkMode(false);
      return;
    }
    setDarkMode(localStorage.getItem(themeKeyFor(userEmail)) === "dark");
  }, [userEmail]);

  // Apply the dark class and persist the choice against the current account.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    if (themeSkipPersist.current) {
      themeSkipPersist.current = false;
      return;
    }
    if (!userEmail) return;
    localStorage.setItem(themeKeyFor(userEmail), darkMode ? "dark" : "light");
  }, [darkMode, userEmail]);

  const applyAccentTheme = (color: AccentTheme) => {
    setAccentTheme(color);
    localStorage.setItem("mkule_accent", color);
    applyAccentCssVars(color);
  };

  useEffect(() => {
    applyAccentCssVars(accentTheme);
  }, [accentTheme]);

  // Tasks persisted from issue-sheet rows carry deterministic ids; re-attach the
  // source row id after a fetch so sheet edits can still find and replace them.
  // The sheet title is refreshed from the current sheet so renames propagate.
  const tagTasksWithSourceRows = (list: Task[], sheets: typeof issueSheets): Task[] => {
    const rowIdByTaskId = new Map<string, string>();
    const sheetTitleByRowId = new Map<string, string>();
    sheets.forEach((sheet) => sheet.rows.forEach((row) => {
      rowIdByTaskId.set(seededUuid(`issue-task-${row.id}`), row.id);
      rowIdByTaskId.set(seededUuid(`online-task-${row.id}`), row.id);
      rowIdByTaskId.set(seededUuid(`issue-pending-${row.id}`), row.id);
      sheetTitleByRowId.set(row.id, sheet.title);
    }));
    return list.map((t) => {
      const rowId = t.sourceIssueRowId || rowIdByTaskId.get(t.id);
      if (!rowId) return t;
      const sheetTitle = sheetTitleByRowId.get(rowId) ?? t.sourceSheetTitle;
      if (t.sourceIssueRowId === rowId && t.sourceSheetTitle === sheetTitle) return t;
      return { ...t, sourceIssueRowId: rowId, sourceSheetTitle: sheetTitle };
    });
  };

  const applyAssignmentLinkDefaults = (list: Task[]): Task[] => {
    const normalized = list.map((task) => {
      const isCultCategory = /^(?:cult|cult\/culture)$/i.test((task.typeOfContent || "").trim());
      const typeOfContent = normalizeContentCategory(task.typeOfContent);
      const isCultureCategory = typeOfContent === "Culture";
      return {
        ...task,
        progress: task.progress === "Approved" ? "Completed" : task.progress,
        typeOfContent,
        // A lead-edited link always wins; the template is only a placeholder for
        // tasks that never had one attached.
        canvaLink: task.canvaLink || (isCultCategory || isCultureCategory ? getCanvaLinkForContent("Culture") : ""),
        // ?? keeps an intentionally cleared link cleared instead of restoring the
        // standard Medium template on every fetch.
        mediumCanvaLink: isOnlineTask(task) ? task.mediumCanvaLink ?? MEDIUM_CANVA_LINK : undefined,
      };
    });

    normalized.forEach((task, index) => {
      const previous = list[index];
      if (
        task.typeOfContent !== previous.typeOfContent ||
        task.canvaLink !== (previous.canvaLink || "") ||
        task.mediumCanvaLink !== previous.mediumCanvaLink
      ) {
        void upsertTask(task);
      }
    });
    return normalized;
  };

  // Modals Visibility
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);
  const [showSecMeetMinutes, setShowSecMeetMinutes] = useState(false);
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);
  const [editingIssueRowId, setEditingIssueRowId] = useState<string | null>(null);
  const [issueRowDraft, setIssueRowDraft] = useState<any | null>(null);
  const [confirmDeleteRowId, setConfirmDeleteRowId] = useState<string | null>(null);

  // Form Inputs
  const [formTitle, setFormTitle] = useState("");
  const [formDocLink, setFormDocLink] = useState("");
  const [taskFormOrigin, setTaskFormOrigin] = useState<string>("general");
  const [formReleaseType, setFormReleaseType] = useState("Online Article");
  const [formContentType, setFormContentType] = useState("News");
  const [formWriter, setFormWriter] = useState("");
  const [formArtist, setFormArtist] = useState("Unassigned");
  const [formPriority, setFormPriority] = useState<"Low" | "Medium" | "High" | "Urgent">("Medium");
  const [formReleaseDate, setFormReleaseDate] = useState("");

  const todayISO = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();

  // Deadline-driven priority (locked to the Release Target Date): same day =
  // Urgent, 1-2 days = High, 3-5 days = Medium, beyond 5 days = Low.
  const computePriorityFromDate = (isoDate: string): "Low" | "Medium" | "High" | "Urgent" => {
    const parts = isoDate.split("-");
    if (parts.length !== 3) return "Medium";
    const target = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (diffDays <= 0) return "Urgent";
    if (diffDays <= 2) return "High";
    if (diffDays <= 5) return "Medium";
    return "Low";
  };
  const [formWriteup, setFormWriteup] = useState("");
  const [formPubmatLink, setFormPubmatLink] = useState("");

  const layoutArtistOptions = Array.from(
    new Map(
      [...Object.values(OFFICIAL_MEMBERS_MAP), ...members]
        .filter((member: any) => {
          const role = (member?.role || "").toLowerCase();
          const type = (member?.type || "").toLowerCase();
          const isLayoutMember = type === "layout" || role.includes("layout") || role.includes("deputy") || role.includes("staffer") || role.includes("probi");
          if (!isLayoutMember) return false;

          if (userRole === "Layout Editor" || userRole === "Layout Deputy") {
            // Include both the editor and deputy (alongside staffers/probis) so
            // either lead can assign a task to themselves.
            return (
              role.includes("editor") ||
              role.includes("deputy") ||
              role.includes("staffer") ||
              role.includes("probi")
            );
          }

          return false;
        })
        .map((member: any) => {
          const name = getPreferredFirstName(member?.name, member?.email);
          const key = (member?.email || name || member?.name || "").toLowerCase();
          return [key, { value: name, label: name, email: member?.email || "" }];
        })
    ).values()
  ).sort((a, b) => a.label.localeCompare(b.label));

  const allLayoutMemberFirstNames = Array.from(
    new Set(
      [...Object.values(OFFICIAL_MEMBERS_MAP), ...members]
        .filter((member: any) => {
          const role = (member?.role || "").toLowerCase();
          const type = (member?.type || "").toLowerCase();
          return type === "layout" || role.includes("layout") || role.includes("deputy") || role.includes("staffer") || role.includes("probi") || role.includes("editor");
        })
        .map((member: any) => getPreferredFirstName(member?.name, member?.email))
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));

  const resolvedFormArtist = layoutArtistOptions.some((option) => option.value === formArtist)
    ? formArtist
    : "Unassigned";

  // SecMeets are read apart from the boot load: progress can only be fetched
  // once the meeting ids are in hand, and the whole desk is re-read after every
  // write so it shows exactly what the row level policies allowed.
  const reloadSecMeets = useCallback(async () => {
    const meetings = await fetchSecMeets();
    setSecMeets(meetings);
    setSecMeetProgress(await fetchSecMeetProgress(meetings.map((meeting) => meeting.id)));
  }, []);

  // Fetch all app data from Supabase and initialise local state
  const fetchAllState = async () => {
    try {
      const [sbTasks, sbMembers, sbComments, sbEvents, sbPolls, sbAnnouncements, sbNotifications, sbIssueSheets, sbMemberLogins, sbProbiTracker, sbIssueAssessments] = await Promise.all([
        fetchTasks(),
        fetchMembers(),
        fetchComments(),
        fetchCalendarEvents(),
        fetchPolls(),
        fetchAnnouncements(),
        fetchNotifications(),
        fetchIssueSheets(),
        fetchMemberLogins(),
        fetchProbiTrackerState(),
        fetchIssueAssessments()
      ]);

      const loadedTasks = tagTasksWithSourceRows(applyAssignmentLinkDefaults(sbTasks), (sbIssueSheets && sbIssueSheets.length > 0) ? sbIssueSheets : issueSheetsRef.current);
      setTasks(loadedTasks);
      tasksRef.current = loadedTasks;
      const originalTasksById = new Map(sbTasks.map((task) => [task.id, task]));
      loadedTasks.forEach((task) => {
        const original = originalTasksById.get(task.id);
        if (original && original.progress !== task.progress) void upsertTask(task);
      });
      setMembers(sbMembers);
      setMemberLogins(sbMemberLogins);
      setComments(sbComments);
      setEvents(sbEvents);
      setPolls(sbPolls);
      setAnnouncements(sbAnnouncements);
      setNotifications(sbNotifications);
      if (sbProbiTracker) setProbiTracker(sbProbiTracker);
      setIssueAssessments(sbIssueAssessments);

      if (sbIssueSheets && sbIssueSheets.length > 0) {
        setIssueSheets(sbIssueSheets);
        issueSheetsRef.current = sbIssueSheets;
        localStorage.setItem("mkule_issue_publication_sheets", JSON.stringify(sbIssueSheets));
      }
    } catch (err) {
      // Fall back to legacy /api/state if Supabase not available
      try {
        const response = await fetch("/api/state");
        if (response.ok) {
          const data = await response.json();
          setTasks(applyAssignmentLinkDefaults(data.tasks || []));
          setMembers(data.members || []);
          setEvents(data.events || []);
          setPolls(data.polls || []);
          setComments(data.comments || []);
          setAnnouncements(data.announcements || []);
          setNotifications(data.notifications || []);
          if (Array.isArray(data.issueSheets) && data.issueSheets.length > 0) {
            setIssueSheets(data.issueSheets);
            localStorage.setItem("mkule_issue_publication_sheets", JSON.stringify(data.issueSheets));
          }
        }
      } catch (fallbackErr) {
        console.error("Failed to load initial layout state", fallbackErr);
      }
    } finally {
      const remainMs = Math.max(0, 800 - (Date.now() - bootTimeRef.current));
      setTimeout(() => setLoading(false), remainMs);
    }
  };

  useEffect(() => {
    fetchAllState();

    // Subscribe to realtime updates — no polling needed
    const unsubscribe = subscribeToLayoutRealtime({
      onTasksChange: async () => {
        const nextTasks = tagTasksWithSourceRows(applyAssignmentLinkDefaults(await fetchTasks()), issueSheetsRef.current);
        tasksRef.current = nextTasks;
        setTasks(nextTasks);
        // An open workspace has to follow the live row, otherwise the next edit the
        // lead makes is written from a stale snapshot and reverts whatever another
        // account changed in the meantime — links included.
        setSelectedTask((current) => current ? (nextTasks.find((t) => t.id === current.id) || current) : current);
      },
      onCommentsChange: async () => { setComments(await fetchComments()); },
      onCalendarChange: async () => { setEvents(await fetchCalendarEvents()); },
      onPollsChange: async () => { setPolls(await fetchPolls()); },
      onNotificationsChange: async () => { setNotifications(await fetchNotifications()); },
      onAnnouncementsChange: async () => { setAnnouncements(await fetchAnnouncements()); },
      onMembersChange: async () => { setMembers(await fetchMembers()); },
      onMemberLoginsChange: (data) => { setMemberLogins(data || {}); },
      onIssueAssessmentsChange: async () => { setIssueAssessments(await fetchIssueAssessments()); },
      onIssueSheetsChange: (data) => {
        if (Array.isArray(data) && data.length > 0) {
          setIssueSheets(data);
          issueSheetsRef.current = data;
          localStorage.setItem("mkule_issue_publication_sheets", JSON.stringify(data));
        }
      },
      onSecMeetsChange: () => { void reloadSecMeets(); }
    });

    return () => { unsubscribe(); };
  }, []);

  // SecMeets rows are only readable by a signed-in session, so the desk is
  // loaded once authentication is established rather than during boot.
  useEffect(() => {
    if (isAuthenticated) void reloadSecMeets();
  }, [isAuthenticated, reloadSecMeets]);

  // Legacy helper — still used by issueSheets, but Supabase-first
  const pushStateToBackend = async (updates: {
    tasks?: Task[];
    members?: TeamMember[];
    events?: CalendarEvent[];
    polls?: Poll[];
    comments?: TaskComment[];
    notifications?: Notification[];
    announcements?: any[];
    issueSheets?: typeof issueSheets;
  }) => {
    // Issue sheets are stored in app_state via Supabase
    if (updates.issueSheets) {
      saveIssueSheets(updates.issueSheets).catch(() => {});
    }
    // Other mutations are handled via direct Supabase calls in each handler
  };

  const handleUpdateTasks = (newTasks: Task[]) => {
    const prevTasks = tasksRef.current;
    const normalizedTasks = newTasks.map((task) => ({
      ...task,
      progress: task.progress === "Approved" ? "Completed" : task.progress,
    }));
    tasksRef.current = normalizedTasks;
    setTasks(normalizedTasks);
    persistTaskDiff(prevTasks, normalizedTasks);

    // Deadline-change alert: notify the assignee when a leader edits the due date.
    // Only real dates count — issue-sheet tasks store a page number in releaseDate.
    prevTasks.forEach((prev) => {
      const next = newTasks.find((t) => t.id === prev.id);
      if (!next) return;
      const oldDate = (prev.releaseDate || "").trim();
      const newDate = (next.releaseDate || "").trim();
      const looksLikeDate = /(JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)/i.test(newDate) || /^\d{4}-\d{2}-\d{2}$/.test(newDate);
      if (oldDate && newDate && oldDate !== newDate && looksLikeDate && next.illusLayout && next.illusLayout !== "Unassigned") {
        const assigneeEmail = resolveMemberEmail(next.illusLayout);
        if (assigneeEmail && assigneeEmail.toLowerCase() !== userEmail.toLowerCase()) {
          handleAddNotification(
            "Deadline Updated",
            `The deadline for '${next.title}' was moved from ${oldDate} to ${newDate}.`,
            "deadline",
            [assigneeEmail]
          );
        }
      }
    });
  };

  // Writes created/edited rows and deletes removed ones so every task with a real
  // DB (UUID) id survives a refresh and stays in sync across devices.
  const isDbId = (id?: string) =>
    typeof id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  const persistTaskDiff = (prevTasks: Task[], nextTasks: Task[]) => {
    const prevById = new Map(prevTasks.filter((t) => isDbId(t.id)).map((t) => [t.id, t]));
    const newById = new Map(nextTasks.filter((t) => isDbId(t.id)).map((t) => [t.id, t]));

    // Chat history follows the work: when a task row is replaced by a successor
    // (issue-row re-dispatch, sheet re-import, row edit regenerating ids), move its
    // messages onto the successor so workspace chats keep every comment unless the
    // message itself was deleted.
    const normalizeTaskTitle = (title: string) => stripPubmatSuffix(title).toLowerCase();
    const findSuccessorTask = (prev: Task): Task | undefined => {
      if (prev.sourceIssueRowId) {
        const sameRow = nextTasks.filter(t => t.id !== prev.id && t.sourceIssueRowId === prev.sourceIssueRowId);
        if (sameRow.length) {
          return sameRow.find(t => taskKindOf(t) === taskKindOf(prev) && !t.isPendingConfirmation)
            || sameRow.find(t => !t.isPendingConfirmation)
            || sameRow[0];
        }
      }
      const baseTitle = normalizeTaskTitle(prev.title);
      return nextTasks.find(t =>
        t.id !== prev.id &&
        !prevById.has(t.id) &&
        taskKindOf(t) === taskKindOf(prev) &&
        normalizeTaskTitle(t.title) === baseTitle
      );
    };

    const retargets: Array<{ from: string; to: string }> = [];
    prevTasks.forEach((prevTask) => {
      if (nextTasks.some(t => t.id === prevTask.id)) return;
      const successor = findSuccessorTask(prevTask);
      if (!successor || successor.id === prevTask.id) return;
      setComments((current) => current.map(c => c.taskId === prevTask.id ? { ...c, taskId: successor.id } : c));
      retargets.push({ from: prevTask.id, to: successor.id });
    });

    // Order matters: task_comments.task_id cascades on task deletion, so the
    // successor row must exist (upsert) and the messages must be re-keyed
    // (retarget) BEFORE the replaced task row is deleted — otherwise the
    // database destroys the whole workspace chat.
    void (async () => {
      const upserts: Array<Promise<unknown>> = [];
      newById.forEach((task, id) => {
        const prev = prevById.get(id);
        if (!prev || JSON.stringify(prev) !== JSON.stringify(task)) {
          upserts.push(Promise.resolve(upsertTask(task)));
        }
      });
      await Promise.all(upserts);

      const deletable = new Set<string>();
      prevById.forEach((_, id) => {
        if (!newById.has(id)) deletable.add(id);
      });

      const retargetResults = await Promise.all(retargets.map((r) =>
        retargetComments(r.from, r.to).then((ok) => ({ ...r, ok }))
      ));
      // A failed retarget means the chat is still attached to the old row —
      // keep that row alive instead of cascade-deleting the history.
      retargetResults.forEach((r) => {
        if (!r.ok) deletable.delete(r.from);
      });
      deletable.forEach((id) => { void deleteTask(id); });
    })();
  };

  // Compute the next task list from current state and persist it to the backend.
  // Used by every mutation path so no task change is lost on refresh.
  const commitTasks = (updater: Task[] | ((prev: Task[]) => Task[])) => {
    const prevTasks = tasksRef.current;
    const proposedTasks = typeof updater === "function"
      ? (updater as (prev: Task[]) => Task[])(prevTasks)
      : updater;
    const nextTasks = proposedTasks.map((task) => ({
      ...task,
      progress: task.progress === "Approved" ? "Completed" : task.progress,
    }));
    tasksRef.current = nextTasks;
    setTasks(nextTasks);
    persistTaskDiff(prevTasks, nextTasks);
    // Realtime will reflect the change across all sessions
  };

  const handleUpdateMembers = (newMembers: TeamMember[]) => {
    const previousById = new Map(members.map((m) => [m.id, m]));
    setMembers(newMembers);
    newMembers.forEach((m) => {
      const previous = previousById.get(m.id);
      // The directory hands back the whole roster for one member's edit, and
      // currentSemPubs is derived from tasks for display only. Without this check
      // every untouched account gets rewritten — and its stored data flattened to
      // whatever the merged fallback list happened to hold.
      if (previous && JSON.stringify({ ...previous, currentSemPubs: 0 }) === JSON.stringify({ ...m, currentSemPubs: 0 })) {
        return;
      }
      upsertMember(m).catch(() => {});
    });
  };

  const handleUpdateEvents = (newEvents: CalendarEvent[]) => {
    setEvents(newEvents);
    // Individual event mutations handled via upsertCalendarEvent/deleteCalendarEvent
  };

  const handleUpdatePolls = (newPolls: Poll[]) => {
    const prevPolls = polls;
    setPolls(newPolls);

    const prevById = new Map(prevPolls.map(p => [p.id, p]));
    const seenIds = new Set<string>();

    newPolls.forEach((poll) => {
      seenIds.add(poll.id);
      const prev = prevById.get(poll.id);
      if (!prev) {
        void createPoll(poll);
        return;
      }
      poll.options.forEach((opt) => {
        const prevOpt = prev.options.find(o => o.id === opt.id);
        if (!prevOpt) {
          // A choice added after the poll was published (by a member, when the
          // editor opened it) needs its row, not just a local state entry.
          void createPollOption(poll.id, opt.id, opt.text);
          return;
        }
        if (prevOpt.votes.join("|") !== opt.votes.join("|")) {
          void updatePollOptionVotes(opt.id, opt.votes);
        }
      });
      if (Boolean(prev.allowMemberOptions) !== Boolean(poll.allowMemberOptions)) {
        void updatePollMemberOptions(poll.id, Boolean(poll.allowMemberOptions));
      }
    });

    prevById.forEach((_, id) => {
      if (!seenIds.has(id)) void deletePoll(id);
    });
  };

  const handleAddComment = (newComment: TaskComment) => {
    setComments((prev) => [...prev, newComment]);
    createComment(newComment).then((saved) => {
      if (saved) setComments((prev) => prev.map((comment) => comment.id === newComment.id ? saved : comment));
    }).catch(() => {});
  };

  const handleUpdateComment = async (comment: TaskComment): Promise<boolean> => {
    const saved = await updateComment(comment);
    if (!saved) return false;
    setComments((prev) => prev.map((item) => item.id === saved.id ? saved : item));
    return true;
  };

  const handleRemoveComment = (comment: TaskComment): Promise<boolean> =>
    handleUpdateComment({ ...comment, removedAt: new Date().toISOString() });

  const AUTH_SESSION_KEY = "mkule_auth_session";
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

  const clearStoredSession = () => {
    try {
      localStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const persistSessionState = (email: string, role: UserRole, name: string) => {
    try {
      const payload = {
        email: normalizeEmail(email),
        role,
        name,
        lastActivityAt: Date.now(),
      };
      localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  };

  const restoreStoredSession = () => {
    try {
      const raw = localStorage.getItem(AUTH_SESSION_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as {
        email?: string;
        role?: UserRole;
        name?: string;
        lastActivityAt?: number;
      };

      if (!parsed.email || !parsed.role || !parsed.name) {
        clearStoredSession();
        return null;
      }

      const elapsed = Date.now() - (parsed.lastActivityAt ?? Date.now());
      if (elapsed > SIX_HOURS_MS) {
        clearStoredSession();
        return null;
      }

      return parsed;
    } catch {
      clearStoredSession();
      return null;
    }
  };

  // Authoritative role resolution. The official section registry is the source of truth
  // for the fixed Layout roles, so a refresh / token-refresh can never downgrade an
  // Editor or Deputy to "Layout Staff Member" just because the DB profile role is empty.
  const resolveRoleForEmail = (
    email: string,
    profileRole?: string | null,
    storedRole?: UserRole,
    fallbackRole: UserRole = "Layout Staff Member"
  ): UserRole => {
    const normalized = normalizeEmail(email || "").toLowerCase();
    const registryRole = OFFICIAL_MEMBERS_MAP[normalized]?.role;
    return (registryRole ?? (profileRole as UserRole | undefined) ?? storedRole ?? fallbackRole) as UserRole;
  };

  // The official registry name wins so restored sessions drop stale name formats
  // (e.g. the old "LAST - First" prefix) without needing a fresh login.
  const resolveDisplayName = (email: string, storedName?: string) =>
    OFFICIAL_MEMBERS_MAP[normalizeEmail(email || "").toLowerCase()]?.displayName || storedName || "";

  const applyAuthenticatedUser = async (email: string, fallbackRole: UserRole, fallbackName: string) => {
    const normalizedEmail = normalizeEmail(email);
    const profile = await fetchUserProfileByEmail(normalizedEmail);

    // Preserve the role the user actually logged in with. Auth events such as
    // TOKEN_REFRESHED (fired when a background tab regains focus) re-run this with a
    // generic fallback role, so without this the account would silently downgrade.
    const stored = restoreStoredSession();
    const storedRole =
      stored && normalizeEmail(stored.email ?? "").toLowerCase() === normalizedEmail.toLowerCase()
        ? (stored.role as UserRole | undefined)
        : undefined;

    const resolvedRole = resolveRoleForEmail(normalizedEmail, profile?.role, storedRole, fallbackRole);
    // The official registry name matches what the login screen shows, so a refresh or
    // token-refresh in a background tab can never swap the display name for the email.
    const storedName =
      stored && normalizeEmail(stored.email ?? "").toLowerCase() === normalizedEmail.toLowerCase()
        ? stored.name
        : undefined;
    const resolvedName =
      resolveDisplayName(normalizedEmail, storedName) ||
      profile?.full_name ||
      fallbackName ||
      normalizedEmail;

    setUserRole(resolvedRole);
    setUserName(resolvedName);
    setUserEmail(normalizedEmail);
    setIsAuthenticated(true);
    // Only land on the dashboard for a fresh sign-in. Background auth events
    // (token refresh after inactivity) re-run this and would otherwise yank the
    // user back from whatever tab they were on.
    if (!wasAuthenticatedRef.current) setActiveTab("dashboard");
    wasAuthenticatedRef.current = true;
    persistSessionState(normalizedEmail, resolvedRole, resolvedName);
  };

  const handleLogin = async (role: UserRole, name: string, email: string) => {
    await applyAuthenticatedUser(email, role, name);
  };

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    clearStoredSession();
    wasAuthenticatedRef.current = false;
    setIsAuthenticated(false);
    setUserRole("Layout Staff Member");
    setUserEmail("");
    setUserName("");
  };

  // Record the "last opened" timestamp once per app load for the signed-in member.
  // Visible only to Editor/Deputy in the Layout Member Directory.
  useEffect(() => {
    if (!isAuthenticated || !userEmail || memberLoginRecordedRef.current) return;
    memberLoginRecordedRef.current = true;
    void recordMemberLogin(userEmail).then((updated) => {
      if (updated) setMemberLogins(updated);
    });
  }, [isAuthenticated, userEmail]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const updateLastActivity = () => {
      const currentSession = restoreStoredSession();
      if (!currentSession) {
        void handleLogout();
        return;
      }

      const updated = {
        ...currentSession,
        lastActivityAt: Date.now(),
      };
      try {
        localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
    };

    const checkSessionExpiry = () => {
      const currentSession = restoreStoredSession();
      if (!currentSession) {
        void handleLogout();
        return;
      }

      if (Date.now() - (currentSession.lastActivityAt ?? Date.now()) > SIX_HOURS_MS) {
        void handleLogout();
      }
    };

    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "click", "touchstart", "scroll", "mousemove"];
    events.forEach((eventName) => {
      window.addEventListener(eventName, updateLastActivity);
    });

    const timer = window.setInterval(checkSessionExpiry, 60000);
    updateLastActivity();

    return () => {
      window.clearInterval(timer);
      events.forEach((eventName) => {
        window.removeEventListener(eventName, updateLastActivity);
      });
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!supabase) {
      const storedSession = restoreStoredSession();
      if (storedSession) {
        setUserRole(resolveRoleForEmail(storedSession.email ?? "", null, storedSession.role as UserRole));
        setUserName(resolveDisplayName(storedSession.email ?? "", storedSession.name));
        setUserEmail(storedSession.email ?? "");
        setIsAuthenticated(true);
        setActiveTab("dashboard");
      }
      return;
    }

    let active = true;

    const restoreSupabaseSession = async () => {
      const { data } = await supabase.auth.getSession();
      const storedSession = restoreStoredSession();

      if (!active) return;

      if (storedSession) {
        setUserRole(resolveRoleForEmail(storedSession.email ?? "", null, storedSession.role as UserRole));
        setUserName(resolveDisplayName(storedSession.email ?? "", storedSession.name));
        setUserEmail(storedSession.email ?? "");
        setIsAuthenticated(true);
        setActiveTab("dashboard");
        return;
      }

      if (!data.session?.user?.email) return;
      await applyAuthenticatedUser(
        data.session.user.email,
        "Layout Staff Member",
        data.session.user.user_metadata?.full_name || data.session.user.email,
      );
    };

    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;

      if (session?.user?.email) {
        await applyAuthenticatedUser(
          session.user.email,
          "Layout Staff Member",
          session.user.user_metadata?.full_name || session.user.email,
        );
        return;
      }

      // Only an explicit sign-out should clear the local session. Transient events with a
      // null session (e.g. a TOKEN_REFRESHED race on tab focus) must not log the user out
      // or downgrade their role — the restored localStorage session stays authoritative.
      if (event === "SIGNED_OUT") {
        clearStoredSession();
        setIsAuthenticated(false);
        setUserRole("Layout Staff Member");
        setUserEmail("");
        setUserName("");
      }
    });

    void restoreSupabaseSession();

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleAddCommentSimple = (commentText: string, taskId: string, images: string[] = []) => {
    const newComment: TaskComment = {
      id: crypto.randomUUID(),
      taskId,
      authorName: userName,
      authorEmail: userEmail,
      text: commentText,
      timestamp: new Date().toISOString(),
      ...(images.length ? { images } : {})
    };
    setComments((prev) => [...prev, newComment]);
    createComment(newComment).then((saved) => {
      if (saved) setComments((prev) => prev.map((comment) => comment.id === newComment.id ? saved : comment));
    }).catch(() => {});

    // Alert only the people this comment concerns: the assigned artist when a
    // leader reviews, or the editor/deputy desk when a staffer replies.
    const task = tasksRef.current.find(t => t.id === taskId);
    if (task) {
      const isLeader = userRole === "Layout Editor" || userRole === "Layout Deputy" || userRole === "Online Layout Head";
      const assigneeEmail = task.assigneeEmail || resolveMemberEmail(task.illusLayout);
      if (isLeader) {
        if (assigneeEmail && assigneeEmail.toLowerCase() !== userEmail.toLowerCase()) {
          handleAddNotification(
            "New Comment",
            `The ${userRole === "Layout Deputy" ? "layout deputy" : "layout editor"} commented on '${task.title}'. Kindly check 'My Assignments'.`,
            "info",
            [assigneeEmail]
          );
        }
      } else {
        handleAddNotification(
          "New Comment",
          `${getPreferredFirstName(userName, userEmail)} commented on '${task.title}'.`,
          "info",
          getEditorDeputyEmails()
        );
      }
    }
  };

  const handleAddNotification = (
    title: string,
    message: string,
    type: 'info' | 'assignment' | 'deadline' | 'revision' | 'poll' | 'birthday',
    targetEmails?: string[]
  ) => {
    const targets = Array.from(new Set(
      (targetEmails && targetEmails.length ? targetEmails : [userEmail]).filter(Boolean)
    ));
    const timestamp = new Date().toISOString();
    targets.forEach((email, idx) => {
      const notif: Notification = {
        id: `notif-${Date.now()}-${idx}`,
        title,
        message,
        type,
        timestamp,
        readBy: [],
        targetEmails: [email]
      };
      if (email.toLowerCase() === userEmail.toLowerCase()) {
        setNotifications(prev => [notif, ...prev]);
      }
      createNotification(notif).catch(() => {});
    });
  };

  // Probi Tracker — opinion article submissions, approvals, congrats message
  const commitProbiTracker = (next: ProbiTrackerState) => {
    setProbiTracker(next);
    saveProbiTrackerState(next);
  };

  const handleSubmitOpinionArticle = (docLink: string) => {
    const trimmed = docLink.trim();
    if (!trimmed || !isAuthenticated) return;
    const article: OpinionArticle = {
      id: `opinion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      memberEmail: userEmail,
      memberName: userName,
      docLink: trimmed,
      submittedAt: new Date().toISOString(),
      status: "Submitted"
    };
    commitProbiTracker({ ...probiTracker, articles: [article, ...probiTracker.articles] });
    handleAddNotification(
      "Opinion Article Submitted",
      `${userName} submitted an opinion article for review.`,
      "info",
      getEditorDeputyEmails()
    );
  };

  const handleMarkOpinionArticleDone = (articleId: string) => {
    const target = probiTracker.articles.find((a) => a.id === articleId);
    if (!target || target.status === "Done") return;
    commitProbiTracker({
      ...probiTracker,
      articles: probiTracker.articles.map((a) =>
        a.id === articleId
          ? { ...a, status: "Done" as const, doneBy: userName, doneAt: new Date().toISOString() }
          : a
      )
    });
    handleAddNotification(
      "Opinion Article Completed",
      `Your opinion article was marked done by ${userName}.`,
      "info",
      [target.memberEmail]
    );
  };

  const handleUpdateProbiCongratsMessage = (message: string) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    commitProbiTracker({ ...probiTracker, congratsMessage: trimmed });
  };

  // Issue Assessment — the whole board lives in one app_state row, so the write
  // happens optimistically for the rater and then adopts whatever the server
  // merged back (that merge is what keeps two members from overwriting each other).
  const handleSubmitIssueAssessment = ({ issueKey, page, entry }: { issueKey: string; page: number; entry: IssueAssessmentEntry }) => {
    if (!isAuthenticated) return;
    const email = normalizeEmail(userEmail);
    setIssueAssessments((current) => ({
      ...current,
      [issueKey]: {
        ...(current[issueKey] || {}),
        [email]: { ...(current[issueKey]?.[email] || {}), [String(page)]: entry }
      }
    }));
    submitIssueAssessment({ issueKey, memberEmail: email, page, entry })
      .then((merged) => { if (merged) setIssueAssessments(merged); })
      .catch(() => {});
  };

  // A lead's response is written into the rated member's own page entry, so the
  // staffer sees it in their thread without any other field of theirs changing.
  const handleIssueAssessmentReply = ({ issueKey, memberEmail, page, reply }: { issueKey: string; memberEmail: string; page: number; reply: AssessmentReply | null }) => {
    if (userRole !== "Layout Editor" && userRole !== "Layout Deputy") return;
    const target = normalizeEmail(memberEmail);
    setIssueAssessments((current) => {
      const existing = current[issueKey]?.[target]?.[String(page)]
        || { layout: 0, typography: 0, images: 0, bullets: [], updatedAt: new Date().toISOString() };
      return {
        ...current,
        [issueKey]: {
          ...(current[issueKey] || {}),
          [target]: { ...(current[issueKey]?.[target] || {}), [String(page)]: { ...existing, reply } }
        }
      };
    });
    saveIssueAssessmentReply({ issueKey, memberEmail: target, page, reply })
      .then((merged) => { if (merged) setIssueAssessments(merged); })
      .catch(() => {});
  };

  // The bell feed only ever shows alerts addressed to the signed-in account.
  const clearedNotificationStorageKey = `mkule_cleared_notifications_${userEmail.toLowerCase()}`;
  const locallyClearedNotificationIds = (() => {
    try {
      const stored = localStorage.getItem(clearedNotificationStorageKey);
      const parsed = stored ? JSON.parse(stored) : [];
      return new Set<string>(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set<string>();
    }
  })();
  const myNotifications = notifications.filter(n =>
    (n.targetEmails || []).some(email => email.toLowerCase() === userEmail.toLowerCase()) &&
    !(n.readBy || []).some(email => email.toLowerCase() === userEmail.toLowerCase()) &&
    !locallyClearedNotificationIds.has(n.id)
  );

  // Notifications already opened via the bell. Clicking the bell acknowledges
  // everything currently visible, which stops the red blink until a genuinely
  // new alert arrives. Persisted per account so a refresh doesn't re-blink.
  const acknowledgedNotificationStorageKey = `mkule_seen_notifications_${userEmail.toLowerCase()}`;
  const acknowledgedNotificationIds = (() => {
    try {
      const stored = localStorage.getItem(acknowledgedNotificationStorageKey);
      const parsed = stored ? JSON.parse(stored) : [];
      return new Set<string>(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set<string>();
    }
  })();
  const liveAlertIds = myNotifications
    .filter((n) => !acknowledgedNotificationIds.has(n.id))
    .map((n) => n.id);
  const liveAlertKey = liveAlertIds.join(",");
  const previousAlertIdsRef = useRef<string[] | null>(null);
  useEffect(() => {
    const current = liveAlertKey ? liveAlertKey.split(",") : [];
    const previous = previousAlertIdsRef.current;
    if (previous !== null) {
      const previousSet = new Set(previous);
      if (current.some((id) => !previousSet.has(id))) playNotificationPing();
    }
    previousAlertIdsRef.current = current;
  }, [liveAlertKey]);

  const updateIssueRow = (id: string, field: "page" | "section" | "title" | "writer" | "graphics" | "layout" | "online" | "progress", value: string) => {
    updateIssueSheets((prev) => prev.map((sheet) => {
      if (sheet.id !== currentIssueSheetId) return sheet;
      return {
        ...sheet,
        rows: sheet.rows.map((row) => row.id === id ? { ...row, [field]: value } : row)
      };
    }));
  };

  const syncIssueRowTask = (row: { id: string; page: string; section: string; title: string; writer: string; graphics: string; layout: string; online: string; progress: string; draftLink?: string }) => {
    const rowTitle = row.title?.trim() || `${row.section || "Issue"}${row.page ? ` ${row.page}` : ""}`.trim() || `Issue Row ${row.id}`;
    if (!row.layout && !row.online && !row.title && !row.writer) {
      commitTasks((prev) => prev.filter((task: any) => task.sourceIssueRowId !== row.id));
      return;
    }

    const assignee = row.layout?.trim() || "Unassigned";
    const isDone = row.progress === "Completed";
    const taskProgress = isDone ? "Completed" : assignee === "Unassigned" ? "Not Started" : "Assigned";

    const newTask: Task = {
      id: `issue-task-${row.id}`,
      title: rowTitle,
      typeOfRelease: "Issue Article",
      taskKind: ISSUE_TASK,
      typeOfContent: normalizeContentCategory(row.section || "News"),
      writer: row.writer || "Unspecified Writer",
      illusLayout: assignee,
      progress: taskProgress,
      writeup: rowTitle,
      priority: "Medium",
      releaseDate: row.page || "Issue Board",
      files: [],
      commentsCount: 0,
      revisionCount: 0,
      lastUpdated: new Date().toISOString(),
      canvaLink: getCanvaLinkForContent(row.section || "News"),
      mediumCanvaLink: undefined,
      pubmatLink: "",
      draftLink: row.draftLink || "",
      addedToLayout: "",
      onlineHandler: row.online || "",
      ...(row.online ? { graphics: row.online } : {}),
      sourceIssueRowId: row.id,
      sourceSheetTitle: issueSheetTitle,
    } as Task & { sourceIssueRowId?: string };

    commitTasks((prev) => {
      const filtered = prev.filter((task: any) => task.sourceIssueRowId !== row.id);
      return [newTask, ...filtered];
    });
  };

  const addIssueRow = () => {
    const nextRow = {
      id: `issue-row-${Date.now()}`,
      page: "",
      section: "Front",
      title: "",
      writer: "",
      graphics: "",
      layout: "",
      online: "",
      progress: "Pending"
    };

    updateIssueSheets((prev) => prev.map((sheet) => {
      if (sheet.id !== currentIssueSheetId) return sheet;
      return { ...sheet, rows: [...sheet.rows, nextRow] };
    }));
  };

  const openIssueRowEditor = (row: any) => {
    setEditingIssueRowId(row.id);
    setIssueRowDraft({ ...row });
  };

  const saveIssueRowEditor = () => {
    if (!editingIssueRowId || !issueRowDraft) return;

    const nextSheets = issueSheetsRef.current.map((sheet) => {
      if (sheet.id !== currentIssueSheetId) return sheet;
      return {
        ...sheet,
        rows: sheet.rows.map((row) => row.id === editingIssueRowId ? { ...issueRowDraft } : row)
      };
    });
    persistIssueSheets(nextSheets);

    const rowTitle = issueRowDraft.title?.trim() || `${issueRowDraft.section || "Issue"}${issueRowDraft.page ? ` ${issueRowDraft.page}` : ""}`.trim() || `Issue Row ${issueRowDraft.id}`;
    const layoutAssignee = issueRowDraft.layout?.trim() || "Unassigned";
    const resolved = resolveLayoutAssignee(layoutAssignee, members);
    const pendingId = seededUuid(`issue-pending-${issueRowDraft.id}`);
    const newPendingTask: Task = {
      id: pendingId,
      title: rowTitle,
      // The review stub stands for the whole issue piece, so it reads "Issue
      // Article" while living in the pubmat confirmation deck.
      typeOfRelease: "Issue Article",
      taskKind: ONLINE_TASK,
      typeOfContent: normalizeContentCategory(issueRowDraft.section || "News"),
      writer: issueRowDraft.writer || "Unspecified Writer",
      illusLayout: resolved.name,
      assigneeEmail: resolved.email,
      assigneeName: resolved.name,
      graphics: issueRowDraft.graphics || "",
      graphicsIllus: issueRowDraft.graphics || "",
      progress: "Assigned",
      writeup: rowTitle,
      priority: "Medium",
      releaseDate: issueRowDraft.page || "Issue Board",
      files: [],
      commentsCount: 0,
      revisionCount: 0,
      lastUpdated: new Date().toISOString(),
      canvaLink: getCanvaLinkForContent(issueRowDraft.section || "News"),
      mediumCanvaLink: MEDIUM_CANVA_LINK,
      pubmatLink: "",
      draftLink: issueRowDraft.draftLink || "",
      addedToLayout: "",
      onlineHandler: issueRowDraft.online || "",
      isPendingConfirmation: true,
      sourceIssueRowId: issueRowDraft.id,
      sourceSheetTitle: issueSheetTitle,
    };

    commitTasks((prev) => {
      // Replace only the prior pending review card. Keep dispatched print and
      // online tasks for this row intact until the editor explicitly confirms a
      // replacement; rejecting this pending card must not erase existing work.
      const filtered = prev.filter((task) =>
        task.id !== seededUuid(`issue-pending-${issueRowDraft.id}`)
      );
      return [newPendingTask, ...filtered];
    });

    setEditingIssueRowId(null);
    setIssueRowDraft(null);
  };

  const cancelIssueTask = (task: Task) => {
    commitTasks((prev) => prev.map((item) => item.id === task.id
      ? { ...item, progress: "Shelved", lastUpdated: new Date().toISOString() }
      : item
    ));
    if (task.sourceIssueRowId) {
      updateIssueSheets((prev) => prev.map((sheet) => ({
        ...sheet,
        rows: sheet.rows.map((row) => row.id === task.sourceIssueRowId ? { ...row, progress: "Shelved" } : row)
      })));
    }
  };

  const removeIssueTask = (task: Task) => {
    const sourceRowId = task.sourceIssueRowId;
    if (sourceRowId) {
      updateIssueSheets((prev) => prev.map((sheet) => ({
        ...sheet,
        rows: sheet.rows.map((row) => row.id === sourceRowId ? { ...row, layout: "" } : row)
      })));
    }
    commitTasks((prev) => prev.filter((item) =>
      item.id !== task.id && !(sourceRowId && item.sourceIssueRowId === sourceRowId && isPrintTask(item))
    ));
  };

  const deleteIssueRow = (rowId: string) => {
    updateIssueSheets((prev) => prev.map((sheet) => {
      if (sheet.id !== currentIssueSheetId) return sheet;
      return { ...sheet, rows: sheet.rows.filter((row) => row.id !== rowId) };
    }));

    commitTasks((prev) => prev.filter((task: any) => task.sourceIssueRowId !== rowId));
    if (editingIssueRowId === rowId) {
      setEditingIssueRowId(null);
      setIssueRowDraft(null);
    }
  };

  const addIssueSheet = () => {
    const nextId = `issue-sheet-${Date.now()}`;
    const nextSheet = {
      id: nextId,
      title: `Issue Pages Sheet ${issueSheets.length + 1}`,
      rows: []
    };
    updateIssueSheets((prev) => [...prev, nextSheet]);
    setCurrentIssueSheetId(nextId);
  };

  const deleteIssueSheet = (sheetId: string) => {
    updateIssueSheets((prev) => {
      if (prev.length <= 1) return prev;
      const remaining = prev.filter((sheet) => sheet.id !== sheetId);
      if (remaining.length > 0) {
        setCurrentIssueSheetId(remaining[0].id);
      }
      return remaining;
    });
  };

  useEffect(() => {
    localStorage.setItem("mkule_issue_publication_sheets", JSON.stringify(issueSheets));
    if (currentIssueSheetId) {
      localStorage.setItem("mkule_issue_publication_current_sheet", currentIssueSheetId);
    }
  }, [issueSheets, currentIssueSheetId]);

  const handleTriggerCritiqueTab = (task: Task) => {
    setSelectedTask(null);
    setActiveTab("shortcuts");
  };

  // The sidebar's first group: the day-to-day desk of the role.
  const getTabsForRole = () => {
    switch (userRole) {
      case "Layout Editor":
        return [
          { id: "dashboard", label: "Home", icon: LayoutGrid },
          { id: "issue-publication", label: "Issue Pages", icon: BookOpen },
          { id: "online-pubmat", label: "Online Pubmat", icon: Kanban },
          { id: "review-submissions", label: "Review Submissions", icon: ShieldCheck },
          { id: "canva-directory", label: "Canva Template Directory", icon: Link2 },
          { id: "directory", label: "Layout Member Directory", icon: Users },
          { id: "settings", label: "Profile & Settings", icon: Shield }
        ];
      case "Layout Deputy":
      case "Online Layout Head":
        return [
          { id: "dashboard", label: "Home", icon: LayoutGrid },
          { id: "my-assignments", label: "My Assignments", icon: Kanban },
          { id: "online-pubmat", label: "Online Pubmat", icon: Kanban },
          { id: "review-submissions", label: "Review Submissions", icon: ShieldCheck },
          { id: "canva-directory", label: "Canva Template Directory", icon: Link2 },
          { id: "directory", label: "Layout Member Directory", icon: Users },
          { id: "settings", label: "Profile & Settings", icon: Shield }
        ];
      case "Layout Staffer":
      case "Layout Probi":
      case "Layout Staff Member":
        return [
          { id: "dashboard", label: "Home", icon: LayoutGrid },
          { id: "canva-directory", label: "Canva Template Directory", icon: Link2 },
          { id: "my-assignments", label: "My Assignments", icon: Kanban },
          { id: "directory", label: "Layout Member Directory", icon: Users },
          { id: "settings", label: "Profile & Settings", icon: Shield }
        ];
      case "Publication Editor-in-Chief":
        return [
          { id: "dashboard", label: "Home", icon: LayoutGrid },
          { id: "online-pubmat", label: "Online Pubmat", icon: Kanban },
          { id: "review-submissions", label: "Review Submissions", icon: ShieldCheck },
          { id: "canva-directory", label: "Canva Template Directory", icon: Link2 },
          { id: "directory", label: "Layout Member Directory", icon: Users },
          { id: "settings", label: "Profile & Settings", icon: Shield }
        ];
      default:
        return [
          { id: "dashboard", label: "Home", icon: LayoutGrid },
          { id: "canva-directory", label: "Canva Template Directory", icon: Link2 },
          { id: "settings", label: "Profile & Settings", icon: Shield }
        ];
    }
  };

  // The sidebar's second group: section-wide work rather than a personal desk,
  // so every layout member assesses the published issues in the same place.
  const getSectionMatterTabs = () => {
    const isLayoutMember = userRole === "Layout Editor"
      || userRole === "Layout Deputy"
      || userRole === "Online Layout Head"
      || userRole === "Layout Staffer"
      || userRole === "Layout Probi"
      || userRole === "Layout Staff Member";
    return isLayoutMember
      ? [
        { id: "issue-assessment", label: "Issue Assessment", icon: BarChart3 },
        { id: "indesign-guidelines", label: "MKule InDesign Guidelines", icon: Monitor },
        { id: "online-layout-guidelines", label: "Online Layout Guidelines", icon: Globe },
      ]
      : [];
  };

  // The section's meeting record: one desk holding a tab per meeting, listed at
  // the end of the Section Matters group. Every layout member reads it; the
  // tabs themselves are the Layout Editor's to create.
  const getSecMeetTabs = () => {
    const isLayoutMember = userRole === "Layout Editor"
      || userRole === "Layout Deputy"
      || userRole === "Online Layout Head"
      || userRole === "Layout Staffer"
      || userRole === "Layout Probi"
      || userRole === "Layout Staff Member";
    return isLayoutMember
      ? [{ id: "sec-meets", label: "Section Meetings", icon: CalendarCheck }]
      : [];
  };

  const assignableMembers = members.filter((member) => {
    const role = member.role || "";
    if (userRole === "Layout Editor") {
      return role === "Layout Deputy" || role === "Layout Staffer" || role === "Layout Probi";
    }
    if (userRole === "Layout Deputy") {
      return role === "Layout Editor" || role === "Layout Staffer" || role === "Layout Probi";
    }
    return false;
  });

  useEffect(() => {
    const validTabs = [...getTabsForRole(), ...getSectionMatterTabs(), ...getSecMeetTabs()].map(t => t.id);
    if (!validTabs.includes(activeTab)) {
      setActiveTab("dashboard");
    }
  }, [userRole, activeTab]);

  const executeCreateAssignment = () => {
    if (!formTitle.trim()) return;

    const finalAddedToLayout = formDocLink
      ? `=HYPERLINK("${formDocLink}", "${formTitle}")`
      : "";

    const selectedArtist = layoutArtistOptions.find((option) => option.value === formArtist);
    const resolvedAssignee = resolveLayoutAssignee(resolvedFormArtist, members);
    // Category names are unique across the directory, so the first name/id
    // match is the template whose link gets attached to the new task.
    const normalizedContentType = normalizeContentCategory(formContentType);
    const autoCanvaLink = getCanvaLinkForContent(normalizedContentType);
    // Which board the form was opened from decides the hidden pipeline marker; the
    // release format is only the label members see. So a task created in Online
    // Pubmat stays on that board even when it is labelled "Issue Article".
    const createdKind = taskFormOrigin === "online-pubmat" || formReleaseType !== "Issue Article"
      ? ONLINE_TASK
      : ISSUE_TASK;
    const created: Task = {
      id: crypto.randomUUID(),
      title: formTitle,
      typeOfRelease: formReleaseType,
      taskKind: createdKind,
      typeOfContent: normalizedContentType,
      writer: formWriter || "Unspecified Writer",
      illusLayout: resolvedFormArtist,
      assigneeEmail: selectedArtist?.email || resolvedAssignee.email || "",
      assigneeName: selectedArtist?.label || resolvedAssignee.name || resolvedFormArtist,
      progress: resolvedFormArtist === "Unassigned" ? "Not Started" : "Assigned",
      writeup: formWriteup || formTitle || "drafting",
      priority: formPriority,
      releaseDate: formReleaseDate,
      files: [],
      commentsCount: 0,
      revisionCount: 0,
      lastUpdated: new Date().toISOString(),
      canvaLink: autoCanvaLink,
      mediumCanvaLink: createdKind === ONLINE_TASK ? MEDIUM_CANVA_LINK : undefined,
      pubmatLink: formPubmatLink || "",
      draftLink: formDocLink || "",
      addedToLayout: finalAddedToLayout,
      onlineHandler: createdKind === ONLINE_TASK && resolvedFormArtist !== "Unassigned" ? resolvedFormArtist : ""
    };

    let nextTasks = [created, ...tasks];

    // Whenever assigning for an Issue Layout, also automatically give the assigned person the companion Online Pubmat assignment
    if (createdKind === ISSUE_TASK) {
      const onlineCompanion: Task = {
        ...created,
        id: crypto.randomUUID(),
        title: withPubmatSuffix(formTitle),
        typeOfRelease: releaseFormatLabel(created),
        taskKind: ONLINE_TASK,
        mediumCanvaLink: MEDIUM_CANVA_LINK,
        isPendingConfirmation: false
      };
      nextTasks = [onlineCompanion, ...nextTasks];
    }

    commitTasks(() => nextTasks);

    // Push Notification — targeted only at the assigned account, kept short.
    const assigneeEmail = created.assigneeEmail;
    if (formArtist !== "Unassigned" && assigneeEmail) {
      handleAddNotification(
        "New Assignment",
        `You've been assigned '${formTitle}' (due ${formReleaseDate || "TBD"}). Check 'My Assignments'.`,
        "assignment",
        [assigneeEmail]
      );
    }

    // Reset Form
    setFormTitle("");
    setFormDocLink("");
    setFormWriter("");
    setFormWriteup("");
    setFormPubmatLink("");
    setShowTaskForm(false);
  };

  // Create Assignment Trigger
  const handleCreateAssignment = () => {
    if (!formTitle.trim()) return;
    executeCreateAssignment();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-brand-cream/40 flex flex-col items-center justify-center p-6 space-y-4 font-sans text-gray-800">
        <RefreshCw className="w-8 h-8 text-brand-maroon animate-spin" />
        <p className="font-display font-bold text-sm tracking-wide">
          MKuLayout loading...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginPage
        members={members}
        onLogin={handleLogin}
        speechEnabled={speechEnabled}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
      />
    );
  }

  const roleTabs = getTabsForRole();
  // The meeting record sits inside Section Matters, after the other desks.
  const sectionTabs = [...getSectionMatterTabs(), ...getSecMeetTabs()];

  // Both sidebar groups open a panel the same way, so speech and the mobile
  // sheet stay consistent whichever section a member came from.
  const openTab = (tab: { id: string; label: string }) => {
    setActiveTab(tab.id);
    setShowMobileSidebar(false);
    if (speechEnabled) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(`Opened ${tab.label}`));
    }
  };

  return (
    <div
      className="min-h-screen bg-[#faf9f6] dark:bg-neutral-950 grid-lines-bg flex flex-col md:flex-row text-neutral-900 dark:text-neutral-100 transition-colors"
      style={{ fontSize: `${fontSizeMultiplier}rem` }}
    >
      {/* --- DESKTOP LEFT SIDEBAR (Premium Maroon Gradient Design) --- */}
      <aside className="w-72 shrink-0 bg-neutral-950 text-white rounded-[28px] p-6 m-4 hidden md:flex flex-col justify-between border border-neutral-900 shadow-xl h-[calc(100vh-2rem)] sticky top-4 z-30">

        <div className="space-y-6 flex flex-col h-full overflow-hidden">
          {/* Logo Title Block */}
          <div className="flex items-center gap-3.5 pb-5 border-b border-neutral-900">
            <img
              src={mkuleImg}
              alt="MKule Logo"
              className="w-14 h-14 object-contain shrink-0 rounded-2xl p-1 bg-neutral-900 border border-neutral-800 shadow-md"
            />
            <div className="text-left min-w-0 flex flex-col justify-center">
              <h1 className="font-sans font-black text-lg tracking-tight text-white leading-tight">
                MKuLayout
              </h1>
            </div>
          </div>

          {/* Navigation Items (Concise & Elegant) */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-1">
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-3 block mb-2 font-sans">
              Workspace Desk
            </span>
            {roleTabs.map((tab) => (
              <DeskTabButton
                key={tab.id}
                tab={tab}
                variant="desktop"
                isActive={activeTab === tab.id}
                onSelect={() => openTab(tab)}
              />
            ))}

            {sectionTabs.length > 0 && (
              <>
                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-3 block mb-2 mt-5 font-sans">
                  Section Matters
                </span>
                {sectionTabs.map((tab) => (
                  <DeskTabButton
                    key={tab.id}
                    tab={tab}
                    variant="desktop"
                    isActive={activeTab === tab.id}
                    onSelect={() => openTab(tab)}
                  />
                ))}
              </>
            )}
          </div>
        </div>

        {/* User Signature badge at the bottom of the sidebar */}
        <div className="pt-4 border-t border-neutral-900 flex items-center gap-2.5 text-left mt-4 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-maroon to-brand-maroon-dark border border-red-500/20 flex items-center justify-center text-xs font-bold text-white uppercase font-sans shrink-0">
            {userName.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{userName}</p>
            <p className="text-[10px] text-neutral-400 truncate font-sans">{userRole}</p>
          </div>
          <button
            onClick={handleLogout}
            className="text-[10px] text-red-400 hover:text-red-300 font-bold font-sans uppercase bg-neutral-900 px-2.5 py-1 rounded-lg border border-neutral-800 shrink-0 cursor-pointer"
            title="Log out of session"
          >
            Logout
          </button>
        </div>
      </aside>

      {/* --- MOBILE RESPONSIVE TOP HEADER --- */}
      <header className="md:hidden flex justify-between items-center px-4 py-3 bg-neutral-950 text-white sticky top-0 z-40 shadow-md">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMobileSidebar(!showMobileSidebar)}
            className="p-1.5 hover:bg-neutral-900 rounded-lg text-white cursor-pointer"
            aria-label="Toggle mobile menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <img src={mkuleImg} alt="MKule Logo" className="w-7 h-7 object-contain shrink-0" />
          <span className="font-sans font-black text-sm text-white tracking-tight">MKuLayout</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleLogout}
            className="p-1.5 text-neutral-400 hover:text-red-400 rounded-lg cursor-pointer"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* --- MOBILE DROPDOWN NAVIGATION MENU --- */}
      <AnimatePresence>
        {showMobileSidebar && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowMobileSidebar(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 md:hidden"
            />
            {/* Mobile Dropdown from Top Header */}
            <motion.div
              initial={{ y: -30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -20, opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="fixed top-12 left-0 right-0 bg-neutral-950 text-white z-50 md:hidden border-b border-neutral-800 shadow-2xl p-4 max-h-[85vh] overflow-y-auto space-y-4"
            >
              <div className="flex justify-between items-center pb-3 border-b border-neutral-800">
                <div className="flex items-center gap-2">
                  <img src={mkuleImg} alt="MKule Logo" className="w-7 h-7 object-contain shrink-0" />
                  <span className="font-sans font-black text-sm text-white tracking-tight">MKuLayout</span>
                </div>
                <button
                  onClick={() => setShowMobileSidebar(false)}
                  className="p-1.5 hover:bg-neutral-900 rounded-lg text-neutral-400 hover:text-white"
                  aria-label="Close menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-1 block mb-1 font-sans">
                  Workspace Desk
                </span>
                {roleTabs.map((tab) => (
                  <DeskTabButton
                    key={tab.id}
                    tab={tab}
                    variant="mobile"
                    isActive={activeTab === tab.id}
                    onSelect={() => openTab(tab)}
                  />
                ))}

                {sectionTabs.length > 0 && (
                  <>
                    <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-1 block mb-1 mt-4 font-sans">
                      Section Matters
                    </span>
                    {sectionTabs.map((tab) => (
                      <DeskTabButton
                        key={tab.id}
                        tab={tab}
                        variant="mobile"
                        isActive={activeTab === tab.id}
                        onSelect={() => openTab(tab)}
                      />
                    ))}
                  </>
                )}
              </div>

              <div className="pt-3 border-t border-neutral-800 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-white">{userName}</p>
                  <p className="text-[10px] text-neutral-400 font-sans">{userRole}</p>
                </div>
                <button
                  onClick={() => {
                    setShowMobileSidebar(false);
                    handleLogout();
                  }}
                  className="px-3 py-1.5 bg-neutral-900 hover:bg-red-950 text-red-400 text-xs font-bold font-sans uppercase rounded-lg border border-neutral-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* --- RIGHT COLUMN CONTAINER (Jobie mockup style main hub) --- */}
      <div className="flex-1 flex flex-col min-w-0 md:h-screen md:overflow-y-auto p-2.5 sm:p-3 md:p-5 space-y-3 sm:space-y-3 md:space-y-4">

        {/* RIGHT TOP CONTROL BAR (Minimalist, Accessible) */}
        <div className="flex flex-col sm:flex-row items-center justify-between bg-white dark:bg-neutral-900 border border-neutral-150 dark:border-neutral-800 rounded-xl sm:rounded-2xl px-3 sm:px-5 py-2 sm:py-3 shadow-sm gap-2 sm:gap-3 shrink-0">

          {/* Left info status indicator */}
          <div className="flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
            <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-red-600 animate-pulse shrink-0" />
            <div className="text-left">
              <p className="text-[10px] sm:text-[11px] font-bold text-neutral-800 dark:text-neutral-100 uppercase tracking-wide font-mono">
                DESK ACTIVE CONSOLE
              </p>
            </div>
          </div>

          {/* Right actions: Theme toggle, Accessibility controls & Alerts dropdown */}
          <div className="flex items-center gap-1.5 sm:gap-3 w-full sm:w-auto justify-end">

            {(userRole === "Layout Staffer" || userRole === "Layout Probi" || userRole === "Layout Staff Member") && (
              <button
                type="button"
                onClick={() => setShowSecMeetMinutes(true)}
                className="px-2.5 py-1.5 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl text-neutral-600 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center gap-1.5 cursor-pointer text-xs font-semibold shadow-xs"
                title="View section meeting minutes"
                aria-label="SecMeet Minutes"
              >
                <FileText className="w-4 h-4 text-brand-maroon dark:text-brand-maroon-light" />
                <span className="hidden sm:inline font-mono text-[11px]">SecMeet Minutes</span>
              </button>
            )}

            {/* Shared tracker sheets (Editor & Deputy only) */}
            {(userRole === "Layout Editor" || userRole === "Layout Deputy") && (
              <>
                <a
                  href="https://docs.google.com/spreadsheets/d/1JxkhO7sUrQxG6-1ISIXFSudRTDhRIEBcCZEJXPZQxEA/edit?usp=sharing"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl text-neutral-600 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-neutral-50 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center gap-1.5 shadow-xs"
                  title="Open the Releases tracker spreadsheet"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline font-mono text-[11px] font-semibold">Releases Tracker</span>
                </a>
                <a
                  href="https://docs.google.com/spreadsheets/d/1k3utzr6pjtYUwaveVIVVOIbL85qI_7YamQ1V4E0tq9E/edit?usp=sharing"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl text-neutral-600 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-neutral-50 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center gap-1.5 shadow-xs"
                  title="Open the Master tracker spreadsheet"
                >
                  <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="hidden sm:inline font-mono text-[11px] font-semibold">Master Tracker</span>
                </a>
              </>
            )}

            {/* Live current date & time */}
            <div
              className="px-2.5 py-1.5 bg-neutral-50 dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 text-right shadow-xs select-none"
              title="Current date and time"
              aria-label={`Current date and time ${currentDateTime.toLocaleString()}`}
            >
              <p className="font-mono text-[11px] sm:text-xs font-bold text-neutral-800 dark:text-neutral-100 leading-tight tabular-nums">
                {currentDateTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </p>
              <p className="font-mono text-[9px] sm:text-[10px] text-neutral-500 dark:text-neutral-400 leading-tight">
                {currentDateTime.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
              </p>
            </div>

            {/* Direct Theme Toggle Button */}
            <button
              type="button"
              onClick={() => {
                const next = !darkMode;
                setDarkMode(next);
                if (speechEnabled) {
                  window.speechSynthesis.cancel();
                  const utterance = new SpeechSynthesisUtterance(`Switched to ${next ? "dark" : "light"} mode`);
                  window.speechSynthesis.speak(utterance);
                }
              }}
              className="px-2.5 py-1.5 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl text-neutral-600 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 transition-all flex items-center gap-1.5 cursor-pointer text-xs font-semibold shadow-xs"
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label="Toggle Light and Dark mode"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />}
              <span className="hidden sm:inline font-mono text-[11px]">{darkMode ? "Light" : "Dark"}</span>
            </button>

            {/* Realtime Alert Feed Bell dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  if (!showNotificationsDropdown && myNotifications.length > 0) {
                    try {
                      const merged = Array.from(new Set([
                        ...acknowledgedNotificationIds,
                        ...myNotifications.map((notification) => notification.id)
                      ]));
                      localStorage.setItem(acknowledgedNotificationStorageKey, JSON.stringify(merged));
                    } catch {
                      // Storage unavailable (private mode) — the blink just stays on.
                    }
                  }
                  setShowNotificationsDropdown(!showNotificationsDropdown);
                }}
                className="p-2 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl text-neutral-600 dark:text-neutral-200 hover:text-neutral-900 border border-neutral-200 dark:border-neutral-700 transition-all relative cursor-pointer shadow-xs"
                aria-label="Notification center"
              >
                <Bell className="w-4 h-4" />
                {liveAlertIds.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-red-600 rounded-full animate-ping" />
                )}
              </button>

              {showNotificationsDropdown && (
                <div
                  id="notifications-popup"
                  className="absolute right-0 mt-2 w-72 bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-neutral-100 dark:border-neutral-800 p-4 space-y-3 z-50 text-left text-xs"
                >
                  <div className="flex items-center justify-between border-b pb-1.5 border-neutral-100 dark:border-neutral-800">
                    <h3 className="font-bold text-neutral-900 dark:text-neutral-100 font-display">Notifications</h3>
                    <button
                      onClick={async () => {
                        const visibleIds = new Set(myNotifications.map((notification) => notification.id));
                        const clearedIds = new Set([...locallyClearedNotificationIds, ...visibleIds]);
                        localStorage.setItem(clearedNotificationStorageKey, JSON.stringify([...clearedIds]));
                        setNotifications((prev) => prev.map((notification) => {
                          if (!visibleIds.has(notification.id)) return notification;
                          const readBy = notification.readBy || [];
                          return readBy.some((email) => email.toLowerCase() === userEmail.toLowerCase())
                            ? notification
                            : { ...notification, readBy: [...readBy, userEmail] };
                        }));
                        await Promise.all(myNotifications.map((notification) => markNotificationRead(notification.id, userEmail)));
                      }}
                      className="text-[10px] text-red-700 dark:text-red-400 hover:underline font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {myNotifications.length === 0 ? (
                      <p className="text-neutral-400 dark:text-neutral-500 py-4 text-center">No recent alerts.</p>
                    ) : (
                      myNotifications.slice(0, 4).map((n) => (
                        <div key={n.id} className="p-2 bg-neutral-50 dark:bg-neutral-800 rounded-xl border border-neutral-100 dark:border-neutral-700">
                          <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">{n.title}</h4>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-normal">{n.message}</p>
                          <span className="text-[8px] text-neutral-400 block mt-1 font-mono">
                            {new Date(n.timestamp).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

          </div>

        </div>

        {showSecMeetMinutes && (
          <SecMeetMinutesModal meetings={secMeets} onClose={() => setShowSecMeetMinutes(false)} />
        )}

        {/* Tab Render panel (Curved, spacious container block) */}
        <main className="flex-grow flex flex-col">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="flex-grow flex flex-col"
            >
            {activeTab === "dashboard" && (
              <DashboardOverview
                tasks={tasks}
                members={members}
                events={events}
                announcements={announcements}
                speechEnabled={speechEnabled}
                onNavigate={setActiveTab}
                onOpenTaskDetails={setSelectedTask}
                onAddTask={() => {
                  setTaskFormOrigin("general");
                  setShowTaskForm(true);
                }}
                onAssignArtist={(name) => {
                  setFormArtist(name);
                  setTaskFormOrigin("general");
                  setShowTaskForm(true);
                }}
                currentUserName={userName}
                currentUserEmail={userEmail}
                currentUserRole={userRole}
                onUpdateEvents={handleUpdateEvents}
                polls={polls}
                onUpdatePolls={handleUpdatePolls}
                onUpdateAnnouncements={(newAnnouncements) => {
                  setAnnouncements(newAnnouncements);
                  pushStateToBackend({ announcements: newAnnouncements });
                }}
              />
            )}

            {activeTab === "my-assignments" && (
              <LayoutStaffDashboard
                tasks={tasks}
                currentUserEmail={userEmail}
                currentUserName={userName}
                speechEnabled={speechEnabled}
                onUpdateTask={(updatedTask) => {
                  const updatedList = tasks.map(t => t.id === updatedTask.id ? updatedTask : t);
                  handleUpdateTasks(updatedList);
                }}
                onAddComment={handleAddCommentSimple}
                onUpdateComment={handleUpdateComment}
                onRemoveComment={handleRemoveComment}
                comments={comments}
                onAddNotification={handleAddNotification}
              />
            )}

            {activeTab === "review-submissions" && (
              <EicDashboard
                tasks={tasks}
                speechEnabled={speechEnabled}
                onUpdateTask={(updatedTask) => {
                  const updatedList = tasks.map(t => t.id === updatedTask.id ? updatedTask : t);
                  handleUpdateTasks(updatedList);
                }}
                onAddComment={handleAddCommentSimple}
                comments={comments}
                onAddNotification={handleAddNotification}
                currentUserRole={userRole}
                currentUserName={userName}
                currentUserEmail={userEmail}
                onOpenTaskDetails={setSelectedTask}
              />
            )}

            {activeTab === "issue-publication" && userRole === "Layout Editor" && (
              <div className="bg-white dark:bg-neutral-900 rounded-[28px] p-3 sm:p-4 md:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-neutral-100 dark:border-neutral-800">
                  <div>
                    <h3 className="font-sans font-black text-neutral-900 dark:text-neutral-100 text-base sm:text-lg flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-brand-maroon" />
                      Issue Pages
                    </h3>
                    <p className="text-[10px] sm:text-xs text-neutral-500 dark:text-neutral-400">
                      Manual publication planning sheet for issue assignment and tracking.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={addIssueSheet}
                      className="px-3 py-1.5 bg-neutral-900 hover:bg-neutral-700 text-white text-[10px] sm:text-xs font-bold rounded-xl cursor-pointer"
                    >
                      + Add Another Sheet
                    </button>
                    <button
                      type="button"
                      onClick={addIssueRow}
                      className="px-3 py-1.5 bg-brand-maroon hover:bg-brand-maroon-dark text-white text-[10px] sm:text-xs font-bold rounded-xl cursor-pointer"
                    >
                      + Add Row
                    </button>
                  </div>
                </div>

                <div className="bg-neutral-50 dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {issueSheets.map((sheet) => (
                      <div key={sheet.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCurrentIssueSheetId(sheet.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                            sheet.id === currentIssueSheetId
                              ? "bg-brand-maroon text-white border-brand-maroon"
                              : "bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          }`}
                        >
                          {sheet.title}
                        </button>
                        {issueSheets.length > 1 && (
                          <button
                            type="button"
                            onClick={() => deleteIssueSheet(sheet.id)}
                            className="w-5 h-5 rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-200 hover:bg-red-100 dark:hover:bg-red-900/40 hover:text-red-600 text-[10px] font-bold cursor-pointer"
                            aria-label={`Delete sheet ${sheet.title}`}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-500 dark:text-neutral-400 mb-1">
                    Sheet title
                  </label>
                  <input
                    type="text"
                    value={issueSheetTitle}
                    onChange={(e) => updateIssueSheets((prev) => prev.map((sheet) => (
                      sheet.id === currentIssueSheetId ? { ...sheet, title: e.target.value } : sheet
                    )))}
                    className="w-full px-3 py-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs outline-none"
                  />
                </div>

                <div className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800">
                  <div className="min-w-[920px]">
                    <div className="grid grid-cols-[0.8fr_1.6fr_2.3fr_1.3fr_1.1fr_1.1fr_1.1fr_1.1fr] bg-brand-maroon text-white text-[10px] font-black uppercase tracking-[0.12em]">
                      <div className="px-2 py-2 border-r border-red-900/60">Page</div>
                      <div className="px-2 py-2 border-r border-red-900/60">Section or Content</div>
                      <div className="px-2 py-2 border-r border-red-900/60">Title or Summary</div>
                      <div className="px-2 py-2 border-r border-red-900/60">Writer</div>
                      <div className="px-2 py-2 border-r border-red-900/60">Graphics</div>
                      <div className="px-2 py-2 border-r border-red-900/60">Layout</div>
                      <div className="px-2 py-2 border-r border-red-900/60">Online</div>
                      <div className="px-2 py-2 text-center">Progress</div>
                    </div>

                    {issueRows.length === 0 ? (
                      <div className="p-5 text-center text-[11px] text-neutral-400 dark:text-neutral-500 bg-white dark:bg-neutral-900">
                        No publication rows yet.
                      </div>
                    ) : (
                      issueRows.map((row) => (
                        <div key={row.id} className="grid grid-cols-[0.8fr_1.6fr_2.3fr_1.3fr_1.1fr_1.1fr_1.1fr_1.1fr] border-b last:border-b-0 border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-[11px]">
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.page || "—"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.section || "—"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.title || "—"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.writer || "—"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.graphics || "—"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.layout || "—"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openIssueRowEditor(row)}
                            className="w-full px-2 py-2 border-r border-neutral-200 dark:border-neutral-700 bg-transparent text-left font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800"
                          >
                            {row.online || "—"}
                          </button>
                          <div className="flex items-center justify-between gap-1 px-1 py-1">
                            <span className="px-1.5 py-1 rounded-md bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">
                              {row.progress || "Pending"}
                            </span>
                            {confirmDeleteRowId === row.id ? (
                              <span className="flex items-center gap-1 ml-1">
                                <span className="text-[9px] font-bold text-red-600 dark:text-red-400 whitespace-nowrap">Are you sure?</span>
                                <button
                                  type="button"
                                  onClick={() => { deleteIssueRow(row.id); setConfirmDeleteRowId(null); }}
                                  className="px-1.5 py-0.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[10px] font-bold cursor-pointer"
                                  title="Confirm remove row"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRowId(null)}
                                  className="px-1.5 py-0.5 rounded-md bg-neutral-200 dark:bg-neutral-700 hover:bg-neutral-300 dark:hover:bg-neutral-600 text-neutral-700 dark:text-neutral-200 text-[10px] font-bold cursor-pointer"
                                  title="Cancel"
                                >
                                  No
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRowId(row.id)}
                                className="text-neutral-400 hover:text-red-600 text-xs cursor-pointer ml-1"
                                title="Remove row"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-neutral-50 dark:bg-neutral-800 rounded-2xl border border-neutral-200 dark:border-neutral-700 p-3 space-y-3">
                  <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 pb-2">
                    <div>
                      <h4 className="font-sans font-black text-neutral-900 dark:text-neutral-100 text-sm">Issue Tasks</h4>
                      <p className="text-[10px] text-neutral-500 dark:text-neutral-400">Issue-only tasks that are dispatched from the publication planner and assigned to the layout team.</p>
                    </div>
                    <span className="text-[10px] font-bold bg-brand-maroon/10 text-brand-maroon dark:text-brand-maroon-light px-2 py-1 rounded-full">
                      {issueTaskCards.length} task{issueTaskCards.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {issueTaskCards.length === 0 ? (
                    <div className="p-5 text-center text-[11px] text-neutral-400 dark:text-neutral-500 bg-white dark:bg-neutral-900 rounded-xl border border-dashed border-neutral-200 dark:border-neutral-700">
                      No issue tasks yet. Save or dispatch a publication task to see it here.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                      {issueTaskCards.map((task) => {
                        const isDone = isCompletedTask(task);
                        const shownPriority = effectiveTaskPriority(task);
                        return (
                        <div
                          key={task.id}
                          className={`rounded-xl sm:rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-4 text-left transition-all border ${
                            isDone
                              ? "opacity-55 bg-neutral-50 dark:bg-neutral-900/50 border-neutral-200 dark:border-neutral-800 hover:opacity-90"
                              : "bg-white dark:bg-neutral-900 hover:shadow-md border-neutral-200 dark:border-neutral-700"
                          }`}
                        >
                          <div className="space-y-2 sm:space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                <span className="text-[9px] sm:text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-brand-maroon/5 dark:bg-brand-maroon/20 text-brand-maroon dark:text-brand-maroon-light border border-brand-maroon/10 dark:border-brand-maroon/30">
                                  {releaseFormatLabel(task)}
                                </span>
                                {task.sourceSheetTitle && (
                                  <span className="text-[9px] sm:text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800">
                                    {task.sourceSheetTitle}
                                  </span>
                                )}
                              </div>
                              {!isDone && (
                              <span className={`text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded ${
                                shownPriority === "Urgent" ? "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800" :
                                shownPriority === "High" ? "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800" :
                                shownPriority === "Medium" ? "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800" :
                                "bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-neutral-300 border border-gray-200 dark:border-neutral-700"
                              }`}>
                                {shownPriority} Priority
                              </span>
                              )}
                            </div>

                            <div>
                              <h4
                                className="font-bold text-gray-950 dark:text-neutral-100 text-xs sm:text-sm leading-snug hover:text-brand-maroon dark:hover:text-red-400 cursor-pointer transition-all"
                                onClick={() => setSelectedTask(task)}
                              >
                                {task.title}
                              </h4>
                            </div>

                            {task.canvaLink && (
                              <div className="bg-cyan-50/60 dark:bg-cyan-950/40 border border-cyan-100 dark:border-cyan-800 p-1.5 sm:p-2 rounded-lg sm:rounded-xl flex items-center justify-between gap-2 text-[10px]">
                                <span className="text-cyan-800 dark:text-cyan-300 font-medium truncate block flex-1 font-mono text-[9px] sm:text-[10px]">
                                  {task.canvaLink}
                                </span>
                                <a
                                  href={task.canvaLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-0.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg text-[8px] sm:text-[9px] flex items-center gap-0.5 shrink-0"
                                >
                                  Canva <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 pt-1.5 sm:pt-2 border-t border-gray-100 dark:border-neutral-800 text-[11px] sm:text-xs">
                              <div>
                                <span className="text-[9px] sm:text-[10px] text-gray-400 dark:text-neutral-400 uppercase font-semibold block">Writer</span>
                                <span className="font-bold text-gray-700 dark:text-neutral-200 truncate block">{task.writer || "Unspecified"}</span>
                              </div>
                              <div>
                                <span className="text-[9px] sm:text-[10px] text-gray-400 dark:text-neutral-400 uppercase font-semibold block">Layout Artist</span>
                                <span className="font-bold text-gray-700 dark:text-neutral-200 truncate block flex items-center gap-1">
                                  <User className="w-3 h-3 text-brand-maroon dark:text-brand-maroon-light shrink-0" />
                                  <span className="truncate">{task.illusLayout || "Unassigned"}</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 sm:pt-3 border-t border-gray-100 dark:border-neutral-800 flex items-center justify-between gap-2 sm:gap-3 text-xs">
                            <div>
                              <span className="text-[8px] sm:text-[9px] text-gray-400 dark:text-neutral-400 font-semibold uppercase block mb-0.5 sm:mb-1">Update Status</span>
                              <select
                                value={task.progress}
                                onChange={(e) => handleUpdateTasks(tasks.map(t => t.id === task.id ? { ...t, progress: e.target.value as Task["progress"], lastUpdated: new Date().toISOString() } : t))}
                                className="px-2 sm:px-2.5 py-1 border border-gray-200 dark:border-neutral-700 rounded-lg text-[11px] sm:text-xs outline-none cursor-pointer bg-white dark:bg-neutral-800 text-gray-700 dark:text-neutral-200 focus:ring-2 focus:ring-brand-maroon"
                              >
                                <option value="Not Started">Not Started</option>
                                <option value="Assigned">Assigned</option>
                                <option value="In Progress">In Progress</option>
                                <option value="For Review">For Review</option>
                                <option value="Revision Needed">Revision Needed</option>
                                <option value="Completed">Completed</option>
                              </select>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedTask(task)}
                              className="px-2.5 sm:px-3 py-1 sm:py-1.5 bg-neutral-50 dark:bg-neutral-800 hover:bg-brand-maroon dark:hover:bg-brand-maroon text-brand-maroon dark:text-brand-maroon-light hover:text-white dark:hover:text-white border border-brand-maroon/20 dark:border-neutral-700 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer"
                            >
                              Workspace <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                            </button>
                            {userRole === "Layout Editor" && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.confirm(`Cancel issue task '${task.title}'?`)) cancelIssueTask(task);
                                  }}
                                  className="p-1.5 text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40 rounded-lg cursor-pointer"
                                  aria-label={`Cancel issue task ${task.title}`}
                                  title="Cancel task"
                                >
                                  <Ban className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.confirm(`Remove issue task '${task.title}'? Its layout assignment will be cleared.`)) removeIssueTask(task);
                                  }}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 rounded-lg cursor-pointer"
                                  aria-label={`Remove issue task ${task.title}`}
                                  title="Remove task"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "online-pubmat" && (
              <AssignmentsList
                tasks={tasks}
                members={members}
                speechEnabled={speechEnabled}
                currentUserRole={userRole}
                onUpdateTasks={handleUpdateTasks}
                onOpenTaskDetails={setSelectedTask}
                onAddNotification={handleAddNotification}
                onAddTask={() => {
                  setFormReleaseType("Online Article");
                  setTaskFormOrigin("online-pubmat");
                  setShowTaskForm(true);
                }}
              />
            )}

            {activeTab === "issue-assessment" && (
              <IssueAssessment
                assessments={issueAssessments}
                members={members}
                currentUserEmail={userEmail}
                currentUserRole={userRole}
                onSubmit={handleSubmitIssueAssessment}
                onReply={handleIssueAssessmentReply}
              />
            )}

            {activeTab === "indesign-guidelines" && (
              <GuidelinesDesk
                title="MKule InDesign Guidelines"
                icon={Monitor}
                sections={GUIDELINE_SECTIONS}
                showPictures={false}
                footerLink={{ label: "MKule Issue Template in Drive", href: ISSUE_TEMPLATE_LINK }}
              />
            )}

            {activeTab === "online-layout-guidelines" && (
              <GuidelinesDesk
                title="Online Layout Guidelines"
                icon={Globe}
                sections={ONLINE_LAYOUT_SECTIONS}
                showPictures={false}
              />
            )}

            {activeTab === "sec-meets" && (
              <SecMeets
                meetings={secMeets}
                progress={secMeetProgress}
                members={members}
                currentUserEmail={userEmail}
                currentUserName={userName}
                currentUserRole={userRole}
                onChanged={() => { void reloadSecMeets(); }}
              />
            )}

            {activeTab === "shortcuts" && (
              <QuickAccessHub
                speechEnabled={speechEnabled}
                currentUserRole={userRole}
              />
            )}

            {activeTab === "calendar" && (
              <CalendarView
                events={events}
                tasks={tasks}
                speechEnabled={speechEnabled}
                currentUserRole={userRole}
                onUpdateEvents={handleUpdateEvents}
              />
            )}

            {activeTab === "polls" && (
              <MeetingPolls
                polls={polls}
                members={members}
                speechEnabled={speechEnabled}
                currentUserEmail={userEmail}
                currentUserRole={userRole}
                onUpdatePolls={handleUpdatePolls}
              />
            )}

            {activeTab === "directory" && (
              <TeamDirectory
                members={members}
                speechEnabled={speechEnabled}
                currentUserRole={userRole}
                currentUserEmail={userEmail}
                currentUserName={userName}
                tasks={tasks}
                memberLogins={memberLogins}
                onUpdateMembers={handleUpdateMembers}
                probiTracker={probiTracker}
                onMarkOpinionArticleDone={handleMarkOpinionArticleDone}
                onUpdateProbiCongratsMessage={handleUpdateProbiCongratsMessage}
              />
            )}

            {activeTab === "settings" && (
              <ProfileSettings
                currentUserRole={userRole}
                currentUserName={userName}
                currentUserEmail={userEmail}
                members={members}
                tasks={tasks}
                probiTracker={probiTracker}
                onSubmitOpinionArticle={handleSubmitOpinionArticle}
                speechEnabled={speechEnabled}
                setSpeechEnabled={setSpeechEnabled}
                fontSizeMultiplier={fontSizeMultiplier}
                setFontSizeMultiplier={setFontSizeMultiplier}
                highContrast={highContrast}
                setHighContrast={setHighContrast}
                darkMode={darkMode}
                setDarkMode={setDarkMode}
                accentTheme={accentTheme}
                setAccentTheme={applyAccentTheme}
                dyslexicFont={dyslexicFont}
                setDyslexicFont={setDyslexicFont}
                onLogout={handleLogout}
              />
            )}

            {activeTab === "canva-directory" && (
              <CanvaDirectory currentUserRole={userRole} />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

    </div>

    {editingIssueRowId && issueRowDraft && (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl w-full max-w-2xl p-5 shadow-2xl border border-neutral-200 dark:border-neutral-700 text-left animate-fade-in">
          <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 pb-3 mb-4">
            <div>
              <h3 className="font-display font-black text-neutral-900 dark:text-neutral-100 text-base">Edit Issue Row</h3>
              <p className="text-[10px] text-neutral-500 dark:text-neutral-400">The saved row updates the issue task pipeline and workload tracker when marked completed.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingIssueRowId(null);
                setIssueRowDraft(null);
              }}
              className="p-1.5 rounded-full text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Page</label>
              <input value={issueRowDraft.page || ""} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, page: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none" />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Section</label>
              <select value={issueRowDraft.section || "Front"} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, section: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none">
                <option value="Front">Front</option>
                <option value="News">News</option>
                <option value="Features">Features</option>
                <option value="Cult">Cult</option>
                <option value="Opinion">Opinion</option>
                <option value="Editorial">Editorial</option>
                <option value="MM">MM</option>
                <option value="Graphics">Graphics</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Title or summary</label>
              <input value={issueRowDraft.title || ""} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, title: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none" />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Writer</label>
              <input value={issueRowDraft.writer || ""} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, writer: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none" />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Graphics</label>
              <input value={issueRowDraft.graphics || ""} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, graphics: e.target.value })} placeholder="e.g. illustrator or graphic artist name" className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none" />
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Layout</label>
              <select value={issueRowDraft.layout || ""} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, layout: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none">
                <option value="">-</option>
                {allLayoutMemberFirstNames.map((name) => (<option key={name} value={name}>{name}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Online</label>
              <select value={issueRowDraft.online || ""} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, online: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none">
                <option value="">-</option>
                {allLayoutMemberFirstNames.map((name) => (<option key={name} value={name}>{name}</option>))}
              </select>
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">Progress</label>
              <select value={issueRowDraft.progress || "Pending"} onChange={(e) => setIssueRowDraft({ ...issueRowDraft, progress: e.target.value })} className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none">
                <option value="Pending">Pending</option>
                <option value="In Progress">In Progress</option>
                <option value="For Review">For Review</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="block text-neutral-600 dark:text-neutral-300 font-semibold mb-1">ArtX Document Link</label>
              <input
                type="url"
                value={issueRowDraft.draftLink || ""}
                onChange={(e) => setIssueRowDraft({ ...issueRowDraft, draftLink: e.target.value })}
                placeholder="https://docs.google.com/document/..."
                className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl bg-neutral-50 dark:bg-neutral-800 outline-none font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 mt-5">
            <button type="button" onClick={() => { setEditingIssueRowId(null); setIssueRowDraft(null); }} className="px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 font-semibold cursor-pointer">Cancel</button>
            <button type="button" onClick={saveIssueRowEditor} className="px-3 py-2 rounded-xl bg-brand-maroon text-white font-bold cursor-pointer">Save Row</button>
          </div>
        </div>
      </div>
    )}

    {/* --- MODAL A: ADD NEW TASK ASSIGNMENT --- */}
    {showTaskForm && (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-neutral-100 dark:border-neutral-800 text-left animate-fade-in text-xs space-y-4 max-h-[90vh] overflow-y-auto">
          
          <div className="flex items-center justify-between border-b border-gray-100 dark:border-neutral-800 pb-2.5">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-brand-maroon/10 text-brand-maroon dark:text-brand-maroon-light rounded-lg">
                <Plus className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display font-black text-neutral-950 dark:text-neutral-100 text-sm flex items-center gap-1.5">
                  {taskFormOrigin === "online-pubmat" ? "Assign Online Pubmat Task" : "Assign Design Task"}
                </h3>
                {taskFormOrigin === "online-pubmat" && (
                  <span className="text-[10px] text-brand-maroon dark:text-brand-maroon-light font-semibold">
                    Online Pubmat Workflow
                  </span>
                )}
              </div>
            </div>
            <button 
              onClick={() => {
                setShowTaskForm(false);
                setTaskFormOrigin("general");
              }}
              className="p-1 bg-neutral-50 dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-750 rounded-full text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3.5">
            {/* 2. Layout Title / Keyword */}
            <div>
              <label className="text-neutral-700 dark:text-neutral-300 font-bold block mb-1">Layout Title / Keyword</label>
              <input
                type="text"
                placeholder="e.g. Faura Hall Enrollment Photo Essay"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-1 focus:ring-red-600 outline-none bg-white dark:bg-neutral-800 text-gray-900 dark:text-neutral-100"
              />
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 block mt-0.5 font-medium">
                ✓ Keep the document title clear and easy to identify for the assigned staffer.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-neutral-600 font-semibold block mb-1">Release Format</label>
                <select
                  value={formReleaseType}
                  onChange={(e) => setFormReleaseType(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-neutral-50 outline-none cursor-pointer"
                >
                  <option value="Online Article">Online Article</option>
                  <option value="Issue Article">Issue Article</option>
                </select>
              </div>

              <div>
                <label className="text-neutral-600 font-semibold block mb-1">Content Category / Section</label>
                <select
                  value={formContentType}
                  onChange={(e) => setFormContentType(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-neutral-50 outline-none cursor-pointer"
                >
                  {getPubmatCanvaTemplates().map((template) => (
                    <option key={template.id} value={template.name}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-neutral-600 font-semibold block mb-1">Article Writer</label>
                <input
                  type="text"
                  placeholder="e.g. Moy, Bryle"
                  value={formWriter}
                  onChange={(e) => setFormWriter(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:ring-1 focus:ring-red-600 outline-none"
                />
              </div>

              <div>
                <label className="text-neutral-600 font-semibold block mb-1">Assign Layout Artist</label>
                <select
                  value={resolvedFormArtist}
                  onChange={(e) => setFormArtist(e.target.value)}
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-neutral-50 outline-none cursor-pointer text-xs font-medium"
                >
                  <option value="Unassigned">Unassigned / Open</option>
                  {layoutArtistOptions.map((option) => (
                    <option key={option.email || option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-neutral-600 dark:text-neutral-300 font-semibold block mb-1 flex items-center justify-between">
                  <span>Release Target Date</span>
                  {formReleaseDate && (
                    <span className="text-[10px] font-mono text-brand-maroon dark:text-brand-maroon-light font-bold truncate max-w-[120px]">
                      {formReleaseDate}
                    </span>
                  )}
                </label>
                <input
                  type="date"
                  min={todayISO}
                  value={toISOFormatDate(formReleaseDate)}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && val < todayISO) return;
                    if (val) {
                      const parts = val.split("-");
                      if (parts.length === 3) {
                        const dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                        const formatted = dateObj.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }).toUpperCase();
                        setFormReleaseDate(formatted);
                        setFormPriority(computePriorityFromDate(val));
                      }
                    } else {
                      setFormReleaseDate("");
                      setFormPriority("Medium");
                    }
                  }}
                  className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:ring-1 focus:ring-red-600 outline-none font-sans text-xs bg-neutral-50 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-neutral-600 font-semibold block mb-1 flex items-center justify-between">
                  <span>Priority</span>
                  <span className="text-[9px] font-bold text-brand-maroon dark:text-brand-maroon-light">Auto from target date</span>
                </label>
                <select
                  value={formPriority}
                  disabled
                  title="Priority is set automatically from the Release Target Date"
                  className="w-full px-2.5 py-2 border border-neutral-200 rounded-xl bg-neutral-100 dark:bg-neutral-800 outline-none cursor-not-allowed opacity-80"
                >
                  <option value="Low">Low (&gt;5 days)</option>
                  <option value="Medium">Medium (3-5 days)</option>
                  <option value="High">High (1-2 days)</option>
                  <option value="Urgent">Urgent (Same-day)</option>
                </select>
              </div>
            </div>

            <div className="bg-brand-cream/35 dark:bg-neutral-800/60 p-3 rounded-2xl border border-brand-maroon/20 dark:border-brand-maroon/30 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-gray-900 dark:text-neutral-100 font-bold flex items-center gap-1.5 text-xs">
                  <FileText className="w-4 h-4 text-brand-maroon dark:text-brand-maroon-light" />
                  <span>Document Link (ArtX / Writeup)</span>
                </label>
              </div>

              <input
                type="text"
                placeholder="Paste document or reference link"
                value={formDocLink}
                onChange={(e) => setFormDocLink(e.target.value)}
                className="w-full pl-3 pr-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-brand-maroon outline-none font-mono text-[11px] bg-white dark:bg-neutral-850 text-gray-900 dark:text-neutral-100 placeholder-gray-400 dark:placeholder-neutral-500 shadow-xs"
              />

              <p className="text-[10px] text-gray-500 dark:text-neutral-400 font-medium">
                Paste any shared document or reference link to keep the assignment organized.
              </p>
            </div>

            <div>
              <label className="text-neutral-600 font-semibold block mb-1">Graphics/Illustration Link (Optional)</label>
              <input
                type="text"
                placeholder="e.g. shared folder or reference link"
                value={formPubmatLink}
                onChange={(e) => setFormPubmatLink(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-200 rounded-xl focus:ring-1 focus:ring-red-600 outline-none font-mono"
              />
            </div>
          </div>

          <button
            onClick={handleCreateAssignment}
            className="w-full py-2.5 bg-gradient-to-r from-brand-maroon to-brand-maroon-dark hover:opacity-95 text-white font-bold rounded-xl cursor-pointer transition-all shadow-[var(--brand-shadow-med)]"
          >
            Issue Layout Assignment Card
          </button>
        </div>
      </div>
    )}

    {/* --- MODAL B: DETAILED CARD WORKSPACE --- */}
    {selectedTask && (
      <TaskDetailsModal
        task={selectedTask}
        members={members}
        comments={comments}
        speechEnabled={speechEnabled}
        currentUserEmail={userEmail}
        currentUserName={userName}
        currentUserRole={userRole}
        onClose={() => setSelectedTask(null)}
        onDeleteTask={(taskToDelete) => {
          if (isPrintTask(taskToDelete)) {
            removeIssueTask(taskToDelete);
          } else {
            commitTasks((prev) => prev.filter((t) => t.id !== taskToDelete.id));
          }
          setSelectedTask(null);
        }}
        onUpdateComment={handleUpdateComment}
        onRemoveComment={handleRemoveComment}
        onUpdateTask={(updatedTask) => {
          setSelectedTask(updatedTask);
          handleUpdateTasks(applyTaskEditToPair(tasksRef.current, updatedTask));
        }}
        onAddComment={handleAddComment}
        onTriggerCritiqueTab={handleTriggerCritiqueTab}
      />
    )}

  </div>
  );
}
