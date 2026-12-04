export type CornerZone = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type ViewportOrientation = 'portrait' | 'landscape';
export type PanelMode = 'minimized' | 'expanded' | 'dual-expanded' | 'footer-docked';

export type PanelId =
  | 'hash-telemetry'
  | 'gsel-lanes'
  | 'fm-transceiver'
  | 'nexus-modules'
  | 'spirograph-hud'
  | 'gsel-dock'
  | 'quantum-sparsebundle'
  | 'quantum-hash-monitor';

export interface ViewportDimensions {
  width: number;
  height: number;
}

export interface PanelConfig {
  id: PanelId;
  label: string;
  corner: CornerZone;
  mode: PanelMode;
  preferredWidth: number;
  preferredHeight: number;
  minWidth: number;
  minHeight: number;
  customWidth?: number;
  customHeight?: number;
  lastActivatedAt: number;
}

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PocketDoorLayoutState {
  leftIconsOpen: boolean;
  rightIconsOpen: boolean;
}

export interface PackedPanelLayout {
  id: PanelId;
  corner: CornerZone;
  mode: PanelMode;
  orientation: ViewportOrientation;
  /** Computed non-overlapping position & bounds for the panel (or side-rail icon when minimized) */
  rect: RectBox;
  /** CSS-ready coordinate for side-stacked pocket door icon */
  iconRect: RectBox;
  /** Which side pocket door owns this icon when minimized */
  pocketSide: 'left' | 'right';
  /** Vertical stack index inside its side pocket door */
  pocketOrder: number;
  /** Whether the icon's owning side pocket door is currently popped open */
  iconDoorOpen: boolean;
  /** Number of columns recommended for internal grid layout */
  columns: 1 | 2;
}

export interface PackedSystemLayout {
  viewport: ViewportDimensions;
  orientation: ViewportOrientation;
  panels: Record<PanelId, PackedPanelLayout>;
  footerDockRect: RectBox | null;
}

const SAFE_MARGIN = 16;
const EDGE_PEEK_CLEARANCE = 56;
const ICON_SIZE = 44;
const ICON_GAP = 10;
const PANEL_GAP = 12;

export function getOrientation(viewport: ViewportDimensions): ViewportOrientation {
  return viewport.height > viewport.width ? 'portrait' : 'landscape';
}

export function rectsIntersect(a: RectBox, b: RectBox, padding = 0): boolean {
  return !(
    a.x + a.width + padding <= b.x ||
    b.x + b.width + padding <= a.x ||
    a.y + a.height + padding <= b.y ||
    b.y + b.height + padding <= a.y
  );
}

export function clampRectToViewport(rect: RectBox, viewport: ViewportDimensions, margin = SAFE_MARGIN): RectBox {
  const maxW = Math.max(120, viewport.width - margin * 2);
  const maxH = Math.max(80, viewport.height - margin * 2);
  const width = Math.min(rect.width, maxW);
  const height = Math.min(rect.height, maxH);
  const x = Math.max(margin, Math.min(rect.x, viewport.width - margin - width));
  const y = Math.max(margin, Math.min(rect.y, viewport.height - margin - height));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

/**
 * Stacks all minimized icons vertically down the Left and Right edges of the frame,
 * housing both bottom and top icons inside Left & Right Pop-Out Pocket Doors.
 */
function computeSidePocketIconRects(
  configs: PanelConfig[],
  viewport: ViewportDimensions,
  doors: PocketDoorLayoutState
): Record<PanelId, { rect: RectBox; side: 'left' | 'right'; order: number; open: boolean }> {
  const leftItems: PanelConfig[] = [];
  const rightItems: PanelConfig[] = [];

  for (const cfg of configs) {
    if (cfg.corner === 'top-left' || cfg.corner === 'bottom-left') {
      leftItems.push(cfg);
    } else {
      rightItems.push(cfg);
    }
  }

  const results = {} as Record<
    PanelId,
    { rect: RectBox; side: 'left' | 'right'; order: number; open: boolean }
  >;

  const placeRail = (
    items: PanelConfig[],
    side: 'left' | 'right',
    isOpen: boolean
  ) => {
    const count = items.length;
    const totalH = count * ICON_SIZE + Math.max(0, count - 1) * ICON_GAP;
    const startY = Math.max(72, Math.round((viewport.height - totalH) * 0.48));
    // Staggered horizontal indentation matching stacked pocket tabs
    const baseOpenX = side === 'left' ? 14 : viewport.width - 14 - ICON_SIZE;
    const tuckedX = side === 'left' ? -ICON_SIZE - 24 : viewport.width + 24;

    items.forEach((item, index) => {
      const staggerX = (index % 2) * (side === 'left' ? 6 : -6);
      const x = isOpen ? baseOpenX + staggerX : tuckedX;
      const y = Math.min(
        viewport.height - SAFE_MARGIN - ICON_SIZE,
        startY + index * (ICON_SIZE + ICON_GAP)
      );
      results[item.id] = {
        rect: {
          x: Math.round(x),
          y: Math.round(y),
          width: ICON_SIZE,
          height: ICON_SIZE,
        },
        side,
        order: index,
        open: isOpen,
      };
    });
  };

  placeRail(leftItems, 'left', doors.leftIconsOpen);
  placeRail(rightItems, 'right', doors.rightIconsOpen);

  return results;
}

/**
 * Resolves overlapping panel rectangles using 4-corner gravity & adaptive portrait/landscape splitting.
 */
function resolvePanelCollision(
  candidate: RectBox,
  placed: RectBox[],
  corner: CornerZone,
  minWidth: number,
  minHeight: number,
  viewport: ViewportDimensions,
  orientation: ViewportOrientation
): RectBox {
  let current = clampRectToViewport(candidate, viewport);

  for (let pass = 0; pass < placed.length * 2 + 2; pass++) {
    const collider = placed.find((r) => rectsIntersect(current, r, PANEL_GAP));
    if (!collider) break;

    if (orientation === 'landscape') {
      // Try shifting horizontally away from collider based on corner gravity
      const preferRight = corner === 'top-right' || corner === 'bottom-right';
      const rightSpace = viewport.width - SAFE_MARGIN - (collider.x + collider.width + PANEL_GAP);
      const leftSpace = collider.x - PANEL_GAP - SAFE_MARGIN;

      if (!preferRight && rightSpace >= minWidth) {
        current = {
          ...current,
          x: collider.x + collider.width + PANEL_GAP,
          width: Math.min(current.width, rightSpace),
        };
      } else if (leftSpace >= minWidth) {
        const w = Math.min(current.width, leftSpace);
        current = {
          ...current,
          x: collider.x - PANEL_GAP - w,
          width: w,
        };
      } else if (rightSpace >= minWidth) {
        current = {
          ...current,
          x: collider.x + collider.width + PANEL_GAP,
          width: Math.min(current.width, rightSpace),
        };
      } else {
        // Vertical fallback partition
        const belowSpace = viewport.height - SAFE_MARGIN - (collider.y + collider.height + PANEL_GAP);
        const aboveSpace = collider.y - PANEL_GAP - SAFE_MARGIN;
        if (belowSpace >= minHeight) {
          current = {
            ...current,
            y: collider.y + collider.height + PANEL_GAP,
            height: Math.min(current.height, belowSpace),
          };
        } else if (aboveSpace >= minHeight) {
          const h = Math.min(current.height, aboveSpace);
          current = {
            ...current,
            y: collider.y - PANEL_GAP - h,
            height: h,
          };
        } else {
          // Squeeze height to clear remaining band
          current = {
            ...current,
            height: Math.max(minHeight, Math.floor((viewport.height - SAFE_MARGIN * 2 - PANEL_GAP) / 2)),
            y: collider.y < viewport.height / 2
              ? collider.y + collider.height + PANEL_GAP
              : SAFE_MARGIN,
          };
        }
      }
    } else {
      // Portrait mode: prefer vertical stacking in disjoint full-width bands
      const preferBottom = corner === 'bottom-left' || corner === 'bottom-right';
      const belowSpace = viewport.height - SAFE_MARGIN - (collider.y + collider.height + PANEL_GAP);
      const aboveSpace = collider.y - PANEL_GAP - SAFE_MARGIN;

      if (!preferBottom && belowSpace >= minHeight) {
        current = {
          ...current,
          y: collider.y + collider.height + PANEL_GAP,
          height: Math.min(current.height, belowSpace),
        };
      } else if (aboveSpace >= minHeight) {
        const h = Math.min(current.height, aboveSpace);
        current = {
          ...current,
          y: collider.y - PANEL_GAP - h,
          height: h,
        };
      } else if (belowSpace >= minHeight) {
        current = {
          ...current,
          y: collider.y + collider.height + PANEL_GAP,
          height: Math.min(current.height, belowSpace),
        };
      } else {
        const halfH = Math.max(120, Math.floor((viewport.height - SAFE_MARGIN * 2 - PANEL_GAP * 3) / 2));
        current = {
          ...current,
          width: viewport.width - SAFE_MARGIN * 2,
          x: SAFE_MARGIN,
          height: halfH,
          y: collider.y < viewport.height / 2 ? collider.y + collider.height + PANEL_GAP : SAFE_MARGIN,
        };
      }
    }

    current = clampRectToViewport(current, viewport);
  }

  return current;
}

/**
 * Main modular packing algorithm:
 * Computes non-overlapping coordinates for all minimized corner icons,
 * expanded panels, dual-column auto-resized workspaces, and docked footer tabs.
 */
export function computePackedLayout(
  configs: PanelConfig[],
  viewport: ViewportDimensions,
  doors: PocketDoorLayoutState = { leftIconsOpen: false, rightIconsOpen: false }
): PackedSystemLayout {
  const orientation = getOrientation(viewport);
  const iconPlacements = computeSidePocketIconRects(configs, viewport, doors);

  // Check if any panel is docked to the footer tab bar
  const footerDockedPanels = configs.filter((c) => c.mode === 'footer-docked');
  const footerDockHeight = footerDockedPanels.length > 0 ? 44 : 0;
  const footerDockRect: RectBox | null =
    footerDockedPanels.length > 0
      ? {
          x: Math.max(SAFE_MARGIN + EDGE_PEEK_CLEARANCE, Math.round(viewport.width * 0.2)),
          y: viewport.height - footerDockHeight,
          width: Math.min(
            Math.max(260, viewport.width - (SAFE_MARGIN + EDGE_PEEK_CLEARANCE) * 2),
            Math.round(viewport.width * 0.6)
          ),
          height: footerDockHeight,
        }
      : null;

  const sideLeftOffset = doors.leftIconsOpen ? 76 : EDGE_PEEK_CLEARANCE;
  const sideRightOffset = doors.rightIconsOpen ? 76 : EDGE_PEEK_CLEARANCE;
  const topIconClearance = SAFE_MARGIN + 48;
  const bottomIconClearance = SAFE_MARGIN + (footerDockHeight > 0 ? footerDockHeight + 8 : 16);

  const activePanels = configs
    .filter((c) => c.mode === 'expanded' || c.mode === 'dual-expanded')
    .sort((a, b) => {
      if (a.mode !== b.mode) return a.mode === 'dual-expanded' ? -1 : 1;
      return b.lastActivatedAt - a.lastActivatedAt;
    });

  const placedRects: RectBox[] = [];
  for (const cfg of configs) {
    const place = iconPlacements[cfg.id];
    if (cfg.mode === 'minimized' && place.open) {
      placedRects.push(place.rect);
    }
  }
  if (footerDockRect) {
    placedRects.push(footerDockRect);
  }

  const panels = {} as Record<PanelId, PackedPanelLayout>;

  // Initialize all with minimized side-rail defaults first
  for (const cfg of configs) {
    const place = iconPlacements[cfg.id];
    panels[cfg.id] = {
      id: cfg.id,
      corner: cfg.corner,
      mode: cfg.mode,
      orientation,
      rect: place.rect,
      iconRect: place.rect,
      pocketSide: place.side,
      pocketOrder: place.order,
      iconDoorOpen: place.open,
      columns: orientation === 'landscape' ? 2 : 1,
    };
  }

  // Pack active expanded panels into non-overlapping interior zones clearing side pocket rails
  for (const cfg of activePanels) {
    const place = iconPlacements[cfg.id];
    let targetWidth = cfg.customWidth ?? cfg.preferredWidth;
    let targetHeight = cfg.customHeight ?? cfg.preferredHeight;

    const maxAvailW = Math.max(240, viewport.width - sideLeftOffset - sideRightOffset);
    const maxAvailH = Math.max(180, viewport.height - topIconClearance - bottomIconClearance);

    if (cfg.mode === 'dual-expanded') {
      targetWidth = cfg.customWidth ? Math.min(cfg.customWidth, maxAvailW) : maxAvailW;
      targetHeight = cfg.customHeight ? Math.min(cfg.customHeight, maxAvailH) : maxAvailH;
    } else if (orientation === 'portrait') {
      targetWidth = Math.min(maxAvailW, Math.max(cfg.preferredWidth, maxAvailW));
      targetHeight = Math.min(cfg.preferredHeight, Math.floor(maxAvailH * 0.55));
    } else {
      targetWidth = Math.min(targetWidth, Math.floor(maxAvailW * 0.52));
      targetHeight = Math.min(targetHeight, maxAvailH);
    }

    let x = sideLeftOffset;
    let y = topIconClearance;

    if (cfg.mode === 'dual-expanded') {
      x = Math.round((viewport.width - targetWidth) / 2);
      y = topIconClearance;
    } else if (cfg.id === 'gsel-dock') {
      targetWidth = Math.min(maxAvailW, cfg.customWidth ?? 920);
      targetHeight = Math.min(
        cfg.customHeight ?? cfg.preferredHeight,
        Math.floor(maxAvailH * 0.68)
      );
      x = Math.round((viewport.width - targetWidth) / 2);
      y = viewport.height - bottomIconClearance - targetHeight;
    } else if (cfg.id === 'fm-transceiver') {
      targetWidth = Math.min(maxAvailW, cfg.preferredWidth);
      x = cfg.corner.endsWith('right')
        ? viewport.width - sideRightOffset - targetWidth
        : sideLeftOffset;
      y = cfg.corner.startsWith('bottom')
        ? viewport.height - bottomIconClearance - targetHeight
        : topIconClearance;
    } else {
      x = cfg.corner.endsWith('right')
        ? viewport.width - sideRightOffset - targetWidth
        : sideLeftOffset;
      y = cfg.corner.startsWith('bottom')
        ? viewport.height - bottomIconClearance - targetHeight
        : topIconClearance;
    }

    const resolved = resolvePanelCollision(
      { x, y, width: targetWidth, height: targetHeight },
      placedRects,
      cfg.corner,
      cfg.minWidth,
      cfg.minHeight,
      viewport,
      orientation
    );

    placedRects.push(resolved);

    panels[cfg.id] = {
      id: cfg.id,
      corner: cfg.corner,
      mode: cfg.mode,
      orientation,
      rect: resolved,
      iconRect: place.rect,
      pocketSide: place.side,
      pocketOrder: place.order,
      iconDoorOpen: place.open,
      columns: orientation === 'landscape' && resolved.width >= 560 ? 2 : 1,
    };
  }

  return {
    viewport,
    orientation,
    panels,
    footerDockRect,
  };
}

export const DEFAULT_PANEL_CONFIGS: PanelConfig[] = [
  {
    id: 'hash-telemetry',
    label: 'SHA-256 Telemetry',
    corner: 'top-left',
    mode: 'minimized',
    preferredWidth: 340,
    preferredHeight: 420,
    minWidth: 260,
    minHeight: 200,
    lastActivatedAt: 1,
  },
  {
    id: 'gsel-lanes',
    label: 'GSEL Telemetry Lanes',
    corner: 'top-left',
    mode: 'minimized',
    preferredWidth: 400,
    preferredHeight: 250,
    minWidth: 280,
    minHeight: 160,
    lastActivatedAt: 2,
  },
  {
    id: 'nexus-modules',
    label: 'Nexus Modules & Settings',
    corner: 'top-right',
    mode: 'minimized',
    preferredWidth: 300,
    preferredHeight: 220,
    minWidth: 220,
    minHeight: 160,
    lastActivatedAt: 3,
  },
  {
    id: 'fm-transceiver',
    label: 'FM P2P Transceiver',
    corner: 'bottom-left',
    mode: 'minimized',
    preferredWidth: 660,
    preferredHeight: 72,
    minWidth: 280,
    minHeight: 56,
    lastActivatedAt: 4,
  },
  {
    id: 'gsel-dock',
    label: 'GSEL Logistics Dock',
    corner: 'bottom-right',
    mode: 'minimized',
    preferredWidth: 880,
    preferredHeight: 450,
    minWidth: 300,
    minHeight: 220,
    lastActivatedAt: 5,
  },
  {
    id: 'spirograph-hud',
    label: '4D Quantum Eye',
    corner: 'bottom-right',
    mode: 'minimized',
    preferredWidth: 280,
    preferredHeight: 180,
    minWidth: 200,
    minHeight: 120,
    lastActivatedAt: 6,
  },
  {
    id: 'quantum-sparsebundle',
    label: 'Quantum Key & Sparsebundle',
    corner: 'bottom-left',
    mode: 'minimized',
    preferredWidth: 440,
    preferredHeight: 420,
    minWidth: 280,
    minHeight: 240,
    lastActivatedAt: 7,
  },
  {
    id: 'quantum-hash-monitor',
    label: 'Quantum Hash Monitor',
    corner: 'top-right',
    mode: 'minimized',
    preferredWidth: 500,
    preferredHeight: 490,
    minWidth: 320,
    minHeight: 280,
    lastActivatedAt: 8,
  },
];
