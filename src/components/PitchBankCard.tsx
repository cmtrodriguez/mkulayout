import { useEffect, useState, type FormEvent } from "react";
import { Lightbulb, RefreshCw, Send, ShieldCheck, Trash2, X } from "lucide-react";
import { UserRole } from "../types";
import {
  deletePitchBankEntry,
  fetchPitchBankEntries,
  submitPitchBankEntry,
  type PitchBankEntry,
} from "../lib/supabase";

interface PitchBankCardProps {
  currentUserRole: UserRole;
  currentUserName: string;
}

const LAYOUT_MEMBER_ROLES: UserRole[] = [
  "Layout Editor",
  "Layout Deputy",
  "Layout Staffer",
  "Layout Probi",
  "Online Layout Head",
  "Layout Staff Member",
];

const PITCH_MAX_LENGTH = 2000;

export default function PitchBankCard({ currentUserRole, currentUserName }: PitchBankCardProps) {
  const isLayoutMember = LAYOUT_MEMBER_ROLES.includes(currentUserRole);
  const canModerate = currentUserRole === "Layout Editor" || currentUserRole === "Layout Deputy";
  const [pitch, setPitch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [entries, setEntries] = useState<PitchBankEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [entriesError, setEntriesError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isModalOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsModalOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isModalOpen]);

  if (!isLayoutMember) return null;

  const loadEntries = async () => {
    setLoadingEntries(true);
    setEntriesError("");
    try {
      setEntries(await fetchPitchBankEntries());
    } catch (error) {
      setEntriesError(error instanceof Error ? error.message : "Pitch submissions could not be loaded.");
    } finally {
      setLoadingEntries(false);
    }
  };

  const openEntries = () => {
    setIsModalOpen(true);
    void loadEntries();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedPitch = pitch.trim();
    if (!trimmedPitch) {
      setSubmitError("Enter an idea or pitch before submitting.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    setSubmitSuccess(false);
    try {
      await submitPitchBankEntry(currentUserName, trimmedPitch);
      setPitch("");
      setSubmitSuccess(true);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Your pitch could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entry: PitchBankEntry) => {
    if (!window.confirm("Delete this pitch? This cannot be undone.")) return;
    setDeletingId(entry.id);
    setEntriesError("");
    try {
      await deletePitchBankEntry(entry.id);
      setEntries(current => current.filter(item => item.id !== entry.id));
    } catch (error) {
      setEntriesError(error instanceof Error ? error.message : "The pitch could not be deleted.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <aside className="glass-card flex h-full min-w-0 flex-col space-y-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-xl bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
              <Lightbulb className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-bold text-gray-950 dark:text-neutral-100">Pitch Bank</h3>
              <p className="text-[10px] text-gray-500 dark:text-neutral-400">Layout and write-up ideas</p>
            </div>
          </div>
          {canModerate && (
            <button
              type="button"
              onClick={openEntries}
              className="shrink-0 rounded-lg border border-brand-maroon/20 bg-brand-maroon/5 px-3 py-2 text-[10px] font-bold text-brand-maroon hover:bg-brand-maroon/10 dark:text-brand-maroon-light"
            >
              View pitches
            </button>
          )}
        </div>

        <p className="text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
          Share a layout or write-up idea with the Layout Editor and Deputy.
        </p>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col space-y-2">
          <label htmlFor="pitch-bank-entry" className="sr-only">Your idea or pitch</label>
          <textarea
            id="pitch-bank-entry"
            value={pitch}
            onChange={event => {
              setPitch(event.target.value);
              setSubmitError("");
              setSubmitSuccess(false);
            }}
            maxLength={PITCH_MAX_LENGTH}
            rows={7}
            placeholder="Write your layout or write-up pitch…"
            disabled={submitting}
            className="min-h-40 w-full flex-1 resize-y rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-xs leading-relaxed text-neutral-800 placeholder:text-neutral-400 focus:border-brand-maroon focus:outline-none focus:ring-2 focus:ring-brand-maroon/10 disabled:opacity-60 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder:text-neutral-500"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] text-neutral-400 dark:text-neutral-500">
              {pitch.length}/{PITCH_MAX_LENGTH}
            </span>
            <button
              type="submit"
              disabled={submitting || !pitch.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-maroon px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:bg-brand-maroon/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="w-3 h-3" />
              {submitting ? "Submitting…" : "Submit pitch"}
            </button>
          </div>
          {submitError && <p role="alert" className="text-[10px] text-rose-600 dark:text-rose-400">{submitError}</p>}
          {submitSuccess && (
            <p role="status" className="text-[10px] text-emerald-700 dark:text-emerald-400">
              Your pitch was submitted.
            </p>
          )}
        </form>
      </aside>

      {isModalOpen && canModerate && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5"
          onClick={() => setIsModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pitch-bank-modal-title"
        >
          <section
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-700 dark:bg-neutral-900"
            onClick={event => event.stopPropagation()}
          >
            <header className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3.5 dark:border-neutral-800 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="shrink-0 rounded-xl bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <h2 id="pitch-bank-modal-title" className="text-sm font-black text-neutral-900 dark:text-neutral-100 sm:text-base">
                    Pitch Bank submissions
                  </h2>
                  <p className="text-[10px] text-neutral-500 dark:text-neutral-400">
                    Review ideas shared by layout members.
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void loadEntries()}
                  disabled={loadingEntries}
                  className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  aria-label="Refresh pitch submissions"
                >
                  <RefreshCw className={`h-4 w-4 ${loadingEntries ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                  aria-label="Close Pitch Bank"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>

            <div className="space-y-3 overflow-y-auto p-3 sm:p-4">
              {entriesError && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                  {entriesError}
                </p>
              )}
              {loadingEntries ? (
                <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">Loading pitches…</p>
              ) : entries.length === 0 && !entriesError ? (
                <p className="py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">No pitches have been submitted yet.</p>
              ) : (
                entries.map(entry => (
                  <article
                    key={entry.id}
                    className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-700 dark:bg-neutral-800/60"
                  >
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-bold text-neutral-800 dark:text-neutral-100">{entry.authorName}</p>
                        <time dateTime={entry.createdAt} className="text-[9px] text-neutral-500 dark:text-neutral-400">
                          {new Date(entry.createdAt).toLocaleString()}
                        </time>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDelete(entry)}
                        disabled={deletingId !== null}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[9px] font-bold text-rose-700 hover:bg-rose-50 disabled:cursor-wait disabled:opacity-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        aria-label={`Delete pitch from ${entry.authorName}`}
                      >
                        <Trash2 className="h-3 w-3" />
                        {deletingId === entry.id ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-neutral-700 dark:text-neutral-200">
                      {entry.pitch}
                    </p>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
