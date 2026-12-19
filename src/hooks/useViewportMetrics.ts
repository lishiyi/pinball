import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../platform/audio';

export interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  standalone: boolean;
  safeTop: number;
  safeBottom: number;
  safeLeft: number;
  safeRight: number;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return Boolean(nav.standalone) || window.matchMedia('(display-mode: standalone)').matches;
}

export function useViewportMetrics() {
  const safeProbeRef = useRef<HTMLDivElement | null>(null);
  const [isLandscapeBlocked, setIsLandscapeBlocked] = useState(false);
  const [metrics, setMetrics] = useState<ViewportMetrics>({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
    dpr: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
    standalone: detectStandaloneMode(),
    safeTop: 0,
    safeBottom: 0,
    safeLeft: 0,
    safeRight: 0,
  });

  useEffect(() => {
    const readMetrics = () => {
      const probe = safeProbeRef.current;
      const computed = probe ? window.getComputedStyle(probe) : null;
      setMetrics({
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        standalone: detectStandaloneMode(),
        safeTop: computed ? Math.round(parseFloat(computed.paddingTop) || 0) : 0,
        safeBottom: computed ? Math.round(parseFloat(computed.paddingBottom) || 0) : 0,
        safeLeft: computed ? Math.round(parseFloat(computed.paddingLeft) || 0) : 0,
        safeRight: computed ? Math.round(parseFloat(computed.paddingRight) || 0) : 0,
      });
    };

    const landscapeQuery = window.matchMedia('(orientation: landscape) and (max-height: 520px)');
    const syncLandscape = () => {
      const blocked = landscapeQuery.matches;
      setIsLandscapeBlocked(blocked);
      if (blocked) {
        audioEngine.pauseAllForOverlay();
      } else {
        audioEngine.resumeAfterOverlay();
      }
    };

    readMetrics();
    syncLandscape();

    window.addEventListener('resize', readMetrics);
    window.addEventListener('orientationchange', readMetrics);
    landscapeQuery.addEventListener('change', syncLandscape);
    return () => {
      window.removeEventListener('resize', readMetrics);
      window.removeEventListener('orientationchange', readMetrics);
      landscapeQuery.removeEventListener('change', syncLandscape);
    };
  }, []);

  return { safeProbeRef, metrics, isLandscapeBlocked };
}
