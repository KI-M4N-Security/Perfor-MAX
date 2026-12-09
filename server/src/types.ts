export type ScanMode = 'quick' | 'full';

export interface CapabilityMatrix {
  schemaVersion: 1;
  os: string;
  platform: string;
  release: string;
  arch: string;
  hostname: string;
  isElevated: boolean;
  canCleanupTemp: boolean;
  canReadStartup: boolean;
  canExportReport: boolean;
  mode: 'web-poc' | 'tauri';
}

export interface TelemetrySnapshot {
  timestampMs: number;
  cpuPercent: number;
  cpuTempC: number | null;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  memoryUsedPercent: number;
  diskReadBps: number;
  diskWriteBps: number;
  netRxBps: number;
  netTxBps: number;
  processCount: number;
  uptimeSeconds: number;
}

export interface HealthSubscores {
  cpu: number;
  memory: number;
  storage: number;
  startup: number;
  network: number;
  hygiene: number;
}

export type FindingSeverity = 'good' | 'info' | 'warning' | 'critical';
export type ActionRisk = 'low' | 'medium' | 'high';

export interface HealthFinding {
  id: string;
  severity: FindingSeverity;
  category: keyof HealthSubscores | 'general';
  title: string;
  detail: string;
  evidence: string;
  scoreImpact: number;
}

export interface RecommendedAction {
  id: string;
  title: string;
  description: string;
  risk: ActionRisk;
  reversible: boolean;
  category: keyof HealthSubscores | 'general';
  estimatedGain: string;
  safe: boolean;
}

export interface ScanModules {
  inventory?: any;
  drivers?: any;
  startup?: any;
  services?: any;
  power?: any;
  network?: any;
  storage?: any;
}

export interface SystemHealthReport {
  schemaVersion: 1;
  scanId: string;
  startedAtMs: number;
  completedAtMs: number;
  durationMs: number;
  healthScore: number;
  grade: 'Excellent' | 'Good' | 'Fair' | 'Poor' | 'Critical';
  subscores: HealthSubscores;
  findings: HealthFinding[];
  recommendations: RecommendedAction[];
  summary: string;
  system: {
    hostname: string;
    os: string;
    platform: string;
    release: string;
    arch: string;
    cpuModel: string;
    totalMemoryGb: number;
  };
  modules?: ScanModules;
}

export interface CleanupItem {
  id: string;
  label: string;
  path: string;
  category: 'temp' | 'cache' | 'logs' | 'trash' | 'browser';
  sizeBytes: number;
  fileCount: number;
  safe: boolean;
  description: string;
}

export interface CleanupPreview {
  previewId: string;
  createdAtMs: number;
  items: CleanupItem[];
  totalBytes: number;
  totalFiles: number;
  warnings: string[];
}

export interface ActionResult {
  actionId: string;
  success: boolean;
  message: string;
  bytesReclaimed?: number;
  filesRemoved?: number;
  rollbackToken?: string | null;
  auditEventId: string;
  timestampMs: number;
}

export interface ScanHistoryEntry {
  scanId: string;
  timestampMs: number;
  healthScore: number;
  grade: SystemHealthReport['grade'];
  summary: string;
  durationMs: number;
}
