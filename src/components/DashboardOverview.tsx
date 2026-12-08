import React, { useState, useEffect } from "react";
import { 
  Plus, Calendar as CalendarIcon, RefreshCw, CheckCircle, 
  Clock, Flame, Users, BookOpen, BellRing, CheckSquare, Sparkles,
  ArrowRight, Award, Trophy, GraduationCap, ChevronRight, FileText, Vote,
  Folder, ExternalLink, Trash2, X, BarChart3, Filter,
  CheckCircle2, Download, FileSpreadsheet
} from "lucide-react";
import { Task, TeamMember, CalendarEvent, Poll } from "../types";
import { getPreferredFirstName, isUserAssignedToTask, OFFICIAL_MEMBERS_MAP } from "../lib/memberUtils";
import { isOnlineTask, isPrintTask, releaseFormatLabel } from "../lib/taskRelease";
import { byReleaseDateDesc, effectiveTaskPriority, isPastDue, releaseDateLabel, releaseDateTimestamp } from "../lib/taskDate";
import { createPoll, updatePollOptionVotes, deletePoll, createAnnouncement, deleteAnnouncement } from "../lib/supabase";
import CalendarView from "./CalendarView";
import MeetingPolls from "./MeetingPolls";
import AvailableTodayCard from "./AvailableTodayCard";
import IssueCoverCarousel from "./IssueCoverCarousel";

const CURRENT_MONTH = new Date().toLocaleString("en-US", { month: "long" });
const STAFF_STATS_MONTHS = ["July", "August", "September", "October", "November", "December", "January"];

const CATEGORIES = [
  "News", "Features", "Opinion", "Culture", "Editorial", "Front", "MM", "Graphics"
];

// A task counts only toward the editorial section it actually belongs to.
// Anything that names no listed section (logo, cover photo, misc art, etc.)
// falls into Graphics — the catch-all for non-section artwork.
const CATEGORY_TOKENS: Record<string, string[]> = {
  News: ["news"],
  Features: ["feat", "feats", "feature", "features"],
  Opinion: ["opinion"],
  Culture: ["cult", "culture"],
  Editorial: ["editorial"],
  Front: ["front"],
  MM: ["mm"],
  Graphics: ["graphics", "graphic"],
};

function resolveEditorialCategory(typeOfContent?: string): string {
  const tokens = (typeOfContent || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const token of tokens) {
    for (const [category, aliases] of Object.entries(CATEGORY_TOKENS)) {
      if (aliases.includes(token)) return category;
    }
  }
  return "Graphics";
}

interface DashboardOverviewProps {
  tasks: Task[];
  members: TeamMember[];
  events: CalendarEvent[];
  announcements: { id: string; title: string; content: string; date: string; author: string }[];
  speechEnabled: boolean;
  onNavigate: (tab: string) => void;
  onOpenTaskDetails?: (task: Task) => void;
  onAddTask: () => void;
  onAssignArtist?: (name: string) => void;
  currentUserName?: string;
  currentUserEmail?: string;
  currentUserRole?: string;
  onUpdateEvents: (events: CalendarEvent[]) => void;
  polls: Poll[];
  onUpdatePolls: (polls: Poll[]) => void;
  onUpdateAnnouncements?: (announcements: any[]) => void;
}

export default function DashboardOverview({
  tasks,
  members,
  events,
  announcements,
  speechEnabled,
  onNavigate,
  onOpenTaskDetails,
  onAddTask,
  onAssignArtist,
  currentUserName = "Rodriguez, Christian",
  currentUserEmail = "ctrodriguez2@up.edu.ph",
  currentUserRole = "Layout Editor",
  onUpdateEvents,
  polls,
  onUpdatePolls,
  onUpdateAnnouncements,
}: DashboardOverviewProps) {

  const [overviewTab, setOverviewTab] = useState<"desk" | "calendar" | "polls">("desk");
  const isEditorOrDeputy = currentUserRole === "Layout Editor" || currentUserRole === "Layout Deputy" || currentUserRole === "Online Layout Head";
  const isStaffOrProbi = currentUserRole === "Layout Staffer" || currentUserRole === "Layout Probi" || currentUserRole === "Layout Staff Member";

  // Workload Tracker period & filter state (for Editor & Deputy)
  const [workloadPeriod, setWorkloadPeriod] = useState<"month" | "semester">("semester");
  const [selectedMonth, setSelectedMonth] = useState<string>(CURRENT_MONTH);
  // Bar drill-down: completed tasks of the clicked staffer
  const [workloadDetail, setWorkloadDetail] = useState<{ fullName: string; tasks: Task[] } | null>(null);

  // Staffer & Probi Personal Task Stats & Category period
  const [staffStatsPeriod, setStaffStatsPeriod] = useState<"semester" | "month">("semester");
  const [staffStatsMonth, setStaffStatsMonth] = useState<string>(CURRENT_MONTH);

  // Completed/Published metric drill-down
  const [showCompletedModal, setShowCompletedModal] = useState(false);

  // Active tasks metric drill-down
  const [showActiveModal, setShowActiveModal] = useState(false);

  // Announcement state
  const [showAddAnnouncement, setShowAddAnnouncement] = useState(false);
  const [newAnnTitle, setNewAnnTitle] = useState("");
  const [newAnnContent, setNewAnnContent] = useState("");

  const getFirstName = (name: string) => {
    if (!name) return "User";
    if (name.includes(",")) {
      const parts = name.split(",");
      if (parts[1]) {
        const firstNamePart = parts[1].trim().split(" ")[0];
        if (firstNamePart) return firstNamePart;
      }
    }
    return name.trim().split(" ")[0] || name;
  };

  const speakText = (text: string) => {
    if (!speechEnabled) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.1;
    window.speechSynthesis.speak(utterance);
  };

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAnnTitle.trim() || !newAnnContent.trim()) return;

    const created = await createAnnouncement({
      title: newAnnTitle.trim(),
      content: newAnnContent.trim(),
      date: new Date().toISOString().split("T")[0],
      author: `${currentUserName} (${currentUserRole})`
    });

    if (created && onUpdateAnnouncements) {
      onUpdateAnnouncements([created, ...announcements]);
    }
    setNewAnnTitle("");
    setNewAnnContent("");
    setShowAddAnnouncement(false);
    speakText("Announcement posted across all members.");
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (window.confirm("Remove this announcement for all members?")) {
      await deleteAnnouncement(id);
      if (onUpdateAnnouncements) {
        onUpdateAnnouncements(announcements.filter(a => a.id !== id));
      }
      speakText("Announcement removed.");
    }
  };

  // Find tasks assigned specifically to this layout staff member using the same
  // official email/name matching logic as the rest of the app.
  const staffAssignedTasks = tasks.filter(t =>
    !t.isPendingConfirmation && isUserAssignedToTask(t, currentUserName, currentUserEmail)
  );

  // Compute metrics
  const isPublished = (t: Task) => t.progress === "Completed" || t.progress === "Approved" || t.progress === "for posting";
  const isActive = (t: Task) => !isPublished(t) && t.progress !== "Shelved" && t.progress !== "Archived";

  const activeTasks = isStaffOrProbi 
    ? staffAssignedTasks.filter(isActive)
    : tasks.filter(isActive);

  // The metric lists live work of every kind — print and online alike — ordered by
  // how soon it is due, with undated tasks pushed to the end.
  const activeList = activeTasks.slice().sort((a, b) => {
    const dateA = releaseDateTimestamp(a);
    const dateB = releaseDateTimestamp(b);
    if (isNaN(dateA) || isNaN(dateB)) {
      return isNaN(dateA) === isNaN(dateB) ? 0 : isNaN(dateA) ? 1 : -1;
    }
    return dateA - dateB;
  });

  // "Completed / Published items" must count every finished state — approve &
  // lock moves tasks to "Approved", and online tasks end at "for posting", so
  // counting only "Completed" made the total drop (e.g. 49 → 48) whenever a
  // task passed through that flow. The same list (most recently finished
  // first) feeds the metric's drill-down modal.
  const completedList = (isStaffOrProbi
    ? staffAssignedTasks.filter(isPublished)
    : tasks.filter(isPublished))
    .slice()
    .sort((a, b) => new Date(b.lastUpdated || 0).getTime() - new Date(a.lastUpdated || 0).getTime());
  const completedTasks = completedList.length;

  const lateSubmissions = isStaffOrProbi
    ? staffAssignedTasks.filter(t => t.progress === "For Review" || t.progress === "Revision Needed").length
    : tasks.filter(t => t.progress === "Revision Needed" || t.progress === "drafting").length;

  // The members table can arrive empty for a session — the directory and the
  // workload chart below both merge around it — so the roster falls back to the
  // official desk list instead of ever reporting an empty team.
  const activeArtistsCount = members.length > 0
    ? members.filter(m => m.statusSem1 === "Active" || m.statusSem2 === "Active").length
    : Object.values(OFFICIAL_MEMBERS_MAP).length;
  
  // "My Layout Assignments" lists only tasks assigned to the signed-in
  // account — staff, probi, editor, and deputy alike — and hides finished
  // work, which lives in the Task Archive.
  // No slice cap: when the editor/deputy dispatch work to themselves or each
  // other, those tasks must all show up here like they do for staff/probi.
  const isDone = (t: Task) => t.progress === "Completed" || t.progress === "Approved" || t.progress === "Archived";
  const displayTasks = staffAssignedTasks.filter(t => !isDone(t));

  const getTaskProgress = (task: Task) => {
    switch (task.progress) {
      case "Completed": return 100;
      case "Approved": return 90;
      case "for posting": return 80;
      case "For Review": return 70;
      case "Revision Needed": return 50;
      case "In Progress": return 40;
      case "drafting": return 30;
      case "Assigned": return 20;
      default: return 10;
    }
  };

  // Staffer workload dataset: total online pubs vs issues per staffer, per month or per semester
  const staffMembersList = members.length > 0 ? members : [
    { id: "1", name: "Rodriguez, Christian Matthew T.", displayName: "Xtian Rodriguez" },
    { id: "2", name: "Abad, Ryaen Vincent C.", displayName: "Ronz Abad" },
    { id: "3", name: "Roldan, Lady Jamaica F.", displayName: "Jam Roldan" },
    { id: "4", name: "Donor, Carl Dexter N.", displayName: "Carl Donor" },
    { id: "5", name: "Umali, Jherica A.", displayName: "Jhe Umali" },
    { id: "6", name: "Musni, Clarisse Joy T.", displayName: "Aris Musni" },
    { id: "7", name: "Sorio, Clarissa Joyce A.", displayName: "Issa Sorio" },
    { id: "8", name: "Atienza, Zoe Marceux T.", displayName: "Zoe Atienza" },
    { id: "9", name: "Magno, Joanna Eve C.", displayName: "Eve Magno" },
    { id: "10", name: "Dizon, Iris B.", displayName: "Iris Dizon" },
  ];

  const getStaffShortName = (m: any) => {
    if (m.displayName) {
      return m.displayName.trim().split(" ")[0];
    }
    if (m.name.includes(",")) {
      const parts = m.name.split(",");
      if (parts[1]) return parts[1].trim().split(" ")[0];
      return parts[0].trim();
    }
    return m.name.split(" ")[0];
  };

  const workloadData = staffMembersList.map((m) => {
    const shortName = getStaffShortName(m);
    const mNameLower = m.name.toLowerCase();
    const shortLower = shortName.toLowerCase();

    // Workload reflects approved work only, not assignments still in progress.
    const memberTasks = tasks.filter((t) => {
      if (t.progress !== "Approved" && t.progress !== "Completed") return false;
      const artist = (t.illusLayout || "").toLowerCase();
      return (
        artist.includes(shortLower) ||
        mNameLower.includes(artist) ||
        (m.email && t.illusLayout.toLowerCase() === m.email.toLowerCase())
      );
    });

    let filtered = memberTasks;
    if (workloadPeriod === "month") {
      filtered = memberTasks.filter((t) => {
        if (!selectedMonth || selectedMonth === "All") return true;
        const rel = (t.releaseDate || "").toLowerCase();
        return rel.includes(selectedMonth.toLowerCase());
      });
    }

    const onlineTasks = filtered.filter(isOnlineTask);
    const issueTasks = filtered.filter(isPrintTask);

    return {
      id: m.id,
      name: shortName,
      fullName: m.displayName || m.name,
      onlinePubs: onlineTasks.length,
      issues: issueTasks.length,
      total: onlineTasks.length + issueTasks.length,
      tasks: filtered,
    };
  });

  const maxBarValue = Math.max(...workloadData.map(d => Math.max(d.onlinePubs, d.issues)), 4);

  const handleExportReleaseTracker = async () => {
    const { buildReleaseTrackerWorkbook } = await import("../lib/releaseTrackerExport");
    const workbook = await buildReleaseTrackerWorkbook(tasks);
    const file = new Blob([workbook], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const downloadUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "releases-tracker-1st-semester.xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
  };

  // Computed stats for current logged-in staffer / probi
  const myAssignedTasks = tasks.filter(t => isUserAssignedToTask(t, currentUserName, currentUserEmail));
  const myCompletedTasks = myAssignedTasks.filter(t => 
    t.progress === "Completed" || t.progress === "Approved" || t.progress === "for posting"
  );

  // Month-filtered completed tasks
  const myMonthCompletedTasks = myCompletedTasks.filter(t => {
    const releaseText = (t.releaseDate || "").toLowerCase();
    const targetMonth = staffStatsMonth.toLowerCase();
    return releaseText.includes(targetMonth) || releaseText.includes(targetMonth.substring(0, 3));
  });

  const effectiveCompletedTasks = staffStatsPeriod === "semester" ? myCompletedTasks : myMonthCompletedTasks;

  const categoryCounts: Record<string, number> = {};
  CATEGORIES.forEach(cat => { categoryCounts[cat] = 0; });

  effectiveCompletedTasks.forEach(t => {
    const category = resolveEditorialCategory(t.typeOfContent);
    categoryCounts[category] = (categoryCounts[category] || 0) + 1;
  });

  // Deadlines Timeline = manual calendar events + upcoming release dates of
  // active tasks. Issue/Online companion tasks share base title and date, so
  // they collapse into one entry. Staffers and probis only see the deadlines
  // of the tasks assigned to them, never the whole desk's pipeline.
  const timelineEntries = (() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const fromEvents = events.map((e) => ({
      id: e.id,
      title: e.title,
      // Cards and calendar rows store their own label spellings ("NOVEMBER 3",
      // "2026-11-02"); this list shows one readable form of either.
      dateLabel: releaseDateLabel({ releaseDate: e.start }) || e.start,
      type: e.type,
      ts: Date.parse(e.start) || 0,
      task: null as Task | null
    }));
    // A print piece and its "(Online Pubmat)" companion share base title and
    // deadline, so they collapse into one row. The online one wins because it
    // is the workspace this row opens.
    const grouped = new Map<string, { task: Task; title: string; ts: number }>();
    (isStaffOrProbi ? staffAssignedTasks : tasks)
      .filter(t => !t.isPendingConfirmation && t.progress !== "Completed" && t.progress !== "Archived")
      .map(t => ({ task: t, ts: releaseDateTimestamp(t) }))
      .filter(x => !isNaN(x.ts) && x.ts >= startOfToday.getTime())
      .sort((a, b) => a.ts - b.ts)
      .forEach(x => {
        const base = x.task.title.replace(/\s*\(Online Pubmat\)$/i, "").trim();
        const key = `${base.toLowerCase()}|${x.ts}`;
        const kept = grouped.get(key);
        if (!kept || (!isOnlineTask(kept.task) && isOnlineTask(x.task))) {
          grouped.set(key, { task: x.task, title: base, ts: x.ts });
        }
      });
    const fromTasks = Array.from(grouped.values()).map(g => ({
      id: `task-${g.task.id}`,
      title: g.title,
      dateLabel: releaseDateLabel(g.task),
      type: "deadline" as const,
      ts: g.ts,
      task: g.task
    }));
    return [...fromEvents, ...fromTasks].sort((a, b) => a.ts - b.ts).slice(0, 3);
  })();

  return (
    <div className="space-y-2.5 sm:space-y-4 md:space-y-5 text-left bg-[#faf9f6] dark:bg-neutral-950 p-0 sm:p-1 md:p-3 rounded-xl sm:rounded-[28px] transition-colors">
      
      {/* 1. COMPACT DASHBOARD HEADER & SUB-TAB SWITCHER */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl sm:rounded-3xl p-3 sm:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm relative overflow-hidden">
        <div className="absolute inset-0 bg-grid-lines pointer-events-none opacity-30 dark:opacity-10" />
        
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <div>
              <h2 className="font-sans font-black text-base sm:text-xl md:text-2xl text-neutral-900 dark:text-neutral-100 tracking-tight leading-tight">
                Welcome, {getPreferredFirstName(currentUserName, currentUserEmail)}!
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
            {/* MKule Layout Drive Folder Link */}
            <a 
              href="https://drive.google.com/drive/folders/1IKOK2njjP5SO15gjxIWB-wcZfZgUW76e?usp=drive_link"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1 sm:px-3.5 sm:py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200/80 dark:border-emerald-800 rounded-xl sm:rounded-2xl text-emerald-900 dark:text-emerald-300 text-[10px] sm:text-xs font-bold transition-all shadow-2xs group cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-emerald-400 group-hover:scale-105 transition-transform" />
              <span>MKule '26-'27 Layout Drive</span>
              <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform" />
            </a>

            {/* Issue Template Drive Folder Link */}
            <a
              href="https://drive.google.com/drive/folders/1hGmrOahAVnzllljvObUlPSNkPY4THtBn?usp=drive_link"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1 sm:px-3.5 sm:py-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200/80 dark:border-amber-800 rounded-xl sm:rounded-2xl text-amber-900 dark:text-amber-300 text-[10px] sm:text-xs font-bold transition-all shadow-2xs group cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 dark:text-amber-400 group-hover:scale-105 transition-transform" />
              <span>Issue Template</span>
              <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-600 dark:text-amber-400 group-hover:translate-x-0.5 transition-transform" />
            </a>

            {/* Sub-tab Switcher styled with horizontal layout */}
            <div className="flex flex-wrap items-center bg-neutral-100 dark:bg-neutral-800 p-0.5 sm:p-1 rounded-xl sm:rounded-2xl gap-0.5 sm:gap-1 w-full sm:w-auto">
              <button
                onClick={() => {
                  setOverviewTab("desk");
                  speakText("Switched to Home Desk");
                }}
                className={`px-2.5 sm:px-4 py-1 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1 sm:gap-2 cursor-pointer flex-1 sm:flex-initial justify-center ${
                  overviewTab === "desk"
                    ? "bg-gradient-to-r from-brand-maroon to-brand-maroon-dark text-white shadow-md shadow-red-950/20"
                    : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/50 dark:hover:bg-neutral-700"
                }`}
              >
                <FileText className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Home Desk</span>
              </button>

              <button
                onClick={() => {
                  setOverviewTab("calendar");
                  speakText("Switched to Timeline Calendar");
                }}
                className={`px-2.5 sm:px-4 py-1 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1 sm:gap-2 cursor-pointer flex-1 sm:flex-initial justify-center ${
                  overviewTab === "calendar"
                    ? "bg-gradient-to-r from-brand-maroon to-brand-maroon-dark text-white shadow-md shadow-red-950/20"
                    : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/50 dark:hover:bg-neutral-700"
                }`}
              >
                <CalendarIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Timeline Calendar</span>
              </button>

              <button
                onClick={() => {
                  setOverviewTab("polls");
                  speakText("Switched to Section Polls");
                }}
                className={`px-2.5 sm:px-4 py-1 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1 sm:gap-2 cursor-pointer flex-1 sm:flex-initial justify-center ${
                  overviewTab === "polls"
                    ? "bg-gradient-to-r from-brand-maroon to-brand-maroon-dark text-white shadow-md shadow-red-950/20"
                    : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/50 dark:hover:bg-neutral-700"
                }`}
              >
                <Vote className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Section Polls</span>
                <span className={`text-[9px] sm:text-[9px] px-1 sm:px-1.5 py-0.2 sm:py-0.5 rounded-full font-bold ${
                  overviewTab === "polls" ? "bg-white/20 text-white" : "bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200"
                }`}>{polls?.length || 0}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Available-today roster + current issue covers — Layout Editor & Layout Deputy home desk only */}
      {overviewTab === "desk" && (currentUserRole === "Layout Editor" || currentUserRole === "Layout Deputy") && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-3 sm:gap-4">
          <div className="min-w-0">
            <AvailableTodayCard members={members} tasks={tasks} onAssignArtist={onAssignArtist} compact />
          </div>
          {/* The roster decides how tall this row is, so the carousel is lifted out of
              the flow and scaled to that height instead of stretching the row. */}
          <div className="relative min-w-0">
            <div className="lg:absolute lg:inset-0 lg:flex lg:items-center lg:justify-center">
              <IssueCoverCarousel />
            </div>
          </div>
        </div>
      )}

      {/* --- CONTENT AREA: RENDERS CONDITIONALLY BASED ON SELECT SUB-TAB --- */}

      {overviewTab === "desk" && (
        <div className="space-y-3 sm:space-y-6">
          {/* Row of 4 Metrics Cards (Hidden for Layout Staff and Probi) */}
          {!isStaffOrProbi && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
              {/* Metric 1 */}
              <div 
                className="bg-white dark:bg-neutral-900 rounded-xl sm:rounded-3xl p-2.5 sm:p-4 md:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm flex flex-col justify-between hover:shadow-md transition-all cursor-pointer group"
                onClick={() => setShowActiveModal(true)}
                onMouseEnter={() => speakText(`Active layout assignments: ${activeTasks.length}`)}
              >
                <div className="flex justify-between items-start mb-1 sm:mb-2">
                  <span className="text-lg sm:text-2xl font-black text-neutral-900 dark:text-neutral-100 font-sans tracking-tight">
                    {activeTasks.length}
                  </span>
                  <span className="p-1 sm:p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg sm:rounded-xl text-neutral-500 dark:text-neutral-400 group-hover:bg-red-50 dark:group-hover:bg-red-950/40 group-hover:text-brand-maroon dark:group-hover:text-red-400 transition-all">
                    <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div>
                  <p className="text-[10px] sm:text-[11px] font-bold text-neutral-800 dark:text-neutral-200 tracking-tight">Active Tasks</p>
                  <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">Total in progress</p>
                </div>
              </div>

              {/* Metric 2 */}
              <div 
                className="bg-white dark:bg-neutral-900 rounded-xl sm:rounded-3xl p-2.5 sm:p-4 md:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm flex flex-col justify-between hover:shadow-md transition-all cursor-pointer group"
                onClick={() => setShowCompletedModal(true)}
                onMouseEnter={() => speakText(`Completed publication tasks: ${completedTasks}. Click to view the list.`)}
              >
                <div className="flex justify-between items-start mb-1 sm:mb-2">
                  <span className="text-lg sm:text-2xl font-black text-neutral-900 dark:text-neutral-100 font-sans tracking-tight">
                    {completedTasks}
                  </span>
                  <span className="p-1 sm:p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg sm:rounded-xl text-neutral-500 dark:text-neutral-400 group-hover:bg-emerald-50 dark:group-hover:bg-emerald-950/40 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-all">
                    <GraduationCap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div>
                  <p className="text-[10px] sm:text-[11px] font-bold text-neutral-800 dark:text-neutral-200 tracking-tight">Completed</p>
                  <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">Published items</p>
                </div>
              </div>

              {/* Metric 3 */}
              <div 
                className="bg-white dark:bg-neutral-900 rounded-xl sm:rounded-3xl p-2.5 sm:p-4 md:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm flex flex-col justify-between hover:shadow-md transition-all cursor-pointer group"
                onClick={() => onNavigate("review-submissions")}
                onMouseEnter={() => speakText(`Pending drafts: ${lateSubmissions}`)}
              >
                <div className="flex justify-between items-start mb-1 sm:mb-2">
                  <span className="text-lg sm:text-2xl font-black text-neutral-900 dark:text-neutral-100 font-sans tracking-tight">
                    {lateSubmissions}
                  </span>
                  <span className="p-1 sm:p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg sm:rounded-xl text-neutral-500 dark:text-neutral-400 group-hover:bg-amber-50 dark:group-hover:bg-amber-950/40 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-all">
                    <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div>
                  <p className="text-[10px] sm:text-[11px] font-bold text-neutral-800 dark:text-neutral-200 tracking-tight">Pending Reviews</p>
                  <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">Awaiting sign-off</p>
                </div>
              </div>

              {/* Metric 4 */}
              <div 
                className="bg-white dark:bg-neutral-900 rounded-xl sm:rounded-3xl p-2.5 sm:p-4 md:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm flex flex-col justify-between hover:shadow-md transition-all cursor-pointer group"
                onClick={() => onNavigate("directory")}
                onMouseEnter={() => speakText(`Active team artists: ${activeArtistsCount}`)}
              >
                <div className="flex justify-between items-start mb-1 sm:mb-2">
                  <span className="text-lg sm:text-2xl font-black text-neutral-900 dark:text-neutral-100 font-sans tracking-tight">
                    {activeArtistsCount}
                  </span>
                  <span className="p-1 sm:p-2 bg-neutral-50 dark:bg-neutral-800 rounded-lg sm:rounded-xl text-neutral-500 dark:text-neutral-400 group-hover:bg-red-50 dark:group-hover:bg-red-950/40 group-hover:text-brand-maroon dark:group-hover:text-red-400 transition-all">
                    <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                </div>
                <div>
                  <p className="text-[10px] sm:text-[11px] font-bold text-neutral-800 dark:text-neutral-200 tracking-tight">Team Roster</p>
                  <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">Layout members</p>
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC LAYOUT WORKSPACE */}
          <div className={`grid grid-cols-1 gap-2.5 sm:gap-4 pt-0 sm:pt-1 ${
            isStaffOrProbi ? "xl:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)]" : "xl:grid-cols-12"
          }`}>
            
            {/* Left Side: Tasks list */}
            <div className={`${isStaffOrProbi ? "xl:col-start-1 xl:row-start-1" : "xl:col-span-8"} space-y-2 sm:space-y-3`}>
              <div className="flex items-center justify-between pb-0.5 sm:pb-1">
                <h3 className="font-sans font-black text-sm sm:text-lg text-neutral-900 dark:text-neutral-100 tracking-tight">
                  My Layout Assignments
                </h3>
                <span className="text-[10px] sm:text-xs text-neutral-400 dark:text-neutral-500 font-medium">
                  Staggered by progress
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
                {displayTasks.length === 0 ? (
                  <div className="col-span-2 bg-white dark:bg-neutral-900 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-neutral-200/60 dark:border-neutral-800 text-center text-neutral-400 dark:text-neutral-500 text-xs">
                    No layout assignments in your queue today.
                  </div>
                ) : (
                  displayTasks.map((task, idx) => {
                    const colors = [
                      { bg: "bg-[#fdf4f2] dark:bg-neutral-900/90", tagBg: "bg-brand-maroon/10 dark:bg-brand-maroon/25", tagText: "text-brand-maroon dark:text-brand-maroon-light", text: "text-brand-maroon-dark dark:text-neutral-100", barColor: "bg-brand-maroon" },
                      { bg: "bg-[#f5faf8] dark:bg-neutral-900/90", tagBg: "bg-[#def2e9] dark:bg-emerald-950/60", tagText: "text-[#0f766e] dark:text-emerald-300", text: "text-[#042f2e] dark:text-neutral-100", barColor: "bg-emerald-600" },
                      { bg: "bg-[#fcfdf2] dark:bg-neutral-900/90", tagBg: "bg-[#f3f7ca] dark:bg-lime-950/60", tagText: "text-[#6c7d0f] dark:text-lime-300", text: "text-[#1a2e05] dark:text-neutral-100", barColor: "bg-lime-600" },
                      { bg: "bg-[#faf5f8] dark:bg-neutral-900/90", tagBg: "bg-[#f5daeb] dark:bg-pink-950/60", tagText: "text-[#b01e74] dark:text-pink-300", text: "text-[#3d0322] dark:text-neutral-100", barColor: "bg-rose-500" }
                    ];
                    const isOverdue = isPastDue(task.releaseDate) && task.progress !== "Completed" && task.progress !== "Approved";
                    const theme = isOverdue
                      ? { bg: "bg-red-50 dark:bg-red-950/40", tagBg: "bg-red-100 dark:bg-red-900/60", tagText: "text-red-700 dark:text-red-300", text: "text-red-900 dark:text-red-100", barColor: "bg-red-600" }
                      : colors[idx % colors.length];
                    const progressVal = getTaskProgress(task);

                    return (
                      <div 
                        key={task.id} 
                        className={`${theme.bg} rounded-xl sm:rounded-[24px] p-3 sm:p-5 flex flex-col justify-between hover:scale-[1.01] transition-all cursor-pointer relative shadow-sm hover:shadow-md border ${isOverdue ? "border-red-300 dark:border-red-700" : "border-neutral-200/40 dark:border-neutral-800"} overflow-hidden group`}
                        onClick={() => onNavigate(isStaffOrProbi ? "my-assignments" : "online-pubmat")}
                      >
                        <div>
                          <span className={`${theme.tagBg} ${theme.tagText} text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block`}>
                            {releaseFormatLabel(task)}
                          </span>
                          {isOverdue && (
                            <span className="bg-red-600 text-white text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block ml-1">
                              Past Due
                            </span>
                          )}
                          {task.sourceSheetTitle && (
                            <span className="bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full inline-block ml-1">
                              {task.sourceSheetTitle}
                            </span>
                          )}
                          
                          <h4 className={`font-sans font-black text-xs sm:text-base ${theme.text} tracking-tight leading-snug sm:leading-tight mt-1.5 sm:mt-3 line-clamp-1 sm:line-clamp-2`}>
                            {task.title}
                          </h4>
                          
                          <p className={`text-[10px] sm:text-xs ${theme.text} opacity-70 dark:opacity-60 mt-0.5 sm:mt-1`}>
                            <span className="font-bold">{task.illusLayout || "Unassigned"}</span> • <span className="font-bold">{task.writer || "N/A"}</span>
                          </p>
                        </div>

                        <div className="bg-white/90 dark:bg-neutral-800/90 backdrop-blur-sm p-2 sm:p-3 rounded-lg sm:rounded-2xl flex items-center justify-between mt-2.5 sm:mt-4 shadow-sm border border-neutral-100 dark:border-neutral-700">
                          <div className="flex-grow pr-2 sm:pr-3">
                            <div className="flex justify-between items-center mb-0.5 sm:mb-1">
                              <span className="text-[9px] sm:text-[10px] font-bold text-neutral-800 dark:text-neutral-200">
                                {progressVal}% completed
                              </span>
                            </div>
                            <div className="w-full bg-neutral-100 dark:bg-neutral-700 h-1 sm:h-1.5 rounded-full overflow-hidden">
                              <div 
                                className={`${theme.barColor} h-full rounded-full transition-all duration-500`}
                                style={{ width: `${progressVal}%` }}
                              />
                            </div>
                          </div>
                          
                          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white dark:bg-neutral-700 border border-neutral-100 dark:border-neutral-600 shadow-sm flex items-center justify-center text-neutral-800 dark:text-neutral-200 group hover:bg-neutral-50 dark:hover:bg-neutral-600 shrink-0">
                            <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Side: Deadlines timeline */}
            <div className={`${isStaffOrProbi ? "xl:col-start-1 xl:row-start-2" : "xl:col-span-4"} space-y-2 sm:space-y-3`}>
              <div className="flex items-center justify-between pb-0.5 sm:pb-1">
                <h3 className="font-sans font-black text-sm sm:text-lg text-neutral-900 dark:text-neutral-100 tracking-tight">
                  Deadlines Timeline
                </h3>
                <button 
                  onClick={() => setOverviewTab("calendar")}
                  className="text-[11px] sm:text-xs text-brand-maroon dark:text-brand-maroon-light hover:underline font-bold cursor-pointer"
                >
                  See all
                </button>
              </div>

              <div className="bg-white dark:bg-neutral-900 rounded-xl sm:rounded-[24px] p-3 sm:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm space-y-2 sm:space-y-3">
                <div className="flex items-center gap-1.5 sm:gap-2 pb-1 border-b border-neutral-100 dark:border-neutral-800">
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-brand-maroon animate-pulse" />
                  <h4 className="font-sans font-black text-[10px] sm:text-xs text-neutral-800 dark:text-neutral-200 uppercase tracking-widest">
                    Latest Tasks & Deadlines
                  </h4>
                </div>

                <div className={isStaffOrProbi ? "grid grid-cols-1 md:grid-cols-2 gap-1.5 sm:gap-2" : "space-y-1.5 sm:space-y-2"}>
                  {timelineEntries.length === 0 ? (
                    <div className={`py-3 text-center text-neutral-400 dark:text-neutral-500 text-xs ${isStaffOrProbi ? "md:col-span-2" : ""}`}>
                      No upcoming events in timeline.
                    </div>
                  ) : (
                    timelineEntries.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => e.task && onOpenTaskDetails ? onOpenTaskDetails(e.task) : setOverviewTab("calendar")}
                        title={e.task ? "Open this task's workspace" : "View on calendar"}
                        className="w-full flex items-center justify-between gap-2 sm:gap-3 p-1.5 sm:p-2.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 rounded-xl sm:rounded-2xl transition-all border border-neutral-100/50 dark:border-neutral-800 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                          <div className={`p-1.5 sm:p-2 rounded-lg sm:rounded-xl shrink-0 ${
                            e.type === "deadline" ? "bg-brand-maroon/5 dark:bg-brand-maroon/20 text-brand-maroon dark:text-brand-maroon-light" :
                            e.type === "meeting" ? "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400" : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                          }`}>
                            <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <h5 className="font-sans font-bold text-[11px] sm:text-xs text-neutral-850 dark:text-neutral-200 truncate leading-snug">
                              {e.title}
                            </h5>
                            <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500 font-sans mt-0.5">
                              Date: {e.dateLabel}
                            </p>
                          </div>
                        </div>

                        <span className="p-1 text-neutral-400 shrink-0">
                          <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        </span>
                      </button>
                    ))
                  )}
                </div>

                {isEditorOrDeputy && (
                  <button
                    onClick={onAddTask}
                    className="w-full py-2 sm:py-2.5 bg-gradient-to-r from-brand-maroon to-brand-maroon-dark hover:shadow-md text-white font-bold rounded-lg sm:rounded-xl text-[11px] sm:text-xs flex items-center justify-center gap-1.5 transition-all shadow-[var(--brand-shadow-med)] cursor-pointer"
                  >
                    <Plus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span>Create New Assignment</span>
                  </button>
                )}
              </div>
            </div>

            {isStaffOrProbi && (
              <div className="min-w-0 xl:col-start-2 xl:row-start-1 xl:row-span-2 flex items-start justify-center xl:items-stretch xl:justify-end">
                <div className="w-full max-w-[340px] xl:h-full xl:max-w-none xl:flex xl:justify-end">
                  <IssueCoverCarousel sizing="heightAtXl" />
                </div>
              </div>
            )}

          </div>

          {/* LOWER SECTION: ANNOUNCEMENTS & WORKLOAD TRACKER */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-4 pt-0 sm:pt-1">
            
            {/* Layout Desk Announcements (Editor & Deputy can add/remove, reflected across all) */}
            <div className={`lg:col-span-5 bg-white dark:bg-neutral-900 rounded-xl sm:rounded-[24px] p-3 sm:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm space-y-2 sm:space-y-3`}>
              <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-1.5 sm:pb-2">
                <h3 className="font-sans font-black text-neutral-900 dark:text-neutral-100 text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2">
                  <BellRing className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-maroon" />
                  Layout Desk Announcements
                </h3>
                
                <div className="flex items-center gap-1.5">
                  {isEditorOrDeputy && (
                    <button
                      type="button"
                      onClick={() => setShowAddAnnouncement(!showAddAnnouncement)}
                      className="px-2 py-0.5 text-[9px] font-bold bg-brand-maroon text-white rounded-md hover:bg-brand-maroon-dark transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5" /> Post
                    </button>
                  )}
                  <span className="text-[9px] sm:text-[9px] bg-brand-maroon/5 dark:bg-brand-maroon/20 text-brand-maroon dark:text-brand-maroon-light px-1.5 sm:px-2 py-0.5 rounded-full font-bold uppercase tracking-widest">
                    Live
                  </span>
                </div>
              </div>

              {/* Add Announcement Modal/Form for Editor & Deputy */}
              {showAddAnnouncement && isEditorOrDeputy && (
                <form onSubmit={handleAddAnnouncement} className="p-3 bg-red-50/60 dark:bg-neutral-800 rounded-xl border border-red-200 dark:border-neutral-700 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[11px] text-brand-maroon dark:text-brand-maroon-light">Create Desk Announcement</span>
                    <button type="button" onClick={() => setShowAddAnnouncement(false)} className="text-neutral-400 hover:text-neutral-600">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Announcement Title"
                    value={newAnnTitle}
                    onChange={(e) => setNewAnnTitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs outline-none"
                  />
                  <textarea
                    required
                    rows={2}
                    placeholder="Announcement details (reflected across all members)..."
                    value={newAnnContent}
                    onChange={(e) => setNewAnnContent(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg text-xs outline-none resize-none"
                  />
                  <button
                    type="submit"
                    className="w-full py-1.5 bg-brand-maroon hover:bg-brand-maroon-dark text-white font-bold rounded-lg text-[10px] cursor-pointer shadow-xs"
                  >
                    Broadcast to All Members
                  </button>
                </form>
              )}

              <div className="space-y-2 sm:space-y-3 max-h-[360px] overflow-y-auto pr-1">
                {announcements.length === 0 ? (
                  <div className="py-6 text-center text-neutral-400 dark:text-neutral-500 text-xs">
                    No layout announcements currently posted.
                  </div>
                ) : (
                  announcements.map((ann) => (
                    <div 
                      key={ann.id} 
                      className="p-2.5 sm:p-3 bg-neutral-50/70 dark:bg-neutral-800/70 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded-xl sm:rounded-2xl border border-neutral-200/30 dark:border-neutral-700 transition-all space-y-1.5 relative group"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <h4 className="font-bold text-neutral-950 dark:text-neutral-100 text-xs tracking-tight">
                          {ann.title}
                        </h4>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[9px] sm:text-[9px] font-mono text-neutral-400 dark:text-neutral-500 font-semibold">{ann.date}</span>
                          {isEditorOrDeputy && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAnnouncement(ann.id)}
                              className="text-neutral-400 hover:text-red-600 p-0.5 rounded cursor-pointer opacity-70 group-hover:opacity-100 transition-opacity"
                              title="Delete announcement"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[10px] sm:text-[11px] text-neutral-600 dark:text-neutral-300 leading-relaxed">
                        {ann.content}
                      </p>
                      <div className="flex items-center justify-between pt-1 border-t border-neutral-200/10 dark:border-neutral-700/50">
                        <span className="text-[9px] sm:text-[9px] bg-brand-maroon/5 dark:bg-brand-maroon/20 text-brand-maroon dark:text-brand-maroon-light font-bold uppercase px-1.5 py-0.5 rounded">
                          {ann.author}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>


            {/* WORKLOAD TRACKER FOR LAYOUT EDITOR & LAYOUT DEPUTY */}
            {isEditorOrDeputy && (
              <div className="lg:col-span-7 bg-white dark:bg-neutral-900 rounded-xl sm:rounded-[24px] p-3 sm:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm space-y-3">
                
                {/* Header with period toggle */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800 gap-2">
                  <div className="min-w-0">
                    <h3 className="font-sans font-black text-neutral-900 dark:text-neutral-100 text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2">
                      <BarChart3 className="w-4 h-4 text-brand-maroon" />
                      Workload Tracker (Online Pubs vs Issues)
                    </h3>
                  </div>

                  {/* Toggle Period: Per Month vs Per Semester (Export Sheet sits inline on the same row) */}
                  <div className="flex items-center gap-2 self-end shrink-0">
                    <div className="flex items-center bg-neutral-100 dark:bg-neutral-800 p-0.5 rounded-lg gap-1">
                      <button
                        type="button"
                        onClick={() => setWorkloadPeriod("semester")}
                        className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                          workloadPeriod === "semester"
                            ? "bg-white dark:bg-neutral-700 text-brand-maroon dark:text-brand-maroon-light shadow-xs"
                            : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900"
                        }`}
                      >
                        Per Semester
                      </button>
                      <button
                        type="button"
                        onClick={() => setWorkloadPeriod("month")}
                        className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                          workloadPeriod === "month"
                            ? "bg-white dark:bg-neutral-700 text-brand-maroon dark:text-brand-maroon-light shadow-xs"
                            : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900"
                        }`}
                      >
                        Per Month
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportReleaseTracker}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg text-[10px] font-bold text-neutral-700 dark:text-neutral-200 hover:border-brand-maroon hover:text-brand-maroon dark:hover:text-brand-maroon-light cursor-pointer"
                      aria-label="Export releases tracker spreadsheet"
                      title="Download the formatted releases tracker workbook"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <Download className="w-3 h-3" />
                      Export Sheet
                    </button>
                  </div>
                </div>

                {/* Sub-controls & Legend */}
                <div className="flex flex-wrap items-center justify-between text-xs gap-2 pt-0.5">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-brand-maroon" />
                      <span className="text-[10px] font-bold text-neutral-700 dark:text-neutral-300">Online Pubs</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-[#1E3A8A]" />
                      <span className="text-[10px] font-bold text-neutral-700 dark:text-neutral-300">Newspaper Issues</span>
                    </div>
                  </div>

                  {workloadPeriod === "semester" ? (
                    <div className="flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                      <span>Semester 1 (Current • AY 2026-2027)</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-neutral-400">Month:</span>
                      <select
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="px-2 py-0.5 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded text-[10px] font-bold text-neutral-800 dark:text-neutral-200 outline-none cursor-pointer"
                      >
                        <option value="All">All Months</option>
                        {STAFF_STATS_MONTHS.map(month => (
                          <option key={month} value={month}>
                            {month === CURRENT_MONTH ? `${month} (Current)` : month}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* VERTICAL BAR GRAPH */}
                <div className="pt-2 pb-1 overflow-x-auto">
                  <div className="min-w-[460px]">
                    <svg className="w-full h-44 sm:h-52" viewBox="0 0 540 180">
                      {/* Grid lines */}
                      <line x1="20" y1="140" x2="520" y2="140" className="stroke-neutral-200 dark:stroke-neutral-750 stroke-1" />
                      <line x1="20" y1="100" x2="520" y2="100" className="stroke-neutral-100 dark:stroke-neutral-800 stroke-1 stroke-dasharray-2" />
                      <line x1="20" y1="60" x2="520" y2="60" className="stroke-neutral-100 dark:stroke-neutral-800 stroke-1 stroke-dasharray-2" />
                      <line x1="20" y1="20" x2="520" y2="20" className="stroke-neutral-100 dark:stroke-neutral-800 stroke-1 stroke-dasharray-2" />

                      {workloadData.map((d, index) => {
                        const groupX = 35 + index * 48;
                        const barWidth = 14;
                        const chartHeight = 110;

                        // Online Pubs bar
                        const onlineHeight = Math.max((d.onlinePubs / maxBarValue) * chartHeight, d.onlinePubs > 0 ? 8 : 2);
                        const onlineY = 140 - onlineHeight;

                        // Issues bar
                        const issuesHeight = Math.max((d.issues / maxBarValue) * chartHeight, d.issues > 0 ? 8 : 2);
                        const issuesY = 140 - issuesHeight;

                        return (
                          <g
                            key={d.id}
                            className="group cursor-pointer"
                            onClick={() => setWorkloadDetail({ fullName: d.fullName, tasks: d.tasks })}
                            role="button"
                            tabIndex={0}
                            aria-label={`View ${d.fullName}'s completed tasks`}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setWorkloadDetail({ fullName: d.fullName, tasks: d.tasks });
                              }
                            }}
                          >
                            <title>{`${d.fullName} — click to view completed tasks`}</title>
                            {/* Staffer group background hover */}
                            <rect
                              x={groupX - 5}
                              y={10}
                              width={barWidth * 2 + 14}
                              height={135}
                              rx={4}
                              className="fill-transparent group-hover:fill-neutral-50 dark:group-hover:fill-neutral-800/40 transition-colors"
                            />

                            {/* Bar 1: Online Pubs (Maroon) */}
                            <rect
                              x={groupX}
                              y={onlineY}
                              width={barWidth}
                              height={onlineHeight}
                              rx={3}
                              className="fill-brand-maroon hover:fill-brand-maroon-dark transition-all"
                            />
                            {/* Online count */}
                            <text
                              x={groupX + barWidth / 2}
                              y={onlineY - 3}
                              textAnchor="middle"
                              className="font-mono text-[10px] font-bold fill-brand-maroon dark:fill-red-400"
                            >
                              {d.onlinePubs}
                            </text>

                            {/* Bar 2: Issues (Navy Blue) */}
                            <rect
                              x={groupX + barWidth + 3}
                              y={issuesY}
                              width={barWidth}
                              height={issuesHeight}
                              rx={3}
                              className="fill-[#1E3A8A] hover:fill-[#172554] transition-all"
                            />
                            {/* Issues count */}
                            <text
                              x={groupX + barWidth + 3 + barWidth / 2}
                              y={issuesY - 3}
                              textAnchor="middle"
                              className="font-mono text-[10px] font-bold fill-[#1E3A8A] dark:fill-blue-400"
                            >
                              {d.issues}
                            </text>

                            {/* Staffer name */}
                            <text
                              x={groupX + barWidth + 1.5}
                              y="156"
                              textAnchor="middle"
                              className="font-sans text-[10px] font-bold fill-neutral-600 dark:fill-neutral-400 group-hover:fill-neutral-950 dark:group-hover:fill-white"
                            >
                              {d.name}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* Footer notes */}
                <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex flex-wrap items-center justify-between text-[10px] text-neutral-400 gap-1 font-sans">
                  <span>Term 1 of 2 (2 Semesters total). Resets upon Semester 2 commencement in January.</span>
                  <span className="font-bold text-neutral-600 dark:text-neutral-300">
                    Total: {workloadData.reduce((acc, curr) => acc + curr.onlinePubs, 0)} Online • {workloadData.reduce((acc, curr) => acc + curr.issues, 0)} Issues
                  </span>
                </div>
              </div>
            )}

            {/* PERSONAL WORKLOAD & MINI CALENDAR FOR LAYOUT STAFFER & PROBI */}
            {isStaffOrProbi && (
              <div className="lg:col-span-7">
                <div className="bg-white dark:bg-neutral-900 rounded-xl sm:rounded-[24px] p-3.5 sm:p-5 border border-neutral-200/60 dark:border-neutral-800 shadow-sm space-y-3.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800 gap-2">
                      <div>
                        <h3 className="font-sans font-black text-neutral-900 dark:text-neutral-100 text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2">
                          <BarChart3 className="w-4 h-4 text-brand-maroon" />
                          My Completed Layout Tasks &amp; Categories
                        </h3>
                        <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">
                          Total pubs done both per semester and per month with specific editorial categories
                        </p>
                      </div>

                      <div className="flex items-center bg-neutral-100 dark:bg-neutral-800 p-0.5 rounded-lg gap-1 self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => setStaffStatsPeriod("semester")}
                          className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                            staffStatsPeriod === "semester"
                              ? "bg-white dark:bg-neutral-700 text-brand-maroon dark:text-brand-maroon-light shadow-xs"
                              : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900"
                          }`}
                        >
                          Per Semester
                        </button>
                        <button
                          type="button"
                          onClick={() => setStaffStatsPeriod("month")}
                          className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                            staffStatsPeriod === "month"
                              ? "bg-white dark:bg-neutral-700 text-brand-maroon dark:text-brand-maroon-light shadow-xs"
                              : "text-neutral-600 dark:text-neutral-300 hover:text-neutral-900"
                          }`}
                        >
                          Per Month
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between bg-neutral-50 dark:bg-neutral-800/60 p-2.5 sm:p-3 rounded-xl border border-neutral-200/40 dark:border-neutral-700/60 gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-sans font-black text-sm sm:text-base text-neutral-900 dark:text-neutral-100">
                            {effectiveCompletedTasks.length} Publication Tasks Done
                          </p>
                        </div>
                      </div>

                      {staffStatsPeriod === "month" && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-neutral-400 font-semibold">Month:</span>
                          <select
                            value={staffStatsMonth}
                            onChange={(e) => setStaffStatsMonth(e.target.value)}
                            className="px-2 py-0.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded text-[10px] font-bold text-neutral-800 dark:text-neutral-200 outline-none cursor-pointer"
                          >
                            {STAFF_STATS_MONTHS.map(month => (
                              <option key={month} value={month}>
                                {month === CURRENT_MONTH ? `${month} (Current)` : month}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {CATEGORIES.map(cat => {
                          const count = categoryCounts[cat] || 0;
                          return (
                            <div 
                              key={cat}
                              className={`p-2 rounded-xl border text-left transition-all ${
                                count > 0 
                                  ? "bg-red-50/40 dark:bg-red-950/20 border-red-200 dark:border-red-900/40" 
                                  : "bg-neutral-50/50 dark:bg-neutral-800/40 border-neutral-150 dark:border-neutral-800 opacity-60"
                              }`}
                            >
                              <span className="text-[9px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-tight block">
                                {cat}
                              </span>
                              <span className="font-mono font-black text-sm text-neutral-900 dark:text-neutral-100">
                                {count} {count === 1 ? "task" : "tasks"}
                              </span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
              </div>
            )}

          </div>
        </div>
      )}

      {overviewTab === "calendar" && (
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-4 sm:p-6 border border-neutral-200/60 dark:border-neutral-800 shadow-sm">
          <CalendarView
            events={events}
            tasks={tasks}
            speechEnabled={speechEnabled}
            currentUserRole={currentUserRole}
            currentUserEmail={currentUserEmail}
            currentUserName={currentUserName}
            onUpdateEvents={onUpdateEvents}
          />
        </div>
      )}

      {overviewTab === "polls" && (
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-4 sm:p-6 border border-neutral-200/60 dark:border-neutral-800 shadow-sm">
          <MeetingPolls
            polls={polls}
            members={members}
            speechEnabled={speechEnabled}
            currentUserEmail={currentUserEmail}
            currentUserRole={currentUserRole}
            onUpdatePolls={onUpdatePolls}
          />
        </div>
      )}

      {/* Active tasks drill-down — 2-column list of unfinished work, print and online */}
      {showActiveModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowActiveModal(false)}
        >
          <div
            className="bg-white dark:bg-neutral-900 rounded-2xl sm:rounded-3xl border border-neutral-200/60 dark:border-neutral-800 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 p-3.5 sm:p-5 border-b border-neutral-200/60 dark:border-neutral-800">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <span className="p-1.5 sm:p-2 bg-brand-maroon/5 dark:bg-brand-maroon/15 rounded-lg sm:rounded-xl text-brand-maroon dark:text-brand-maroon-light shrink-0">
                  <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-sans font-black text-sm sm:text-base text-neutral-900 dark:text-neutral-100 tracking-tight">
                    Active Tasks
                  </h3>
                  <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">
                    {activeList.length} {activeList.length === 1 ? "task" : "tasks"} · soonest deadline first
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowActiveModal(false)}
                className="p-1.5 sm:p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-all cursor-pointer shrink-0"
                aria-label="Close active tasks list"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-3 sm:p-5">
              {activeList.length === 0 ? (
                <div className="border border-neutral-200/60 dark:border-neutral-800 rounded-xl sm:rounded-2xl p-6 sm:p-10 text-center text-neutral-500 dark:text-neutral-400 text-xs">
                  <p className="font-bold text-neutral-700 dark:text-neutral-200">No active tasks right now.</p>
                  <p className="mt-1">Assignments still in progress will show up here.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
                  {activeList.map(task => {
                    const overdue = isPastDue(task.releaseDate);
                    const shownPriority = effectiveTaskPriority(task);
                    return (
                      <div
                        key={task.id}
                        className={`p-3 sm:p-4 rounded-xl sm:rounded-2xl border space-y-1.5 sm:space-y-2 text-left ${
                          overdue
                            ? "border-rose-300/70 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20"
                            : "border-neutral-200/60 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-800/30"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] sm:text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-brand-maroon/5 text-brand-maroon dark:bg-brand-maroon/15 dark:text-brand-maroon-light">
                            {releaseFormatLabel(task)}
                          </span>
                          <span className={`text-[9px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            task.progress === "Revision Needed"
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                              : task.progress === "For Review"
                                ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                                : "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                          }`}>
                            {task.progress}
                          </span>
                          {overdue && (
                            <span className="text-[9px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white">
                              Past due
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-neutral-900 dark:text-neutral-100 text-[11px] sm:text-xs leading-snug">
                          {task.title}
                        </h4>
                        <div className="space-y-0.5 text-[9px] sm:text-[10px] text-neutral-500 dark:text-neutral-400">
                          <p>Assignee: <span className="font-bold text-neutral-700 dark:text-neutral-200">{task.illusLayout || "Unassigned"}</span></p>
                          <p>Category: <span className="font-bold text-neutral-700 dark:text-neutral-200">{resolveEditorialCategory(task.typeOfContent)}</span></p>
                          <p>Priority: <span className="font-bold text-neutral-700 dark:text-neutral-200">{shownPriority}</span></p>
                          <p>Target date: <span className={`font-bold ${overdue ? "text-rose-600 dark:text-rose-300" : "text-neutral-700 dark:text-neutral-200"}`}>{task.releaseDate || "No deadline"}</span></p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Completed / Published drill-down — 2-column list of finished tasks */}
      {showCompletedModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowCompletedModal(false)}
        >
          <div
            className="bg-white dark:bg-neutral-900 rounded-2xl sm:rounded-3xl border border-neutral-200/60 dark:border-neutral-800 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 p-3.5 sm:p-5 border-b border-neutral-200/60 dark:border-neutral-800">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <span className="p-1.5 sm:p-2 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg sm:rounded-xl text-emerald-600 dark:text-emerald-400 shrink-0">
                  <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-sans font-black text-sm sm:text-base text-neutral-900 dark:text-neutral-100 tracking-tight">
                    Completed Publications
                  </h3>
                  <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">
                    {completedList.length} {completedList.length === 1 ? "task" : "tasks"} · most recently finished first
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCompletedModal(false)}
                className="p-1.5 sm:p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-all cursor-pointer shrink-0"
                aria-label="Close completed publications list"
              >
                <X className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-3 sm:p-5">
              {completedList.length === 0 ? (
                <div className="border border-neutral-200/60 dark:border-neutral-800 rounded-xl sm:rounded-2xl p-6 sm:p-10 text-center text-neutral-500 dark:text-neutral-400 text-xs">
                  <p className="font-bold text-neutral-700 dark:text-neutral-200">No completed publications yet.</p>
                  <p className="mt-1">Completed layouts will show up here.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
                  {completedList.map(task => {
                    const finishedDate = task.lastUpdated
                      ? new Date(task.lastUpdated).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                      : "—";
                    return (
                      <div
                        key={task.id}
                        className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-neutral-200/60 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-800/30 space-y-1.5 sm:space-y-2 text-left"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] sm:text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-brand-maroon/5 text-brand-maroon dark:bg-brand-maroon/15 dark:text-brand-maroon-light">
                            {releaseFormatLabel(task)}
                          </span>
                          <span className={`text-[9px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            task.progress === "Approved"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                              : "bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400"
                          }`}>
                            {task.progress === "for posting" ? "For Posting" : task.progress}
                          </span>
                        </div>
                        <h4 className="font-bold text-neutral-900 dark:text-neutral-100 text-[11px] sm:text-xs leading-snug">
                          {task.title}
                        </h4>
                        <div className="space-y-0.5 text-[9px] sm:text-[10px] text-neutral-500 dark:text-neutral-400">
                          <p>Assignee: <span className="font-bold text-neutral-700 dark:text-neutral-200">{task.illusLayout || "Unassigned"}</span></p>
                          <p>Category: <span className="font-bold text-neutral-700 dark:text-neutral-200">{resolveEditorialCategory(task.typeOfContent)}</span></p>
                          <p>Date completed: <span className="font-bold text-neutral-700 dark:text-neutral-200">{finishedDate}</span></p>
                          {task.releaseDate && <p>Target date: <span className="font-medium text-neutral-600 dark:text-neutral-300">{task.releaseDate}</span></p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Workload Tracker drill-down — completed tasks of a clicked staffer */}
      {workloadDetail && (() => {
        const sortedTasks = [...workloadDetail.tasks].sort(byReleaseDateDesc);
        const periodLabel = workloadPeriod === "semester"
          ? "Semester 1"
          : (selectedMonth === "All" ? "All months" : selectedMonth);
        return (
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-3 sm:p-6"
            onClick={() => setWorkloadDetail(null)}
          >
            <div
              className="bg-white dark:bg-neutral-900 rounded-2xl sm:rounded-3xl border border-neutral-200/60 dark:border-neutral-800 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 p-3.5 sm:p-5 border-b border-neutral-200/60 dark:border-neutral-800">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <span className="p-1.5 sm:p-2 bg-brand-maroon/5 dark:bg-brand-maroon/15 rounded-lg sm:rounded-xl text-brand-maroon dark:text-brand-maroon-light shrink-0">
                    <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-sans font-black text-sm sm:text-base text-neutral-900 dark:text-neutral-100 tracking-tight truncate">
                      {workloadDetail.fullName}&apos;s Completed Tasks
                    </h3>
                    <p className="text-[9px] sm:text-[10px] text-neutral-400 dark:text-neutral-500">
                      {sortedTasks.length} {sortedTasks.length === 1 ? "task" : "tasks"} · {periodLabel} · newest release first
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWorkloadDetail(null)}
                  className="p-1.5 sm:p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-all cursor-pointer shrink-0"
                  aria-label="Close staffer completed tasks list"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>

              <div className="overflow-y-auto p-3 sm:p-5">
                {sortedTasks.length === 0 ? (
                  <div className="border border-neutral-200/60 dark:border-neutral-800 rounded-xl sm:rounded-2xl p-6 sm:p-10 text-center text-neutral-500 dark:text-neutral-400 text-xs">
                    <p className="font-bold text-neutral-700 dark:text-neutral-200">No completed tasks in this period.</p>
                    <p className="mt-1">Approved and completed layouts will show up here.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
                    {sortedTasks.map(task => (
                      <div
                        key={task.id}
                        className="p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-neutral-200/60 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-800/30 space-y-1.5 sm:space-y-2 text-left"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[9px] sm:text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-brand-maroon/5 text-brand-maroon dark:bg-brand-maroon/15 dark:text-brand-maroon-light">
                            {releaseFormatLabel(task)}
                          </span>
                          <span className={`text-[9px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            task.progress === "Approved"
                              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                              : "bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400"
                          }`}>
                            {task.progress}
                          </span>
                        </div>
                        <h4 className="font-bold text-neutral-900 dark:text-neutral-100 text-[11px] sm:text-xs leading-snug">
                          {task.title}
                        </h4>
                        <div className="space-y-0.5 text-[9px] sm:text-[10px] text-neutral-500 dark:text-neutral-400">
                          <p>Category: <span className="font-bold text-neutral-700 dark:text-neutral-200">{resolveEditorialCategory(task.typeOfContent)}</span></p>
                          <p>Release date: <span className="font-bold text-neutral-700 dark:text-neutral-200">{task.releaseDate || "—"}</span></p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
