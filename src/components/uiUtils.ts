import { useEffect, useState } from 'react';
import type { CameraMode } from '../engine/cameraController';

export interface CameraModeOption {
  mode: CameraMode;
  label: string;
  desc: string;
}

export const CAMERA_MODE_OPTIONS: readonly CameraModeOption[] = [
  { mode: 'discrete-640', label: '标准双层视角', desc: '上下层整页平滑切换（推荐）' },
  { mode: 'follow-580', label: '紧凑跟球视角', desc: '小屏放大 10% · 轻度随球移动' },
  { mode: 'continuous', label: '连续跟球视角', desc: '镜头全程平滑追踪弹珠' },
];

/**
 * Copies text to clipboard using modern Clipboard API with legacy textarea fallback.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below (iOS Safari non-secure context or permission denied)
  }
  try {
    if (typeof document === 'undefined') return false;
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Delays enabling a destructive confirmation button for `delayMs` after it appears
 * to prevent accidental double-tap confirmations.
 */
export const CONFIRM_GUARD_DELAY_MS = 400;

export function useDelayedConfirm(active: boolean, delayMs = CONFIRM_GUARD_DELAY_MS): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!active) {
      setReady(false);
      return;
    }
    setReady(false);
    const timer = window.setTimeout(() => setReady(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);

  return ready;
}

/**
 * Closes a modal when the user presses Escape (skipping when typing in form controls if desired).
 */
export function useModalEscape(onClose: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, enabled]);
}

/**
 * Detects whether the current client is an iOS/iPadOS touch device where the
 * "Add to iPhone Home Screen" Safari PWA tip is actually relevant.
 */
export function isIosTouchDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosUa = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOsDesktopUa =
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return isIosUa || isIpadOsDesktopUa;
}

/**
 * Post-release protection window (ms) to prevent accidental bottom-right pause taps
 * right after releasing the right-side plunger spring.
 */
export const PLUNGER_PAUSE_GUARD_MS = 140;

/**
 * Returns true when a bottom-right pause tap should be ignored because the player
 * is actively holding/dragging the plunger or just released it within the guard window.
 */
export function shouldIgnorePauseDuringPlunger(
  isPlungerDragging: boolean,
  lastPlungerReleaseAtMs: number | null,
  nowMs: number,
  guardWindowMs = PLUNGER_PAUSE_GUARD_MS,
): boolean {
  if (isPlungerDragging) return true;
  if (lastPlungerReleaseAtMs === null) return false;
  const elapsed = nowMs - lastPlungerReleaseAtMs;
  return elapsed >= 0 && elapsed < guardWindowMs;
}
