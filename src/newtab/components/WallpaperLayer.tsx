import { useEffect, useRef, useState } from 'react';
import { getAssetUrl } from '../../shared/storage';
import { getWallpaperBlob } from '../../shared/wallpaperDb';
import { useAppStore } from '../store/useAppStore';

interface ActiveLayer {
  id: string;
  src: string;
  isObjectUrl: boolean;
}

/**
 * Full-bleed wallpaper renderer layered directly over the Frame-0 `#boot-lqip` div.
 * Reads cached Bing blobs from IndexedDB and deterministically revokes old Object URLs
 * via `URL.revokeObjectURL()` to prevent memory leaks on wallpaper switching.
 */
export function WallpaperLayer() {
  const activeWallpaperId = useAppStore((s) => s.activeWallpaperId);
  const wallpaperCatalog = useAppStore((s) => s.wallpaperCatalog);
  const activeItem =
    wallpaperCatalog.find((w) => w.id === activeWallpaperId) ?? wallpaperCatalog[0];

  const [layer, setLayer] = useState<ActiveLayer | null>(null);
  const [loaded, setLoaded] = useState(false);
  const activeObjectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeItem) return;

    let cancelled = false;
    let newlyCreatedObjectUrl: string | null = null;

    const loadWallpaper = async () => {
      let resolvedSrc = '';
      let isObjectUrl = false;

      if (activeItem.source === 'fallback') {
        resolvedSrc = getAssetUrl(activeItem.imageUrl);
      } else {
        const blob = await getWallpaperBlob(activeItem.id);
        if (cancelled) return;
        if (blob) {
          resolvedSrc = URL.createObjectURL(blob);
          newlyCreatedObjectUrl = resolvedSrc;
          isObjectUrl = true;
        } else if (activeItem.source === 'custom' || !activeItem.imageUrl) {
          resolvedSrc = getAssetUrl('wallpapers/uyuni-bolivia.webp');
        } else {
          // Display remote image immediately while SW caches blob into IndexedDB
          resolvedSrc = activeItem.imageUrl;
          if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
            void chrome.runtime
              .sendMessage({ type: 'PREFETCH_WALLPAPER_BLOB', wallpaperId: activeItem.id })
              .catch(() => {});
          }
        }
      }

      // Pre-decode image off-screen so transition has zero blank frame
      const preloader = new Image();
      preloader.src = resolvedSrc;
      try {
        await preloader.decode();
      } catch {
        // If remote image fails offline, fall back to bundled Uyuni wallpaper
        if (cancelled) return;
        if (newlyCreatedObjectUrl) {
          URL.revokeObjectURL(newlyCreatedObjectUrl);
          newlyCreatedObjectUrl = null;
        }
        resolvedSrc = getAssetUrl('wallpapers/uyuni-bolivia.webp');
        isObjectUrl = false;
      }

      if (cancelled) {
        if (newlyCreatedObjectUrl) {
          URL.revokeObjectURL(newlyCreatedObjectUrl);
        }
        return;
      }

      const previousObjectUrl = activeObjectUrlRef.current;
      activeObjectUrlRef.current = isObjectUrl ? resolvedSrc : null;

      setLoaded(false);
      setLayer({ id: activeItem.id, src: resolvedSrc, isObjectUrl });

      // Defer frame to trigger crisp fade-in over the LQIP backdrop
      requestAnimationFrame(() => {
        if (!cancelled) setLoaded(true);
      });

      if (previousObjectUrl && previousObjectUrl !== resolvedSrc) {
        URL.revokeObjectURL(previousObjectUrl);
      }
    };

    void loadWallpaper();

    return () => {
      cancelled = true;
    };
  }, [activeItem?.id, activeItem?.imageUrl, activeItem?.source]);

  // Final cleanup on unmount
  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {layer && (
        <img
          key={layer.id}
          src={layer.src}
          alt=""
          decoding="async"
          fetchPriority="high"
          className={`h-full w-full object-cover object-center transition-opacity duration-500 ease-out ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      <div className="wallpaper-scrim absolute inset-0" />
    </div>
  );
}
