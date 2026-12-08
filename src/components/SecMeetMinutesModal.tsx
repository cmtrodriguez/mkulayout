import { useEffect } from "react";
import { CalendarDays, ExternalLink, FileText, X } from "lucide-react";
import { DEFAULT_F2F_BUTTON_LABEL, SecMeet } from "../types";
import { formatSecMeetTabDate, ordinalOf } from "../lib/secMeetFormat";

interface SecMeetMinutesModalProps {
  meetings: SecMeet[];
  onClose: () => void;
}

const MEETING_KIND_LABELS: Record<SecMeet["kind"], string> = {
  f2f: "F2F",
  asynchronous: "Asynchronous",
  hybrid: "Hybrid",
  online: "Online",
};

function safeMinutesUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

export default function SecMeetMinutesModal({ meetings, onClose }: SecMeetMinutesModalProps) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-neutral-950/55 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="SecMeet minutes"
    >
      <section
        className="w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="px-4 sm:px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-xl bg-brand-maroon/10 text-brand-maroon shrink-0">
              <FileText className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-sans font-black text-sm sm:text-base text-neutral-900 dark:text-neutral-100">
                SecMeet Minutes
              </h2>
              <p className="text-[10px] sm:text-xs text-neutral-500 dark:text-neutral-400">
                Select a meeting card with a linked document to open its GDocs minutes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 dark:text-neutral-300 cursor-pointer"
            aria-label="Close SecMeet minutes"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-3 sm:p-4 overflow-y-auto space-y-2.5">
          {meetings.length === 0 ? (
            <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
              No section meetings have been created yet.
            </p>
          ) : meetings.map((meeting) => {
            const minutesUrl = safeMinutesUrl(meeting.f2fTemplateUrl);
            const CardContent = (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-sans font-black text-sm text-neutral-900 dark:text-neutral-100">
                      {meeting.title}
                    </h3>
                    <p className="mt-0.5 text-[10px] sm:text-xs text-neutral-500 dark:text-neutral-400">
                      {ordinalOf(meeting.seq)} Layout SecMeet
                      <span className="mx-1.5">·</span>
                      {meeting.meetingDate ? formatSecMeetTabDate(meeting.meetingDate) : "No date set"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700 text-[9px] font-bold text-neutral-600 dark:text-neutral-300">
                      {MEETING_KIND_LABELS[meeting.kind]}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md border text-[9px] font-bold ${
                      meeting.status === "Completed"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                        : meeting.status === "In Progress"
                          ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900"
                          : "bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700"
                    }`}>
                      {meeting.status}
                    </span>
                  </div>
                </div>
                {meeting.details && (
                  <p className="mt-2 text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-300 whitespace-pre-wrap">
                    {meeting.details}
                  </p>
                )}
                <div className="mt-3 pt-2.5 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-1.5 text-[10px] font-bold">
                  {minutesUrl ? (
                    <>
                      <ExternalLink className="w-3.5 h-3.5" />
                      {meeting.f2fButtonLabel.trim() || DEFAULT_F2F_BUTTON_LABEL}
                    </>
                  ) : (
                    <>
                      <CalendarDays className="w-3.5 h-3.5" />
                      No minutes document link is attached
                    </>
                  )}
                </div>
              </>
            );

            return minutesUrl ? (
              <a
                key={meeting.id}
                href={minutesUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 sm:p-4 hover:border-brand-maroon/50 hover:bg-brand-maroon/[0.025] dark:hover:bg-neutral-800/60 transition-colors"
              >
                {CardContent}
              </a>
            ) : (
              <div key={meeting.id} className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 sm:p-4">
                {CardContent}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
