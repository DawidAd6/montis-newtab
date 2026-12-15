import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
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

const DRAG_ACTIVATION_PX = 6;
const SETTLE_DURATION_MS = 180;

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

function FaviconTile({ link, lifted = false }: { link: QuickLink; lifted?: boolean }) {
  const [failed, setFailed] = useState(false);
  const faviconSrc = getChromeFaviconUrl(link.url, 32);
  const monogram = (link.title.trim()[0] || '?').toUpperCase();

  useEffect(() => {
    setFailed(false);
  }, [faviconSrc]);

  return (
    <span
      className={`link-tile-glass flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg transition-transform duration-150 ${
        lifted
          ? 'scale-110 shadow-[0_10px_24px_rgba(0,0,0,0.42)] ring-1 ring-white/45'
          : 'group-hover:scale-105'
      }`}
    >
      {!failed && faviconSrc ? (
        <img
          src={faviconSrc}
          alt=""
          width={18}
          height={18}
          draggable={false}
          className="pointer-events-none h-[18px] w-[18px] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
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

interface SlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

interface ActiveDragState {
  axis: 'x' | 'y';
  link: QuickLink;
  startIndex: number;
  targetIndex: number;
  step: number;
  slotRects: SlotRect[];
  x: number;
  y: number;
  width: number;
  height: number;
  settling: boolean;
}

interface PendingPointerDrag {
  axis: 'x' | 'y';
  link: QuickLink;
  startIndex: number;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  grabOffsetX: number;
  grabOffsetY: number;
  activated: boolean;
}

function computeTargetIndex(
  axis: 'x' | 'y',
  floatingCenter: number,
  slotRects: SlotRect[]
): number {
  let closestIndex = 0;
  let minDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < slotRects.length; i++) {
    const slotCenter = axis === 'x' ? slotRects[i].centerX : slotRects[i].centerY;
    const dist = Math.abs(floatingCenter - slotCenter);
    if (dist < minDistance) {
      minDistance = dist;
      closestIndex = i;
    }
  }
  return closestIndex;
}

function getSlotShiftPx(
  index: number,
  startIndex: number,
  targetIndex: number,
  step: number
): number {
  if (index === startIndex) {
    return (targetIndex - startIndex) * step;
  }
  if (startIndex < targetIndex && index > startIndex && index <= targetIndex) {
    return -step;
  }
  if (startIndex > targetIndex && index >= targetIndex && index < startIndex) {
    return step;
  }
  return 0;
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
  const dockItemRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const listItemRefs = useRef<(HTMLLIElement | null)[]>([]);

  const pendingDragRef = useRef<PendingPointerDrag | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);

  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number }>({
    top: 68,
    left: 16,
  });
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);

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
    const handlePointerDownOutside = (e: MouseEvent) => {
      if (activeDragRef.current) return;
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
      if (e.key === 'Escape' && !activeDragRef.current) onClose();
    };
    document.addEventListener('mousedown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Clean up drag listeners and settle timer on unmount
  useEffect(() => {
    return () => {
      clearDragListenersRef.current?.();
      clearDragListenersRef.current = null;
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const clearDragListenersRef = useRef<(() => void) | null>(null);

  const finishDrag = (cancelled = false) => {
    clearDragListenersRef.current?.();
    clearDragListenersRef.current = null;
    pendingDragRef.current = null;

    const current = activeDragRef.current;
    if (!current || current.settling) return;

    const finalTargetIndex = cancelled ? current.startIndex : current.targetIndex;
    const destSlot = current.slotRects[finalTargetIndex] ?? current.slotRects[current.startIndex];

    const settlingState: ActiveDragState = {
      ...current,
      targetIndex: finalTargetIndex,
      x: destSlot.left,
      y: destSlot.top,
      settling: true,
    };
    activeDragRef.current = settlingState;
    setActiveDrag(settlingState);

    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      const fromIndex = settlingState.startIndex;
      const toIndex = settlingState.targetIndex;
      activeDragRef.current = null;
      setActiveDrag(null);
      if (fromIndex !== toIndex) {
        void reorderLinks(fromIndex, toIndex);
      }
    }, SETTLE_DURATION_MS);
  };

  const beginPointerDrag =
    (axis: 'x' | 'y', index: number, link: QuickLink) =>
    (e: ReactPointerEvent<HTMLElement>) => {
      suppressClickRef.current = false;
      // Only primary mouse/touch press without modifier keys, and skip action buttons inside list rows
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (axis === 'y' && (e.target as HTMLElement).closest('button')) return;
      if (links.length < 2 || activeDragRef.current) return;

      const el = e.currentTarget;
      const rect = el.getBoundingClientRect();

      pendingDragRef.current = {
        axis,
        link,
        startIndex: index,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        grabOffsetX: e.clientX - rect.left,
        grabOffsetY: e.clientY - rect.top,
        activated: false,
      };

      const handlePointerMove = (moveEvt: PointerEvent) => {
        const pending = pendingDragRef.current;
        if (!pending || moveEvt.pointerId !== pending.pointerId) return;

        const dx = moveEvt.clientX - pending.startClientX;
        const dy = moveEvt.clientY - pending.startClientY;

        if (!pending.activated) {
          if (Math.hypot(dx, dy) < DRAG_ACTIVATION_PX) return;

          const refList = pending.axis === 'x' ? dockItemRefs.current : listItemRefs.current;
          const slotRects: SlotRect[] = [];
          for (let i = 0; i < links.length; i++) {
            const node = refList[i];
            if (!node) return;
            const r = node.getBoundingClientRect();
            slotRects.push({
              left: r.left,
              top: r.top,
              width: r.width,
              height: r.height,
              centerX: r.left + r.width / 2,
              centerY: r.top + r.height / 2,
            });
          }

          const startSlot = slotRects[pending.startIndex];
          if (!startSlot) return;

          const step =
            slotRects.length > 1
              ? pending.axis === 'x'
                ? slotRects[1].left - slotRects[0].left
                : slotRects[1].top - slotRects[0].top
              : pending.axis === 'x'
                ? startSlot.width + 6
                : startSlot.height;

          pending.activated = true;
          suppressClickRef.current = true;
          window.getSelection()?.removeAllRanges();

          const nextX =
            pending.axis === 'x'
              ? moveEvt.clientX - pending.grabOffsetX
              : startSlot.left;
          const nextY = moveEvt.clientY - pending.grabOffsetY;
          const floatingCenter =
            pending.axis === 'x'
              ? nextX + startSlot.width / 2
              : nextY + startSlot.height / 2;

          const nextState: ActiveDragState = {
            axis: pending.axis,
            link: pending.link,
            startIndex: pending.startIndex,
            targetIndex: computeTargetIndex(pending.axis, floatingCenter, slotRects),
            step,
            slotRects,
            x: nextX,
            y: nextY,
            width: startSlot.width,
            height: startSlot.height,
            settling: false,
          };
          activeDragRef.current = nextState;
          setActiveDrag(nextState);
          return;
        }

        const current = activeDragRef.current;
        if (!current || current.settling) return;

        const nextX =
          current.axis === 'x'
            ? moveEvt.clientX - pending.grabOffsetX
            : current.slotRects[current.startIndex].left;
        const nextY = moveEvt.clientY - pending.grabOffsetY;
        const floatingCenter =
          current.axis === 'x' ? nextX + current.width / 2 : nextY + current.height / 2;
        const targetIndex = computeTargetIndex(current.axis, floatingCenter, current.slotRects);

        const updated: ActiveDragState = {
          ...current,
          x: nextX,
          y: nextY,
          targetIndex,
        };
        activeDragRef.current = updated;
        setActiveDrag(updated);
      };

      const handlePointerUp = (upEvt: PointerEvent) => {
        const pending = pendingDragRef.current;
        if (!pending || upEvt.pointerId !== pending.pointerId) return;

        if (!pending.activated) {
          clearDragListenersRef.current?.();
          clearDragListenersRef.current = null;
          pendingDragRef.current = null;
          return;
        }

        finishDrag(false);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      };

      const handlePointerCancel = () => {
        if (!pendingDragRef.current?.activated) {
          clearDragListenersRef.current?.();
          clearDragListenersRef.current = null;
          pendingDragRef.current = null;
          return;
        }
        finishDrag(true);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
      };

      const handleKeyDown = (keyEvt: KeyboardEvent) => {
        if (keyEvt.key === 'Escape') {
          keyEvt.preventDefault();
          handlePointerCancel();
        }
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
      window.addEventListener('blur', handlePointerCancel);
      window.addEventListener('keydown', handleKeyDown);

      clearDragListenersRef.current = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
        window.removeEventListener('blur', handlePointerCancel);
        window.removeEventListener('keydown', handleKeyDown);
      };
    };

  const handleLinkClick = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  };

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

  const isDockDragging = activeDrag?.axis === 'x';
  const isListDragging = activeDrag?.axis === 'y';

  return (
    <div className="flex max-w-full items-start">
      <nav
        aria-label="Quick links"
        data-links-nav="true"
        className={`pointer-events-auto flex w-fit max-w-full select-none items-start gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] ${
          isDockDragging ? 'cursor-grabbing' : ''
        }`}
      >
        {/* Links trigger */}
        <button
          ref={triggerRef}
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          title="Manage Links"
          className="group flex w-14 shrink-0 cursor-pointer flex-col items-center gap-1 rounded-lg py-0.5 text-white/90 transition hover:text-white"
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
          <span className="max-w-[56px] truncate text-[11px] font-medium leading-tight text-white/88 [text-shadow:var(--text-shadow-subtle)]">
            Links
          </span>
        </button>

        {/* Pinned shortcuts with translucent glass tiles + Android-style live spring reorder */}
        {links.map((link, index) => {
          const isDraggedSlot = isDockDragging && activeDrag.startIndex === index;
          const shiftX = isDockDragging
            ? getSlotShiftPx(index, activeDrag.startIndex, activeDrag.targetIndex, activeDrag.step)
            : 0;

          return (
            <a
              key={link.id}
              ref={(el) => {
                dockItemRefs.current[index] = el;
              }}
              href={link.url}
              target={openInNewTab ? '_blank' : '_self'}
              rel={openInNewTab ? 'noopener noreferrer' : undefined}
              draggable={false}
              onPointerDown={beginPointerDrag('x', index, link)}
              onClick={handleLinkClick}
              title={`${link.title} — ${getHostname(link.url)}`}
              style={
                isDockDragging
                  ? {
                      transform: `translate3d(${shiftX}px, 0, 0)`,
                      transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }
                  : undefined
              }
              className={`group flex w-14 shrink-0 flex-col items-center gap-1 rounded-lg py-0.5 ${
                isDraggedSlot
                  ? 'pointer-events-none bg-white/[0.08] ring-1 ring-white/22'
                  : 'opacity-100'
              }`}
            >
              <div className={isDraggedSlot ? 'opacity-0' : 'contents'}>
                <FaviconTile link={link} />
                <span className="max-w-[56px] truncate text-[11px] font-medium leading-tight text-white/88 [text-shadow:var(--text-shadow-subtle)] group-hover:text-white">
                  {link.title}
                </span>
              </div>
            </a>
          );
        })}
      </nav>

      {/* Floating lifted icon/row overlay for smooth Android-style dragging */}
      {activeDrag &&
        createPortal(
          <div
            aria-hidden="true"
            className="pointer-events-none fixed top-0 left-0 z-50 select-none"
            style={{
              width: activeDrag.width,
              height: activeDrag.height,
              transform: `translate3d(${activeDrag.x}px, ${activeDrag.y}px, 0) scale(${
                activeDrag.settling ? 1 : activeDrag.axis === 'x' ? 1.12 : 1.03
              })`,
              transition: activeDrag.settling
                ? `transform ${SETTLE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
                : 'transform 0ms linear',
              willChange: 'transform',
            }}
          >
            {activeDrag.axis === 'x' ? (
              <div className="flex h-full w-full flex-col items-center gap-1 rounded-lg py-0.5">
                <FaviconTile link={activeDrag.link} lifted />
                <span className="max-w-[56px] truncate text-[11px] font-medium leading-tight text-white [text-shadow:0_2px_8px_rgba(0,0,0,0.55)]">
                  {activeDrag.link.title}
                </span>
              </div>
            ) : (
              <div className="flex h-full w-full items-center gap-2 rounded-lg bg-white/18 px-2 py-2 shadow-[0_12px_28px_rgba(0,0,0,0.38)] ring-1 ring-white/30 backdrop-blur-md">
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-white/80" />
                <FaviconTile link={activeDrag.link} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-white">
                    {activeDrag.link.title}
                  </div>
                  <div className="truncate text-[10px] text-white/70">
                    {getHostname(activeDrag.link.url)}
                  </div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}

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

              {/* Link list (transparent rows, hairline 0.08 separator, live spring reorder) */}
              <ul className="glass-scroll mb-3 min-h-0 max-h-56 flex-1 select-none overflow-y-auto pr-1">
                {links.length === 0 ? (
                  <li className="px-3 py-4 text-center text-xs text-white/70">
                    No links yet. Add your first shortcut below.
                  </li>
                ) : (
                  links.map((link, index) => {
                    const isDraggedRow = isListDragging && activeDrag.startIndex === index;
                    const shiftY = isListDragging
                      ? getSlotShiftPx(
                          index,
                          activeDrag.startIndex,
                          activeDrag.targetIndex,
                          activeDrag.step
                        )
                      : 0;

                    return (
                      <li
                        key={link.id}
                        ref={(el) => {
                          listItemRefs.current[index] = el;
                        }}
                        onPointerDown={beginPointerDrag('y', index, link)}
                        style={
                          isListDragging
                            ? {
                                transform: `translate3d(0, ${shiftY}px, 0)`,
                                transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }
                            : undefined
                        }
                        className={`glass-list-row group flex cursor-grab items-center gap-2 rounded-lg px-2 py-2 active:cursor-grabbing ${
                          editingId === link.id ? 'glass-list-row--active' : ''
                        } ${
                          isDraggedRow
                            ? 'pointer-events-none bg-white/[0.07] ring-1 ring-white/20'
                            : 'opacity-100'
                        }`}
                      >
                        <div className={isDraggedRow ? 'flex w-full items-center gap-2 opacity-0' : 'contents'}>
                          <GripVertical className="h-3.5 w-3.5 shrink-0 text-white/45" />
                          <FaviconTile link={link} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-white">
                              {link.title}
                            </div>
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
                        </div>
                      </li>
                    );
                  })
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
