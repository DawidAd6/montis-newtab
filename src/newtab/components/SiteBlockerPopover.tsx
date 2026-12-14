import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Plus, Shield, ShieldCheck, Trash2, X } from 'lucide-react';
import { formatCountdown } from '../../shared/pomodoro';
import {
  getSiteBlockerReasonLabel,
  getSiteBlockerStatus,
  SUGGESTED_BLOCK_DOMAINS,
} from '../../shared/siteBlocker';
import { useAppStore } from '../store/useAppStore';
import { GlassSurface } from './GlassSurface';

interface SiteBlockerPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SiteBlockerPopover({ isOpen, onClose }: SiteBlockerPopoverProps) {
  const settings = useAppStore((s) => s.settings);
  const pomodoro = useAppStore((s) => s.pomodoro);
  const siteBlocker = useAppStore((s) => s.siteBlocker);
  const blockerSetAlwaysOn = useAppStore((s) => s.blockerSetAlwaysOn);
  const blockerSetAutoFocus = useAppStore((s) => s.blockerSetAutoFocus);
  const blockerAddDomain = useAppStore((s) => s.blockerAddDomain);
  const blockerToggleDomain = useAppStore((s) => s.blockerToggleDomain);
  const blockerRemoveDomain = useAppStore((s) => s.blockerRemoveDomain);
  const blockerClearSnooze = useAppStore((s) => s.blockerClearSnooze);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const [domainInput, setDomainInput] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest('[data-blocker-trigger="true"]')) return;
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

  useEffect(() => {
    if (!isOpen) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  if (!isOpen) return null;

  const status = getSiteBlockerStatus({ settings, pomodoro, siteBlocker }, now);
  const existingSet = new Set(siteBlocker.domains.map((d) => d.domain));
  const suggestions = SUGGESTED_BLOCK_DOMAINS.filter((d) => !existingSet.has(d));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) return;
    setFeedback(null);
    const res = await blockerAddDomain(domainInput);
    if (res.ok) {
      setDomainInput('');
    } else {
      setFeedback({ kind: 'err', text: res.error || 'Invalid domain.' });
    }
  };

  return createPortal(
    <div ref={panelRef} className="fixed right-4 bottom-14 z-40 xl:right-5">
      <GlassSurface
        variant="panel"
        className="animate-glass-in flex max-h-[calc(100vh-84px)] w-[336px] max-w-[calc(100vw-32px)] flex-col p-4 xl:w-[372px]"
      >
        {/* Header */}
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold tracking-tight text-white">Site Blocker</h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  status.active && status.activeDomains.length > 0
                    ? 'bg-emerald-400/22 text-emerald-100'
                    : 'bg-white/12 text-white/75'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status.active && status.activeDomains.length > 0
                      ? 'bg-emerald-300'
                      : 'bg-white/50'
                  }`}
                />
                {getSiteBlockerReasonLabel(status.reason)}
              </span>
            </div>
            <p className="text-[11px] text-white/66">
              {status.active && status.activeDomains.length > 0
                ? `Blocking ${status.activeDomains.length} ${status.activeDomains.length === 1 ? 'domain' : 'domains'} (main frame only)`
                : `${siteBlocker.domains.length} ${siteBlocker.domains.length === 1 ? 'site' : 'sites'} configured`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Site Blocker"
            title="Close"
            className="glass-icon-btn flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white/90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Mode Switches */}
        <div className="mb-3 shrink-0 divide-y divide-white/[0.08] rounded-2xl bg-black/18 px-3 py-1">
          <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white/95">Always On</div>
              <div className="text-[11px] text-white/62">
                Block enabled domains continuously
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={siteBlocker.alwaysOn}
              onClick={() => void blockerSetAlwaysOn(!siteBlocker.alwaysOn)}
              className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
                siteBlocker.alwaysOn
                  ? 'bg-[var(--pm-accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                  : 'bg-white/18'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                  siteBlocker.alwaysOn ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white/95">
                Auto-block during Focus
              </div>
              <div className="text-[11px] text-white/62">
                Active in Pomodoro Focus &amp; Focus Mode; lifted on breaks
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={siteBlocker.autoBlockOnFocus}
              onClick={() => void blockerSetAutoFocus(!siteBlocker.autoBlockOnFocus)}
              className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
                siteBlocker.autoBlockOnFocus
                  ? 'bg-[var(--pm-accent)] shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                  : 'bg-white/18'
              }`}
            >
              <span
                className={`block h-4 w-4 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                  siteBlocker.autoBlockOnFocus ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </button>
          </label>
        </div>

        {/* Add Domain Input */}
        <form onSubmit={(e) => void handleSubmit(e)} className="mb-2.5 flex shrink-0 gap-1.5">
          <input
            type="text"
            value={domainInput}
            onChange={(e) => {
              setDomainInput(e.target.value);
              if (feedback) setFeedback(null);
            }}
            placeholder="Add domain (e.g. youtube.com)"
            className="glass-field min-w-0 flex-1 rounded-xl px-3 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            disabled={!domainInput.trim()}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-white/22 px-3 py-1.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:bg-white/30 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </form>

        {feedback && (
          <div
            role="alert"
            className={`mb-2.5 shrink-0 rounded-xl px-2.5 py-1.5 text-[11px] ${
              feedback.kind === 'ok'
                ? 'bg-emerald-500/20 text-emerald-100'
                : 'bg-red-500/20 text-red-100'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Quick-Add Suggestions */}
        {suggestions.length > 0 && (
          <div className="mb-3 flex shrink-0 flex-wrap gap-1">
            {suggestions.slice(0, 6).map((domain) => (
              <button
                key={domain}
                type="button"
                onClick={() => void blockerAddDomain(domain)}
                className="cursor-pointer rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] text-white/75 transition hover:bg-white/18 hover:text-white"
              >
                + {domain}
              </button>
            ))}
          </div>
        )}

        {/* Domain List */}
        <div className="glass-scroll min-h-0 flex-1 overflow-y-auto pr-1">
          {siteBlocker.domains.length === 0 ? (
            <div className="flex flex-col items-center rounded-2xl bg-black/15 px-4 py-6 text-center">
              <Shield className="mb-2 h-6 w-6 text-white/45" />
              <p className="text-xs font-medium text-white/80">No domains blocked yet</p>
              <p className="mt-0.5 text-[11px] text-white/55">
                Add distracting sites above to redirect them to your Liquid Glass focus screen.
              </p>
            </div>
          ) : (
            <ul>
              {siteBlocker.domains.map((item) => {
                const snoozeExpiry = siteBlocker.snoozedUntil[item.domain];
                const isSnoozed = typeof snoozeExpiry === 'number' && snoozeExpiry > now;
                const isEffectivelyBlocked =
                  status.active && item.enabled && !isSnoozed;

                return (
                  <li
                    key={item.id}
                    className="glass-list-row flex items-center justify-between gap-2 rounded-xl px-2.5 py-2"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                          isEffectivelyBlocked
                            ? 'bg-emerald-400/20 text-emerald-200'
                            : 'bg-white/10 text-white/55'
                        }`}
                      >
                        {isEffectivelyBlocked ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <Shield className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div
                          className={`truncate text-xs font-medium ${
                            item.enabled ? 'text-white/95' : 'text-white/50 line-through'
                          }`}
                        >
                          {item.domain}
                        </div>
                        {isSnoozed ? (
                          <div className="flex items-center gap-1.5 text-[10px] text-amber-200">
                            <Clock className="h-2.5 w-2.5" />
                            <span className="tabular-nums">
                              Snoozed · {formatCountdown(snoozeExpiry - now)}
                            </span>
                            <button
                              type="button"
                              onClick={() => void blockerClearSnooze(item.domain)}
                              className="cursor-pointer underline decoration-amber-200/60 hover:text-white"
                            >
                              Re-block
                            </button>
                          </div>
                        ) : (
                          <div className="text-[10px] text-white/52">
                            ||{item.domain}^ · main_frame
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.enabled}
                        aria-label={`Toggle blocking for ${item.domain}`}
                        onClick={() => void blockerToggleDomain(item.id)}
                        className={`relative h-4 w-7 cursor-pointer rounded-full transition-colors ${
                          item.enabled ? 'bg-[var(--pm-accent)]' : 'bg-white/18'
                        }`}
                      >
                        <span
                          className={`block h-3 w-3 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                            item.enabled ? 'translate-x-[14px]' : 'translate-x-[2px]'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => void blockerRemoveDomain(item.id)}
                        aria-label={`Remove ${item.domain}`}
                        title="Remove domain"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-white/55 transition hover:bg-red-500/25 hover:text-red-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </GlassSurface>
    </div>,
    document.body
  );
}
