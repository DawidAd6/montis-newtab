import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { getLiquidGlassMap, type LiquidGlassMapEntry } from '../lib/liquidGlassMap';

interface LiquidGlassRegistryContextValue {
  enabled: boolean;
  registerGeometry: (width: number, height: number, radius: number) => string | null;
}

const LiquidGlassRegistryContext = createContext<LiquidGlassRegistryContextValue>({
  enabled: false,
  registerGeometry: () => null,
});

interface LiquidGlassProviderProps {
  reducedTransparency: boolean;
  children: ReactNode;
}

/**
 * Renders a single shared, zero-layout SVG filter registry at the document root
 * so multiple pills/buttons with matching geometry share one `<feDisplacementMap>` filter.
 */
export function LiquidGlassProvider({ reducedTransparency, children }: LiquidGlassProviderProps) {
  const [entries, setEntries] = useState<Map<string, LiquidGlassMapEntry>>(() => new Map());
  const enabled = !reducedTransparency;

  const registerGeometry = useCallback(
    (width: number, height: number, radius: number): string | null => {
      if (!enabled || width < 16 || height < 16) return null;
      const entry = getLiquidGlassMap(width, height, radius);
      if (!entry.dataUrl) return null;

      setEntries((prev) => {
        if (prev.has(entry.key)) return prev;
        const next = new Map(prev);
        next.set(entry.key, entry);
        return next;
      });

      return entry.filterId;
    },
    [enabled]
  );

  return (
    <LiquidGlassRegistryContext.Provider value={{ enabled, registerGeometry }}>
      {enabled && entries.size > 0 && (
        <svg
          aria-hidden="true"
          width="0"
          height="0"
          style={{
            position: 'fixed',
            width: 0,
            height: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
          }}
        >
          <defs>
            {Array.from(entries.values()).map((entry) => (
              <filter
                key={entry.filterId}
                id={entry.filterId}
                x="0%"
                y="0%"
                width="100%"
                height="100%"
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  href={entry.dataUrl}
                  x="0%"
                  y="0%"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="displacementMap"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="displacementMap"
                  scale={entry.scale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            ))}
          </defs>
        </svg>
      )}
      {children}
    </LiquidGlassRegistryContext.Provider>
  );
}

export function useLiquidGlassRegistry() {
  return useContext(LiquidGlassRegistryContext);
}
