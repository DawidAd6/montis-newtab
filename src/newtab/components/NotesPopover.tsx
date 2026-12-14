import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { MarkdownPreview, toggleMarkdownCheckboxLine } from '../lib/markdown';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface NotesPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

type NoteMode = 'edit' | 'preview';

export function NotesPopover({ isOpen, onClose }: NotesPopoverProps) {
  const notes = useAppStore((s) => s.notes);
  const activeNoteId = useAppStore((s) => s.activeNoteId);
  const addNote = useAppStore((s) => s.addNote);
  const updateNote = useAppStore((s) => s.updateNote);
  const deleteNote = useAppStore((s) => s.deleteNote);
  const selectNote = useAppStore((s) => s.selectNote);

  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];

  const panelRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const localEditTimestampRef = useRef<number>(0);
  const lastSyncedNoteIdRef = useRef<string | null>(activeNote?.id ?? null);
  const pendingDraftRef = useRef<{ noteId: string; title: string; content: string } | null>(null);

  const [mode, setMode] = useState<NoteMode>('edit');
  const [draftTitle, setDraftTitle] = useState(activeNote?.title ?? '');
  const [draftContent, setDraftContent] = useState(activeNote?.content ?? '');

  const flushNow = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (pending) {
      pendingDraftRef.current = null;
      await updateNote(pending.noteId, { title: pending.title, content: pending.content });
    }
  }, [updateNote]);

  // Keep draft synchronized when switching notes (including via another tab) or receiving newer multi-tab updates
  useEffect(() => {
    if (!activeNote) return;
    const switchedNote = lastSyncedNoteIdRef.current !== activeNote.id;
    if (switchedNote) {
      lastSyncedNoteIdRef.current = activeNote.id;
      localEditTimestampRef.current = 0;
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
      return;
    }
    if (activeNote.updatedAt >= localEditTimestampRef.current && !pendingDraftRef.current) {
      setDraftTitle(activeNote.title);
      setDraftContent(activeNote.content);
    }
  }, [activeNote?.id, activeNote?.updatedAt, activeNote?.title, activeNote?.content]);

  // Flush any pending edit when closing popover or unmounting
  useEffect(() => {
    if (!isOpen) {
      void flushNow();
    }
    return () => {
      void flushNow();
    };
  }, [isOpen, flushNow]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest('[data-notes-trigger="true"]')) return;
      void flushNow();
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void flushNow();
        onClose();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, flushNow]);

  if (!isOpen || !activeNote) return null;

  const scheduleSave = (noteId: string, title: string, content: string) => {
    localEditTimestampRef.current = Date.now();
    pendingDraftRef.current = { noteId, title, content };
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const pending = pendingDraftRef.current;
      if (!pending) return;
      pendingDraftRef.current = null;
      void updateNote(pending.noteId, { title: pending.title, content: pending.content });
    }, 220);
  };

  const handleTitleChange = (nextTitle: string) => {
    setDraftTitle(nextTitle);
    scheduleSave(activeNote.id, nextTitle, draftContent);
  };

  const handleContentChange = (nextContent: string) => {
    setDraftContent(nextContent);
    scheduleSave(activeNote.id, draftTitle, nextContent);
  };

  const handleToggleCheckbox = (lineIndex: number) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const updated = toggleMarkdownCheckboxLine(draftContent, lineIndex);
    setDraftContent(updated);
    pendingDraftRef.current = null;
    localEditTimestampRef.current = Date.now();
    void updateNote(activeNote.id, { content: updated });
  };

  const handleSwitchNote = async (noteId: string) => {
    await flushNow();
    localEditTimestampRef.current = 0;
    lastSyncedNoteIdRef.current = noteId;
    const target = notes.find((n) => n.id === noteId);
    if (target) {
      setDraftTitle(target.title);
      setDraftContent(target.content);
    }
    await selectNote(noteId);
  };

  const handleCreateNote = async () => {
    await flushNow();
    localEditTimestampRef.current = 0;
    setMode('edit');
    await addNote();
  };

  return createPortal(
    <div ref={panelRef} className="fixed right-4 bottom-14 z-40 xl:right-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex max-h-[calc(100vh-88px)] w-[344px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[392px]"
      >
        {/* Header */}
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">Notes</h2>
            <p className="text-[11px] text-white/68">Markdown · Auto-saved locally</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCreateNote()}
              aria-label="New note"
              title="New note"
              className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                void flushNow();
                onClose();
              }}
              aria-label="Close notes panel"
              title="Close"
              className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Note tabs + Edit/Preview segmented switcher */}
        <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
          <div className="glass-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pb-0.5">
            {notes.map((note) => {
              const isSelected = note.id === activeNote.id;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => void handleSwitchNote(note.id)}
                  className={`max-w-[120px] shrink-0 cursor-pointer truncate rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? 'bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.34)]'
                      : 'text-white/72 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {note.title.trim() || 'Untitled'}
                </button>
              );
            })}
          </div>

          <div className="glass-segmented shrink-0" role="tablist" aria-label="Note view mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'edit'}
              onClick={() => setMode('edit')}
              className={`glass-segmented__btn cursor-pointer px-2.5 py-0.5 text-[11px] font-medium ${
                mode === 'edit' ? 'glass-segmented__btn--active' : ''
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview'}
              onClick={() => {
                void flushNow();
                setMode('preview');
              }}
              className={`glass-segmented__btn cursor-pointer px-2.5 py-0.5 text-[11px] font-medium ${
                mode === 'preview' ? 'glass-segmented__btn--active' : ''
              }`}
            >
              Preview
            </button>
          </div>
        </div>

        {/* Note title + delete */}
        <div className="mb-2.5 flex shrink-0 items-center gap-1.5">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={() => void flushNow()}
            placeholder="Note title..."
            maxLength={80}
            className="glass-field min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs font-medium text-white"
          />
          <button
            type="button"
            onClick={() => {
              if (saveTimerRef.current !== null) {
                window.clearTimeout(saveTimerRef.current);
                saveTimerRef.current = null;
              }
              pendingDraftRef.current = null;
              localEditTimestampRef.current = 0;
              void deleteNote(activeNote.id);
            }}
            aria-label={notes.length > 1 ? 'Delete note' : 'Clear note'}
            title={notes.length > 1 ? 'Delete note' : 'Clear note'}
            className="glass-icon-btn flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/75 hover:bg-red-500/25 hover:text-red-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Markdown Editor or Live Preview */}
        {mode === 'edit' ? (
          <textarea
            value={draftContent}
            onChange={(e) => handleContentChange(e.target.value)}
            onBlur={() => void flushNow()}
            placeholder="Write in Markdown (# Heading, **bold**, - [ ] checklist, `code`)..."
            rows={10}
            className="glass-field glass-scroll min-h-[210px] max-h-[42vh] w-full resize-none rounded-2xl p-3 text-xs leading-relaxed text-white"
          />
        ) : (
          <div className="glass-scroll min-h-[210px] max-h-[42vh] overflow-y-auto rounded-2xl bg-black/14 p-3">
            <MarkdownPreview
              content={draftContent}
              onToggleCheckbox={handleToggleCheckbox}
            />
          </div>
        )}
      </GlassSurface>
    </div>,
    document.body
  );
}
