// Zero-import synchronous Frame-0 boot script (MV3 CSP compliant via external script).
// Reads cached LQIP & Photo Match palette from localStorage before first paint.
(() => {
  const BOOT_KEY = 'montis_boot_v1';
  try {
    const raw = window.localStorage.getItem(BOOT_KEY);
    if (!raw) return;
    const snap = JSON.parse(raw) as {
      lqip?: string;
      h?: number;
      c?: number;
      l?: number;
      wallL?: number;
      panelAlpha?: number;
      pillAlpha?: number;
      scrimAlpha?: number;
      reducedTransparency?: boolean;
      fontChoice?: string;
    };

    const root = document.documentElement;
    const style = root.style;

    if (typeof snap.lqip === 'string' && snap.lqip.startsWith('data:image/')) {
      style.setProperty('--boot-lqip', `url("${snap.lqip}")`);
      root.dataset.hasLqip = 'true';
    }
    if (typeof snap.h === 'number' && Number.isFinite(snap.h)) {
      style.setProperty('--pm-h', snap.h.toFixed(1));
    }
    if (typeof snap.c === 'number' && Number.isFinite(snap.c)) {
      style.setProperty('--pm-c', snap.c.toFixed(4));
    }
    if (typeof snap.l === 'number' && Number.isFinite(snap.l)) {
      style.setProperty('--pm-l', snap.l.toFixed(3));
    }
    if (typeof snap.wallL === 'number' && Number.isFinite(snap.wallL)) {
      style.setProperty('--pm-wall-l', snap.wallL.toFixed(3));
    }
    if (typeof snap.panelAlpha === 'number' && Number.isFinite(snap.panelAlpha)) {
      style.setProperty('--glass-panel-alpha', snap.panelAlpha.toFixed(3));
    }
    if (typeof snap.pillAlpha === 'number' && Number.isFinite(snap.pillAlpha)) {
      style.setProperty('--glass-pill-alpha', snap.pillAlpha.toFixed(3));
    }
    if (typeof snap.scrimAlpha === 'number' && Number.isFinite(snap.scrimAlpha)) {
      style.setProperty('--scrim-alpha', snap.scrimAlpha.toFixed(3));
    }
    if (snap.reducedTransparency) {
      root.dataset.reducedTransparency = 'true';
    }
    if (typeof snap.fontChoice === 'string' && snap.fontChoice) {
      root.dataset.font = snap.fontChoice;
    }
  } catch {
    // Ignore corrupt localStorage snapshot; app will regenerate it on mount.
  }
})();
