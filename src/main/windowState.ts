import { BrowserWindow, screen } from 'electron';
import { get, set } from './store';
import type { WindowState } from '../shared/types';

export function loadWindowState(): WindowState {
  return get('window');
}

/**
 * Remember the window's bounds, only while it floats: a docked bar's bounds
 * (full screen height) must not overwrite the floating size, or undocking
 * would give a tall strip.
 */
export function saveWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  if ((get('settings')?.dockPosition ?? 'floating') !== 'floating') return;
  const bounds = win.getBounds();
  set('window', {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    isMaximized: win.isMaximized(),
  });
}

export function attachWindowStateListeners(win: BrowserWindow): void {
  const save = () => saveWindowState(win);
  win.on('resize', save);
  win.on('move', save);
  win.on('maximize', save);
  win.on('unmaximize', save);
}

export function applyAlwaysOnTop(win: BrowserWindow, value: boolean): boolean {
  win.setAlwaysOnTop(Boolean(value), 'floating');
  return win.isAlwaysOnTop();
}

export function applyOpacity(win: BrowserWindow, percent: number): number {
  const opacity = Math.min(1, Math.max(0.2, Number(percent) / 100));
  win.setOpacity(opacity);
  return opacity;
}

/** Last floating size (falls back to the default 420×560). */
export function getFloatingSize(): { width: number; height: number } {
  const w = get('window');
  return {
    width: Math.max(260, Math.min(w?.width ?? 420, 1200)),
    height: Math.max(200, Math.min(w?.height ?? 560, 1400)),
  };
}

/**
 * Bounds for an undocked window: the remembered floating rect when it is
 * still on a connected display, else the floating size centred on `near`.
 */
export function floatingBoundsNear(near: { x: number; y: number; width: number; height: number }) {
  const size = getFloatingSize();
  const w = get('window');
  if (w?.x != null && w?.y != null) {
    const saved = { x: w.x, y: w.y, width: size.width, height: size.height };
    const d = screen.getDisplayMatching(saved).workArea;
    const visible = saved.x < d.x + d.width - 40 && saved.x + saved.width > d.x + 40 && saved.y >= d.y - 10 && saved.y < d.y + d.height - 40;
    if (visible) return saved;
  }
  const wa = screen.getDisplayMatching(near).workArea;
  const cx = near.x + near.width / 2;
  const x = Math.round(Math.min(Math.max(cx - size.width / 2, wa.x), wa.x + wa.width - size.width));
  const y = Math.round(Math.min(Math.max(near.y + 40, wa.y), wa.y + wa.height - size.height));
  return { x, y, width: Math.min(size.width, wa.width), height: Math.min(size.height, wa.height) };
}

export function getDisplayBoundsForWindow(win: BrowserWindow) {
  const bounds = win.getBounds();
  return screen.getDisplayMatching(bounds).bounds;
}
