import { describe, it, expect } from 'vitest';
import { dropTargetFor, edgeAt, floatingRectAt, isNoOpDrop, edgeZone } from '../src/shared/dockDrag';

const D1 = { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const D2 = { id: 2, bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, workArea: { x: 1920, y: 0, width: 2560, height: 1400 } };
const size = { width: 420, height: 560 };
const right = { position: 'right' as const, thickness: 210, displayId: 1 };

describe('dock drag targets', () => {
  it('grabbing the title bar of a right dock keeps it docked right (no-op)', () => {
    const t = dropTargetFor({ x: 1800, y: 15 }, D1, right, size);
    expect(t).toMatchObject({ kind: 'edge', edge: 'right' });
    expect(isNoOpDrop(t, right)).toBe(true);
  });
  it('a wide bar is not undocked just by grabbing it', () => {
    const wide = { ...right, thickness: 500 };
    expect(edgeZone(D1.bounds, 'right', 'right', 500)).toBe(540);
    expect(dropTargetFor({ x: 1920 - 480, y: 15 }, D1, wide, size)).toMatchObject({ kind: 'edge', edge: 'right' });
  });
  it('dragging to the left edge docks left with the same thickness', () => {
    const t = dropTargetFor({ x: 40, y: 500 }, D1, right, size);
    expect(t).toMatchObject({ kind: 'edge', edge: 'left', rect: { x: 0, y: 0, width: 210, height: 1080 } });
    expect(isNoOpDrop(t, right)).toBe(false);
  });
  it('leaving the right band towards the top docks top', () => {
    expect(dropTargetFor({ x: 900, y: 15 }, D1, right, size)).toMatchObject({ kind: 'edge', edge: 'top' });
  });
  it('top and bottom edges', () => {
    expect(dropTargetFor({ x: 900, y: 30 }, D1, right, size)).toMatchObject({ kind: 'edge', edge: 'top', rect: { height: 210, width: 1920 } });
    expect(dropTargetFor({ x: 900, y: 1060 }, D1, right, size)).toMatchObject({ kind: 'edge', edge: 'bottom', rect: { y: 870 } });
  });
  it('the middle of the screen gives a floating window under the cursor', () => {
    const t = dropTargetFor({ x: 960, y: 400 }, D1, right, size);
    expect(t).toEqual({ kind: 'floating', displayId: 1, rect: { x: 750, y: 384, width: 420, height: 560 } });
  });
  it('floating rect stays inside the work area', () => {
    expect(floatingRectAt({ x: 5, y: 1030 }, size, D1.workArea)).toEqual({ x: 0, y: 480, width: 420, height: 560 });
  });
  it('corners pick the nearest edge', () => {
    expect(edgeAt({ x: 20, y: 60 }, D1.bounds, 'right', 210)).toBe('left');
    expect(edgeAt({ x: 60, y: 20 }, D1.bounds, 'right', 210)).toBe('top');
  });
  it('the right edge of a second monitor is a real move (not a no-op)', () => {
    const t = dropTargetFor({ x: 1920 + 2540, y: 700 }, D2, right, size);
    expect(t).toMatchObject({ kind: 'edge', edge: 'right', displayId: 2, rect: { x: 1920 + 2560 - 210, width: 210, height: 1440 } });
    expect(isNoOpDrop(t, right)).toBe(false);
  });
});
