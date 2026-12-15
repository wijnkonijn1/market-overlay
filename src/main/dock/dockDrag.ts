/**
 * Drag a docked bar to another edge / display, or into the middle to float.
 *
 * While docked, the title bar is NOT a native drag region (moving an AppBar
 * natively made it slide along with the mouse and then snap back). Instead
 * the renderer reports press / release and the main process follows the
 * cursor itself, showing a translucent preview of where the bar will land.
 * The bar itself stays put until the button is released.
 */
import { BrowserWindow, screen } from 'electron';
import type { DockPosition } from '../../shared/types';
import type { Rect } from '../../shared/dockBounds';
import {
  DRAG_START_DISTANCE,
  dropTargetFor,
  dropLabel,
  isNoOpDrop,
  type DropTarget,
} from '../../shared/dockDrag';

export interface DockDragDeps {
  getWindow: () => BrowserWindow | null;
  getSettings: () => { dockPosition: DockPosition; dockThickness: number };
  /** Last floating window size (for the preview and the undocked window). */
  getFloatingSize: () => { width: number; height: number };
  /** Persist + apply the drop: new edge (on a display) or floating at `rect`. */
  applyDrop: (target: DropTarget) => Promise<void>;
  log?: (tag: string, msg: string) => void;
}

const POLL_MS = 16;
/** Safety net if the release never reaches us. */
const MAX_DRAG_MS = 60_000;

let deps: DockDragDeps | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let startCursor: { x: number; y: number } | null = null;
let startedAt = 0;
let active = false;
let target: DropTarget | null = null;
let startDisplayId = 0;
let ghost: BrowserWindow | null = null;
let ghostKey = '';

export function initDockDrag(d: DockDragDeps): void {
  deps = d;
}

export function isDockDragging(): boolean {
  return timer !== null;
}

function ghostHtml(label: string, floating: boolean): string {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    html,body{margin:0;height:100%;background:transparent;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif}
    .g{position:fixed;inset:0;box-sizing:border-box;border:2px solid #2dd4bf;border-radius:${floating ? 10 : 4}px;
       background:rgba(45,212,191,0.16);display:flex;align-items:center;justify-content:center}
    .l{color:#e8eef4;background:rgba(12,18,24,0.85);padding:4px 10px;border-radius:999px;font-size:12px;white-space:nowrap}
  </style></head><body><div class="g"><span class="l">${label}</span></div></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function showGhost(t: DropTarget) {
  const key = `${t.kind}:${t.kind === 'edge' ? t.edge : ''}:${t.displayId}:${t.kind === 'floating' ? '' : JSON.stringify(t.rect)}`;
  try {
    if (!ghost || ghost.isDestroyed()) {
      ghost = new BrowserWindow({
        ...t.rect,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        hasShadow: false,
        resizable: false,
        movable: false,
        focusable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        show: false,
        webPreferences: { sandbox: true, contextIsolation: true },
      });
      ghost.setIgnoreMouseEvents(true);
      ghost.setAlwaysOnTop(true, 'screen-saver');
    }
    ghost.setBounds(t.rect);
    if (key !== ghostKey) {
      ghostKey = key;
      void ghost.loadURL(ghostHtml(dropLabel(t), t.kind === 'floating'));
    }
    if (!ghost.isVisible()) ghost.showInactive();
  } catch (err) {
    deps?.log?.('drag', `preview failed: ${String(err)}`);
  }
}

function hideGhost() {
  ghostKey = '';
  if (ghost && !ghost.isDestroyed()) ghost.hide();
}

/** Close the preview after a drag: a hidden window would keep the app alive on quit. */
function destroyGhost() {
  ghostKey = '';
  if (ghost && !ghost.isDestroyed()) ghost.destroy();
  ghost = null;
}

function poll() {
  if (!deps || !startCursor) return;
  if (Date.now() - startedAt > MAX_DRAG_MS) {
    void endDockDrag(true);
    return;
  }
  const c = screen.getCursorScreenPoint();
  if (!active) {
    if (Math.hypot(c.x - startCursor.x, c.y - startCursor.y) < DRAG_START_DISTANCE) return;
    active = true;
    deps.log?.('drag', `started at ${JSON.stringify(startCursor)}`);
  }
  const s = deps.getSettings();
  const display = screen.getDisplayNearestPoint(c);
  target = dropTargetFor(
    c,
    { id: display.id, bounds: display.bounds, workArea: display.workArea },
    { position: s.dockPosition, thickness: s.dockThickness, displayId: startDisplayId },
    deps.getFloatingSize()
  );
  // No preview while the drop would change nothing.
  if (isNoOpDrop(target, { position: s.dockPosition, displayId: startDisplayId })) hideGhost();
  else showGhost(target);
}

/** Press on the title bar of a docked bar. Returns false when not docked. */
export function startDockDrag(): boolean {
  if (!deps) return false;
  const s = deps.getSettings();
  const win = deps.getWindow();
  if (!win || win.isDestroyed() || s.dockPosition === 'floating') return false;
  if (timer) clearInterval(timer);
  startCursor = screen.getCursorScreenPoint();
  startedAt = Date.now();
  active = false;
  target = null;
  startDisplayId = screen.getDisplayMatching(win.getBounds()).id;
  timer = setInterval(poll, POLL_MS);
  return true;
}

/** Release (cancel = Esc / lost capture without a move). */
export async function endDockDrag(cancel = false): Promise<DropTarget | null> {
  if (timer) clearInterval(timer);
  timer = null;
  destroyGhost();
  const d = deps;
  const wasActive = active;
  const t = target;
  active = false;
  target = null;
  startCursor = null;
  if (!d || cancel || !wasActive || !t) return null;
  const s = d.getSettings();
  if (isNoOpDrop(t, { position: s.dockPosition, displayId: startDisplayId })) return null;
  d.log?.('drag', `drop → ${t.kind === 'edge' ? `${t.edge} (display ${t.displayId})` : `floating ${JSON.stringify(t.rect)}`}`);
  await d.applyDrop(t);
  return t;
}

/** For tests/diagnostics: the rect the preview would show. */
export function currentDropRect(): Rect | null {
  return target?.rect ?? null;
}
