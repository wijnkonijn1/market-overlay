import { describe, it, expect, vi, beforeEach } from 'vitest';

const cursor = { x: 1800, y: 15 };
const ghosts: any[] = [];
vi.mock('electron', () => {
  const display = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  class FakeWin {
    bounds: any; visible = false; destroyed = false; url = '';
    constructor(o: any) { this.bounds = { x: o.x, y: o.y, width: o.width, height: o.height }; ghosts.push(this); }
    setIgnoreMouseEvents() {} setAlwaysOnTop() {}
    setBounds(b: any) { this.bounds = b; } getBounds() { return this.bounds; }
    loadURL(u: string) { this.url = u; return Promise.resolve(); }
    isVisible() { return this.visible; } showInactive() { this.visible = true; } hide() { this.visible = false; }
    destroy() { this.destroyed = true; this.visible = false; }
    isDestroyed() { return this.destroyed; }
  }
  return {
    BrowserWindow: FakeWin,
    screen: {
      getCursorScreenPoint: () => ({ ...cursor }),
      getDisplayNearestPoint: () => display,
      getDisplayMatching: () => display,
    },
  };
});

import { initDockDrag, startDockDrag, endDockDrag, isDockDragging } from '../src/main/dock/dockDrag';

/** The preview window is created once and reused. */
const g = () => ghosts[ghosts.length - 1];

describe('dock drag controller', () => {
  let applied: any[];
  let settings: { dockPosition: any; dockThickness: number };
  const bar = { isDestroyed: () => false, getBounds: () => ({ x: 1710, y: 0, width: 210, height: 1080 }) } as any;
  beforeEach(() => {
    vi.useFakeTimers();
    applied = [];
    cursor.x = 1800; cursor.y = 15;
    settings = { dockPosition: 'right', dockThickness: 210 };
    initDockDrag({
      getWindow: () => bar,
      getSettings: () => settings,
      getFloatingSize: () => ({ width: 420, height: 560 }),
      applyDrop: async (t) => { applied.push(t); },
    });
  });

  it('does nothing when floating', () => {
    settings.dockPosition = 'floating';
    expect(startDockDrag()).toBe(false);
  });

  it('a click without movement changes nothing', async () => {
    expect(startDockDrag()).toBe(true);
    vi.advanceTimersByTime(100);
    expect(await endDockDrag()).toBeNull();
    expect(applied).toHaveLength(0);
    expect(isDockDragging()).toBe(false);
  });

  it('dragging to the left edge shows a preview and docks left on release; the bar does not move meanwhile', async () => {
    startDockDrag();
    cursor.x = 1000; cursor.y = 400; vi.advanceTimersByTime(40);   // middle: floating preview
    expect(g().visible).toBe(true);
    expect(decodeURIComponent(g().url)).toContain('Floating window');
    cursor.x = 30; vi.advanceTimersByTime(40);                     // left band
    expect(decodeURIComponent(g().url)).toContain('Dock left');
    expect(g().bounds).toEqual({ x: 0, y: 0, width: 210, height: 1080 });
    const t = await endDockDrag();
    expect(t).toMatchObject({ kind: 'edge', edge: 'left' });
    expect(applied).toHaveLength(1);
    expect(g().visible).toBe(false);
    expect(g().destroyed).toBe(true); // no hidden window left to keep the app alive
  });

  it('back on the same edge before releasing: no change, preview hidden', async () => {
    startDockDrag();
    cursor.x = 900; cursor.y = 500; vi.advanceTimersByTime(40);
    cursor.x = 1850; vi.advanceTimersByTime(40);
    expect(g().visible).toBe(false);
    expect(await endDockDrag()).toBeNull();
    expect(applied).toHaveLength(0);
  });

  it('Esc cancels', async () => {
    startDockDrag();
    cursor.x = 30; cursor.y = 500; vi.advanceTimersByTime(40);
    expect(await endDockDrag(true)).toBeNull();
    expect(applied).toHaveLength(0);
  });

  it('drop in the middle undocks to a floating window under the cursor', async () => {
    startDockDrag();
    cursor.x = 960; cursor.y = 300; vi.advanceTimersByTime(40);
    const t = await endDockDrag();
    expect(t).toEqual({ kind: 'floating', displayId: 1, rect: { x: 750, y: 284, width: 420, height: 560 } });
  });
});
