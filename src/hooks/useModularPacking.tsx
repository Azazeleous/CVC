import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  computePackedLayout,
  CornerZone,
  DEFAULT_PANEL_CONFIGS,
  PackedPanelLayout,
  PackedSystemLayout,
  PanelConfig,
  PanelId,
  PanelMode,
  ViewportDimensions,
} from '../utils/modularPacking';
import { terminalVisualBus } from '../modules/TerminalVisualBus';

export type MidCenterPanelId =
  | 'center-spatial-hud'
  | 'center-sentiment-hud'
  | 'center-terminal-hud';

export type MidPanelLifecycle = 'visible' | 'fading' | 'pocketed';

const DWELL_IDLE_MS = 6500;
const FADE_DURATION_MS = 650;

interface ModularPackingContextValue {
  layout: PackedSystemLayout;
  configs: Record<PanelId, PanelConfig>;
  getPanelLayout: (id: PanelId) => PackedPanelLayout;
  setPanelMode: (id: PanelId, mode: PanelMode) => void;
  togglePanel: (id: PanelId) => void;
  doubleClickExpand: (id: PanelId) => void;
  tripleClickFooterDock: (id: PanelId) => void;
  setPanelCorner: (id: PanelId, corner: CornerZone) => void;
  resizePanel: (id: PanelId, width?: number, height?: number) => void;
  minimizeAll: () => void;
  // Side Pop-Out Pocket Doors for stacked left/right icons
  leftIconsOpen: boolean;
  rightIconsOpen: boolean;
  setLeftIconsOpen: (open: boolean) => void;
  setRightIconsOpen: (open: boolean) => void;
  toggleLeftIconsDoor: () => void;
  toggleRightIconsDoor: () => void;
  // Midpoint Center Dwell-to-Fade & Side Peek-Click Pop-Out Panels
  midPanelStates: Record<MidCenterPanelId, MidPanelLifecycle>;
  activeSidePopout: MidCenterPanelId | null;
  touchMidPanel: (id: MidCenterPanelId) => void;
  setMidPanelHeld: (id: MidCenterPanelId, held: boolean) => void;
  pocketMidPanel: (id: MidCenterPanelId) => void;
  restoreMidPanel: (id: MidCenterPanelId) => void;
  toggleSidePopout: (id: MidCenterPanelId) => void;
  closeSidePopout: () => void;
}

const ModularPackingContext = createContext<ModularPackingContextValue | null>(null);

function readViewport(): ViewportDimensions {
  if (typeof window === 'undefined') {
    return { width: 1440, height: 900 };
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

export function ModularPackingProvider({ children }: { children: React.ReactNode }) {
  const [viewport, setViewport] = useState<ViewportDimensions>(readViewport);
  const [panelList, setPanelList] = useState<PanelConfig[]>(() => DEFAULT_PANEL_CONFIGS);

  // Side Pocket Doors state (icons relocated to left & right vertical rails)
  const [leftIconsOpen, setLeftIconsOpen] = useState(true);
  const [rightIconsOpen, setRightIconsOpen] = useState(true);

  // Midpoint Center Panel Dwell-to-Fade & Side Peek-Click Pop-Out state
  const [midPanelStates, setMidPanelStates] = useState<Record<MidCenterPanelId, MidPanelLifecycle>>({
    'center-spatial-hud': 'visible',
    'center-sentiment-hud': 'visible',
    'center-terminal-hud': 'visible',
  });
  const [activeSidePopout, setActiveSidePopout] = useState<MidCenterPanelId | null>(null);

  const lastMidActiveRef = useRef<Record<MidCenterPanelId, number>>({
    'center-spatial-hud': Date.now(),
    'center-sentiment-hud': Date.now(),
    'center-terminal-hud': Date.now(),
  });
  const heldMidRef = useRef<Record<MidCenterPanelId, boolean>>({
    'center-spatial-hud': false,
    'center-sentiment-hud': false,
    'center-terminal-hud': false,
  });

  useEffect(() => {
    let rafId = 0;
    const handleResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setViewport(readViewport());
      });
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  // Dwell timer loop: transitions idle midpoint panels visible -> fading -> pocketed
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setMidPanelStates((prev) => {
        let changed = false;
        const next = { ...prev };
        (['center-spatial-hud', 'center-sentiment-hud', 'center-terminal-hud'] as MidCenterPanelId[]).forEach(
          (id) => {
            if (heldMidRef.current[id]) {
              lastMidActiveRef.current[id] = now;
              return;
            }
            const idleMs = now - lastMidActiveRef.current[id];
            if (prev[id] === 'visible' && idleMs >= DWELL_IDLE_MS) {
              next[id] = 'fading';
              changed = true;
            } else if (prev[id] === 'fading' && idleMs >= DWELL_IDLE_MS + FADE_DURATION_MS) {
              next[id] = 'pocketed';
              changed = true;
            }
          }
        );
        return changed ? next : prev;
      });
    }, 350);
    return () => clearInterval(timer);
  }, []);

  const touchMidPanel = useCallback((id: MidCenterPanelId) => {
    lastMidActiveRef.current[id] = Date.now();
    setMidPanelStates((prev) => {
      if (prev[id] === 'visible') return prev;
      return { ...prev, [id]: 'visible' };
    });
  }, []);

  const setMidPanelHeld = useCallback((id: MidCenterPanelId, held: boolean) => {
    heldMidRef.current[id] = held;
    if (held) {
      lastMidActiveRef.current[id] = Date.now();
      setMidPanelStates((prev) => (prev[id] === 'fading' ? { ...prev, [id]: 'visible' } : prev));
    } else {
      lastMidActiveRef.current[id] = Date.now();
    }
  }, []);

  const pocketMidPanel = useCallback((id: MidCenterPanelId) => {
    heldMidRef.current[id] = false;
    setMidPanelStates((prev) => ({ ...prev, [id]: 'pocketed' }));
  }, []);

  const restoreMidPanel = useCallback((id: MidCenterPanelId) => {
    lastMidActiveRef.current[id] = Date.now();
    setMidPanelStates((prev) => ({ ...prev, [id]: 'visible' }));
    setActiveSidePopout((curr) => (curr === id ? null : curr));
  }, []);

  const toggleSidePopout = useCallback((id: MidCenterPanelId) => {
    setActiveSidePopout((curr) => (curr === id ? null : id));
  }, []);

  const closeSidePopout = useCallback(() => {
    setActiveSidePopout(null);
  }, []);

  const toggleLeftIconsDoor = useCallback(() => {
    setLeftIconsOpen((prev) => !prev);
  }, []);

  const toggleRightIconsDoor = useCallback(() => {
    setRightIconsOpen((prev) => !prev);
  }, []);

  const layout = useMemo(
    () => computePackedLayout(panelList, viewport, { leftIconsOpen, rightIconsOpen }),
    [panelList, viewport, leftIconsOpen, rightIconsOpen]
  );

  const configs = useMemo(() => {
    const map = {} as Record<PanelId, PanelConfig>;
    for (const item of panelList) {
      map[item.id] = item;
    }
    return map;
  }, [panelList]);

  const setPanelMode = useCallback((id: PanelId, mode: PanelMode) => {
    const now = Date.now();
    setPanelList((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              mode,
              lastActivatedAt: now,
            }
          : p
      )
    );
  }, []);

  const togglePanel = useCallback((id: PanelId) => {
    const now = Date.now();
    setPanelList((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextMode: PanelMode = p.mode === 'minimized' ? 'expanded' : 'minimized';
        return {
          ...p,
          mode: nextMode,
          lastActivatedAt: now,
        };
      })
    );
  }, []);

  const doubleClickExpand = useCallback((id: PanelId) => {
    const now = Date.now();
    setPanelList((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextMode: PanelMode = p.mode === 'dual-expanded' ? 'minimized' : 'dual-expanded';
        return {
          ...p,
          mode: nextMode,
          customWidth: undefined,
          customHeight: undefined,
          lastActivatedAt: now,
        };
      })
    );
  }, []);

  const tripleClickFooterDock = useCallback((id: PanelId) => {
    const now = Date.now();
    setPanelList((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextMode: PanelMode = p.mode === 'footer-docked' ? 'expanded' : 'footer-docked';
        return {
          ...p,
          mode: nextMode,
          lastActivatedAt: now,
        };
      })
    );
  }, []);

  const setPanelCorner = useCallback((id: PanelId, corner: CornerZone) => {
    const now = Date.now();
    setPanelList((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              corner,
              lastActivatedAt: now,
            }
          : p
      )
    );
  }, []);

  const resizePanel = useCallback((id: PanelId, width?: number, height?: number) => {
    setPanelList((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              customWidth: width !== undefined ? Math.max(p.minWidth, width) : p.customWidth,
              customHeight: height !== undefined ? Math.max(p.minHeight, height) : p.customHeight,
            }
          : p
      )
    );
  }, []);

  const minimizeAll = useCallback(() => {
    setPanelList((prev) => prev.map((p) => ({ ...p, mode: 'minimized' })));
  }, []);

  useEffect(() => {
    terminalVisualBus.registerSystemHooks({
      setPanelMode: (id, mode) => {
        const validIds = new Set<string>(DEFAULT_PANEL_CONFIGS.map((c) => c.id));
        if (validIds.has(id)) {
          setPanelMode(id as PanelId, mode);
        }
      },
      minimizeAllPanels: minimizeAll,
      setPocketDoorOpen: (side, open) => {
        if (side === 'left') setLeftIconsOpen(open);
        else setRightIconsOpen(open);
      },
    });
  }, [setPanelMode, minimizeAll]);

  const getPanelLayout = useCallback(
    (id: PanelId) => layout.panels[id],
    [layout]
  );

  const value = useMemo<ModularPackingContextValue>(
    () => ({
      layout,
      configs,
      getPanelLayout,
      setPanelMode,
      togglePanel,
      doubleClickExpand,
      tripleClickFooterDock,
      setPanelCorner,
      resizePanel,
      minimizeAll,
      leftIconsOpen,
      rightIconsOpen,
      setLeftIconsOpen,
      setRightIconsOpen,
      toggleLeftIconsDoor,
      toggleRightIconsDoor,
      midPanelStates,
      activeSidePopout,
      touchMidPanel,
      setMidPanelHeld,
      pocketMidPanel,
      restoreMidPanel,
      toggleSidePopout,
      closeSidePopout,
    }),
    [
      layout,
      configs,
      getPanelLayout,
      setPanelMode,
      togglePanel,
      doubleClickExpand,
      tripleClickFooterDock,
      setPanelCorner,
      resizePanel,
      minimizeAll,
      leftIconsOpen,
      rightIconsOpen,
      toggleLeftIconsDoor,
      toggleRightIconsDoor,
      midPanelStates,
      activeSidePopout,
      touchMidPanel,
      setMidPanelHeld,
      pocketMidPanel,
      restoreMidPanel,
      toggleSidePopout,
      closeSidePopout,
    ]
  );

  return (
    <ModularPackingContext.Provider value={value}>
      {children}
    </ModularPackingContext.Provider>
  );
}

export function useModularPacking() {
  const ctx = useContext(ModularPackingContext);
  if (!ctx) {
    throw new Error('useModularPacking must be used inside ModularPackingProvider');
  }
  return ctx;
}
