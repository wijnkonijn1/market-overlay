/**
 * Drag a docked bar to another screen edge (or into the middle to float),
 * like the Windows taskbar. Pure geometry; the main process polls the cursor
 * and applies the result.
 */
import type { DockPosition } from './types';
import { computeDockBounds, clampThickness, type Rect } from './dockBounds';

export type DockEdge = Exclude<DockPosition, 'floating'>;

export interface DisplayLike {
  id: number;
  bounds: Rect;
  workArea: Rect;
}

export type DropTarget =
  | { kind: 'edge'; edge: DockEdge; displayId: number; rect: Rect }
  | { kind: 'floating'; displayId: number; rect: Rect };

/** Movement (px) before a press on the title bar counts as a drag. */
export const DRAG_START_DISTANCE = 6;

/**
 * Width of the band along each display edge that docks there: 18% of the
 * shorter side (at least 80 px). The edge the bar is docked to gets at least
 * its own thickness + 40 px, so grabbing a wide bar doesn't undock it at once.
 */
export function edgeZone(display: Rect, edge: DockEdge, currentEdge: DockPosition, thickness: number): number {
  const base = Math.max(80, Math.round(Math.min(display.width, display.height) * 0.18));
  return edge === currentEdge ? Math.max(base, clampThickness(thickness) + 40) : base;
}

/** Edge whose band contains the cursor (nearest edge wins in corners), or null. */
export function edgeAt(
  cursor: { x: number; y: number },
  display: Rect,
  currentEdge: DockPosition,
  thickness: number
): DockEdge | null {
  const d: Record<DockEdge, number> = {
    left: cursor.x - display.x,
    right: display.x + display.width - cursor.x,
    top: cursor.y - display.y,
    bottom: display.y + display.height - cursor.y,
  };
  // Stay on the current edge while the cursor is in its band: the title bar
  // sits at the top of a vertical bar, so "nearest edge" would otherwise jump
  // to the top edge as soon as the bar is grabbed.
  if (currentEdge !== 'floating' && d[currentEdge] <= edgeZone(display, currentEdge, currentEdge, thickness)) {
    return currentEdge;
  }
  let best: DockEdge | null = null;
  for (const edge of ['left', 'right', 'top', 'bottom'] as DockEdge[]) {
    if (d[edge] > edgeZone(display, edge, currentEdge, thickness)) continue;
    if (best === null || d[edge] < d[best]) best = edge;
  }
  return best;
}

/** Floating window rect: title bar under the cursor, kept inside the work area. */
export function floatingRectAt(
  cursor: { x: number; y: number },
  size: { width: number; height: number },
  workArea: Rect
): Rect {
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  const x = Math.round(Math.min(Math.max(cursor.x - width / 2, workArea.x), workArea.x + workArea.width - width));
  const y = Math.round(Math.min(Math.max(cursor.y - 16, workArea.y), workArea.y + workArea.height - height));
  return { x, y, width, height };
}

export function dropTargetFor(
  cursor: { x: number; y: number },
  display: DisplayLike,
  current: { position: DockPosition; thickness: number; displayId: number },
  floatingSize: { width: number; height: number }
): DropTarget {
  // The current edge's band only applies on the display the bar is on.
  const curEdge = display.id === current.displayId ? current.position : 'floating';
  const edge = edgeAt(cursor, display.bounds, curEdge, current.thickness);
  if (edge) {
    const rect = computeDockBounds(display.bounds, edge, current.thickness)!;
    return { kind: 'edge', edge, displayId: display.id, rect };
  }
  return { kind: 'floating', displayId: display.id, rect: floatingRectAt(cursor, floatingSize, display.workArea) };
}

/** True when dropping here changes nothing (same edge on the same display). */
export function isNoOpDrop(target: DropTarget, current: { position: DockPosition; displayId: number }): boolean {
  return target.kind === 'edge' && target.edge === current.position && target.displayId === current.displayId;
}

export function dropLabel(target: DropTarget): string {
  if (target.kind === 'floating') return 'Floating window';
  return `Dock ${target.edge}`;
}
