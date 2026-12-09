import { create } from 'zustand';
import { api } from '../lib/api';
import type { ActionResult, CapabilityMatrix, CleanupPreview, ScanHistoryEntry, SystemHealthReport, TelemetrySnapshot } from '../lib/types';

interface State {
  capabilities: CapabilityMatrix | null;
  telemetry: TelemetrySnapshot | null;
  telemetryHistory: TelemetrySnapshot[];
  report: SystemHealthReport | null;
  history: ScanHistoryEntry[];
  cleanupPreview: CleanupPreview | null;
  cleanupResult: ActionResult | null;
  topology: any | null;
  scanning: boolean;
  cleaning: boolean;
  error: string | null;
  init: () => Promise<void>;
  pollTelemetry: () => Promise<void>;
  scan: () => Promise<void>;
  loadHistory: () => Promise<void>;
  previewCleanup: () => Promise<void>;
  applyCleanup: () => Promise<void>;
  applyRecommendation: (actionId: string) => Promise<void>;
  loadTopology: (deep?: boolean) => Promise<void>;
  saveDeviceLabel: (id: string, name: string, tag: string) => Promise<void>;
  toggleStartup: (name: string, sourceType: string, enable: boolean) => Promise<void>;
}

export const useAppStore = create<State>((set, get) => ({
  capabilities: null, telemetry: null, telemetryHistory: [], report: null, history: [], cleanupPreview: null, cleanupResult: null, topology: null,
  scanning: false, cleaning: false, error: null,
  init: async () => {
    try {
      const [capabilities, history] = await Promise.all([api.capabilities(), api.history().catch(() => [])]);
      set({ capabilities, history, error: null });
      await get().pollTelemetry();
    } catch (e: any) { set({ error: e.message }); }
  },
  pollTelemetry: async () => {
    try {
      const t = await api.telemetry();
      set(s => ({ telemetry: t, telemetryHistory: [...s.telemetryHistory.slice(-59), t], error: null }));
    } catch (e: any) { set({ error: e.message }); }
  },
  scan: async () => {
    set({ scanning: true, error: null });
    try {
      const report = await api.scan();
      const history = await api.history().catch(() => get().history);
      set({ report, history, scanning: false });
    } catch (e: any) { set({ scanning: false, error: e.message }); }
  },
  loadHistory: async () => { try { set({ history: await api.history() }); } catch {} },
  previewCleanup: async () => {
    try { set({ cleanupPreview: await api.cleanupPreview(), cleanupResult: null, error: null }); }
    catch (e: any) { set({ error: e.message }); }
  },
  applyCleanup: async () => {
    const preview = get().cleanupPreview;
    if (!preview) return;
    set({ cleaning: true, error: null });
    try {
      const result = await api.cleanupApply(preview.previewId);
      set({ cleanupResult: result, cleaning: false, cleanupPreview: null });
      await get().scan();
    } catch (e: any) { set({ cleaning: false, error: e.message }); }
  },
  applyRecommendation: async (actionId: string) => {
    set({ cleaning: true, error: null });
    try {
      const result = await api.applyAction(actionId);
      set({ cleanupResult: result, cleaning: false });
      await get().scan();
    } catch (e: any) { set({ cleaning: false, error: e.message }); }
  },
  loadTopology: async (deep = false) => {
    try { set({ topology: await api.topology(deep), error: null }); }
    catch (e: any) { set({ error: e.message }); }
  },
  saveDeviceLabel: async (id: string, name: string, tag: string) => {
    try { await api.saveDeviceLabel(id, name, tag); await get().loadTopology(); }
    catch (e: any) { set({ error: e.message }); }
  },
  toggleStartup: async (name: string, sourceType: string, enable: boolean) => {
    set({ cleaning: true, error: null });
    try {
      const result = await api.toggleStartup(name, sourceType, enable);
      set({ cleanupResult: result, cleaning: false });
      await get().scan();
    } catch (e: any) { set({ cleaning: false, error: e.message }); }
  },
}));
