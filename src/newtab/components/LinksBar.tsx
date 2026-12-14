import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ExternalLink,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { QuickLink } from '../../shared/types';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

function getChromeFaviconUrl(pageUrl: string, size = 32): string {
  try {
    const base = chrome.runtime.getURL('/_favicon/');
    const url = new URL(base);
    url.searchParams.set('pageUrl', pageUrl);
    url.searchParams.set('size', String(size));
    return url.toString();
  } catch {
    return '';
  }
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function FaviconTile({ link }: { link: QuickLink }) {
  const [failed, setFailed] = useState(false);
  const faviconSrc = getChromeFaviconUrl(link.url, 32);
  const monogram = (link.title.trim()[0] || '?').toUpperCase();

  useEffect(() => {
    setFailed(false);
  }, [faviconSrc]);

  return (
    <span className="link-tile-glass flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg group-hover:scale-105">
      {!failed && faviconSrc ? (
        <img
          src={faviconSrc}
          alt=""
          width={18}
          height={18}
          className="h-[18px] w-[18px] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-xs font-semibold text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.35)]">
          {monogram}
        </span>
      )}
    </span>
  );
}

interface LinksBarProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}

export function LinksBar({ isOpen, onToggle, onClose }: LinksBarProps) {
  const links = useAppStore((s) => s.links);
  const openInNewTab = useAppStore((s) => s.settings.linksOpenInNewTab);
  const addLink = useAppStore((s) => s.addLink);
  const updateLink = useAppStore((s) => s.updateLink);
  const removeLink = useAppStore((s) => s.removeLink);
  const reorderLinks = useAppStore((s) => s.reorderLinks);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number }>({
    top: 68,
    left: 16,
  });

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Add/edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      setAnchorPos({
        top: Math.round(rect.bottom + 10),
        left: Math.max(16, Math.round(rect.left)),
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const resetForm = () => {
    setEditingId(null);
    setTitleInput('');
    setUrlInput('');
    setFormError(null);
  };

  const startEdit = (link: QuickLink) => {
    setEditingId(link.id);
    setTitleInput(link.title);
    setUrlInput(link.url);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const ok = editingId
      ? await updateLink(editingId, titleInput, urlInput)
      : await addLink(titleInput, urlInput);

    if (!ok) {
      setFormError('Enter a title and a valid http/https URL.');
      return;
    }
    resetForm();
  };

  const handleDragStart = (index: number) => (e: DragEvent) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (index: number) => (e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (index: number) => (e: DragEvent) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== index) {
      void reorderLinks(dragIndex, index);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className="flex max-w-full items-start">
      <nav
        aria-label="Quick links"
        className="pointer-events-auto flex w-fit max-w-full items-start gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none]"
      >
        {/* Links trigger */}
        <button
          ref={triggerRef}
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          title="Manage Links"
          className="group flex w-11 shrink-0 cursor-pointer flex-col items-center gap-1 rounded-lg py-0.5 text-white/90 transition hover:text-white"
        >
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
              isOpen
                ? 'link-tile-glass bg-white/24 text-white'
                : 'bg-transparent group-hover:bg-white/14'
            }`}
          >
            <ExternalLink className="h-[18px] w-[18px] stroke-[1.75] drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]" />
          </span>
          <span className="max-w-[46px] truncate text-[11px] font-medium leading-tight text-white/88 [text-shadow:var(--text-shadow-subtle)]">
            Links
          </span>
        </button>

        {/* Pinned shortcuts with translucent glass tiles + native Chrome favicons + drag-and-drop */}
        {links.map((link, index) => (
          <a
            key={link.id}
            href={link.url}
            target={openInNewTab ? '_blank' : '_self'}
            rel={openInNewTab ? 'noopener noreferrer' : undefined}
            draggable
            onDragStart={handleDragStart(index)}
            onDragOver={handleDragOver(index)}
            onDrop={handleDrop(index)}
            onDragEnd={handleDragEnd}
            title={`${link.title} — ${getHostname(link.url)}`}
            className={`group flex w-11 shrink-0 flex-col items-center gap-1 rounded-lg py-0.5 transition ${
              dragIndex === index ? 'opacity-45' : 'opacity-100'
            } ${dragOverIndex === index && dragIndex !== index ? 'ring-1 ring-white/70' : ''}`}
          >
            <FaviconTile link={link} />
            <span className="max-w-[46px] truncate text-[11px] font-medium leading-tight text-white/88 [text-shadow:var(--text-shadow-subtle)] group-hover:text-white">
              {link.title}
            </span>
          </a>
        ))}
      </nav>

      {/* Portaled Liquid Glass Links Manager Popover (100% out of document flow) */}
      {isOpen &&
        createPortal(
          <div
            ref={popoverRef}
            className="fixed z-40"
            style={{ top: anchorPos.top, left: anchorPos.left }}
          >
            <GlassSurface
              variant="panel"
              className="animate-glass-in flex w-[312px] max-w-[calc(100vw-32px)] flex-col p-3.5 xl:w-[320px]"
              style={{ maxHeight: `calc(100vh - ${anchorPos.top + 16}px)` }}
            >
              <div className="mb-3 flex shrink-0 items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold tracking-tight text-white">Links</h2>
                  <p className="text-[11px] text-white/68">Drag to reorder</p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close links panel"
                  title="Close"
                  className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Link list (transparent rows, hairline 0.08 separator, hover highlight) */}
              <ul className="glass-scroll mb-3 min-h-0 max-h-56 flex-1 overflow-y-auto pr-1">
                {links.length === 0 ? (
                  <li className="px-3 py-4 text-center text-xs text-white/70">
                    No links yet. Add your first shortcut below.
                  </li>
                ) : (
                  links.map((link, index) => (
                    <li
                      key={link.id}
                      draggable
                      onDragStart={handleDragStart(index)}
                      onDragOver={handleDragOver(index)}
                      onDrop={handleDrop(index)}
                      onDragEnd={handleDragEnd}
                      className={`glass-list-row group flex items-center gap-2 rounded-lg px-2 py-2 ${
                        editingId === link.id ? 'glass-list-row--active' : ''
                      } ${dragIndex === index ? 'opacity-45' : ''} ${
                        dragOverIndex === index && dragIndex !== index ? 'ring-1 ring-white/60' : ''
                      }`}
                    >
                      <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-white/45 active:cursor-grabbing" />
                      <FaviconTile link={link} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-white">{link.title}</div>
                        <div className="truncate text-[10px] text-white/62">
                          {getHostname(link.url)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => startEdit(link)}
                        aria-label={`Edit ${link.title}`}
                        className="cursor-pointer rounded-full p-1.5 text-white/70 transition hover:bg-white/16 hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingId === link.id) resetForm();
                          void removeLink(link.id);
                        }}
                        aria-label={`Delete ${link.title}`}
                        className="cursor-pointer rounded-full p-1.5 text-white/70 transition hover:bg-red-500/25 hover:text-red-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))
                )}
              </ul>

              {/* Add / Edit Form */}
              <form
                onSubmit={(e) => void handleSubmit(e)}
                className="shrink-0 space-y-2 border-t border-white/12 pt-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-white/70">
                    {editingId ? 'Edit Link' : 'New Link'}
                  </span>
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="cursor-pointer text-[11px] text-white/72 hover:text-white"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Label (e.g. YT, GitHub)"
                    maxLength={40}
                    className="glass-field w-full rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com"
                    className="glass-field w-full rounded-xl px-3 py-1.5 text-xs text-white"
                  />
                </div>

                {formError && <p className="text-[11px] text-red-200">{formError}</p>}

                <button
                  type="submit"
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/18 px-3 py-2 text-xs font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.32)] transition hover:bg-white/26 active:scale-[0.98]"
                >
                  {editingId ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Save Changes
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Add Link
                    </>
                  )}
                </button>
              </form>
            </GlassSurface>
          </div>,
          document.body
        )}
    </div>
  );
}
