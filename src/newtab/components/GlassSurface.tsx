import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { useLiquidGlassRegistry } from './LiquidGlassRegistry';

export type GlassVariant = 'panel' | 'pill' | 'button';

export interface GlassSurfaceProps extends HTMLAttributes<HTMLElement> {
  variant: GlassVariant;
  as?: ElementType;
  interactive?: boolean;
  active?: boolean;
  /** Disable SVG refraction on a specific pill/button if needed */
  disableRefraction?: boolean;
  children?: ReactNode;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
}

/**
 * macOS Tahoe Liquid Glass surface primitive (Chromium-native).
 * - `panel`: crisp blur(12px) saturate(200%) brightness(1.08) + bezel-only SVG edge refraction
 *   (strictly outer ~12px rim, 100% flat sharp interior) + directional specular rim.
 * - `pill` / `button`: light blur(8px) saturate(210%) + proportional bezel-only SVG refraction.
 * - Automatically falls back to pure lightweight CSS blur in Reduced Transparency / Performance Mode.
 */
export const GlassSurface = forwardRef<HTMLElement, GlassSurfaceProps>(function GlassSurface(
  {
    variant,
    as,
    interactive = false,
    active = false,
    disableRefraction = false,
    className = '',
    style,
    children,
    ...rest
  },
  forwardedRef
) {
  const Component: ElementType = as ?? (variant === 'button' ? 'button' : 'div');
  const localRef = useRef<HTMLElement | null>(null);
  const { enabled, registerGeometry } = useLiquidGlassRegistry();
  const [filterId, setFilterId] = useState<string | null>(null);

  const shouldRefract = enabled && !disableRefraction;

  useEffect(() => {
    if (!shouldRefract) {
      setFilterId(null);
      return;
    }

    const node = localRef.current;
    if (!node) return;

    const measure = () => {
      // Prefer untransformed layout dimensions so entrance animations (`scale(0.97)`)
      // do not permanently register a shrunken displacement map.
      const rect = node.getBoundingClientRect();
      const width = node.offsetWidth || rect.width;
      const height = node.offsetHeight || rect.height;
      if (width < 16 || height < 16) return;
      const computed = window.getComputedStyle(node);
      const fallbackRadius = variant === 'panel' ? 24 : variant === 'pill' ? 999 : 12;
      const parsedRadius = parseFloat(computed.borderTopLeftRadius) || fallbackRadius;
      const id = registerGeometry(width, height, parsedRadius);
      setFilterId(id);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [shouldRefract, variant, registerGeometry]);

  const setRefs = (el: HTMLElement | null) => {
    localRef.current = el;
    if (typeof forwardedRef === 'function') {
      forwardedRef(el);
    } else if (forwardedRef) {
      forwardedRef.current = el;
    }
  };

  const baseBackdrop =
    variant === 'panel'
      ? 'blur(12px) saturate(200%) brightness(1.08)'
      : 'blur(8px) saturate(210%) brightness(1.05)';

  const mergedStyle: CSSProperties = {
    ...style,
    ...(shouldRefract && filterId
      ? ({ '--lg-backdrop': `${baseBackdrop} url(#${filterId})` } as CSSProperties)
      : undefined),
  };

  const classes = [
    'glass-surface',
    `glass-surface--${variant}`,
    interactive ? 'glass-surface--interactive' : '',
    active ? 'glass-surface--active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Component ref={setRefs} className={classes} style={mergedStyle} {...rest}>
      {children}
    </Component>
  );
});
