import os from 'node:os';
import si from 'systeminformation';
import { runPwshJson } from '../powershell.js';

export interface SystemInventory {
  hostname: string;
  os: string;
  osVersion: string;
  arch: string;
  manufacturer?: string;
  model?: string;
  cpu: { brand: string; cores: number; threads: number; speedGHz: number; };
  memory: { totalBytes: number; usedBytes: number; availableBytes: number; };
  gpus: Array<{ name: string; driverVersion?: string; driverDate?: string; vramMb?: number }>;
  disks: Array<{ name: string; type: string; sizeBytes: number; health?: string; busType?: string }>;
  networkAdapters: Array<{ name: string; type: string; speedMbps?: number; ip4?: string; mac?: string; state?: string }>;
}

export async function getInventory(): Promise<SystemInventory> {
  const [cpu, mem, graphics, diskLayout, osInfo, netIf, winSys, winCpu, winGpu, winDisks] = await Promise.all([
    si.cpu().catch(() => null),
    si.mem().catch(() => null),
    si.graphics().catch(() => null),
    si.diskLayout().catch(() => []),
    si.osInfo().catch(() => null),
    si.networkInterfaces().catch(() => []),
    runPwshJson<any>('Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer,Model'),
    runPwshJson<any>('Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed'),
    runPwshJson<any[]>('Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,DriverDate,AdapterRAM'),
    runPwshJson<any[]>('Get-PhysicalDisk | Select-Object FriendlyName,MediaType,HealthStatus,Size,BusType'),
  ]);

  const gpusRaw = Array.isArray(winGpu) ? winGpu : winGpu ? [winGpu] : [];
  const disksRaw = Array.isArray(winDisks) ? winDisks : winDisks ? [winDisks] : [];
  const netArr = Array.isArray(netIf) ? netIf : [];

  return {
    hostname: os.hostname(),
    os: osInfo?.distro || os.type(),
    osVersion: osInfo?.release || os.release(),
    arch: os.arch(),
    manufacturer: winSys?.Manufacturer,
    model: winSys?.Model,
    cpu: {
      brand: winCpu?.Name || cpu?.brand || 'Unknown CPU',
      cores: winCpu?.NumberOfCores || cpu?.physicalCores || os.cpus().length,
      threads: winCpu?.NumberOfLogicalProcessors || cpu?.cores || os.cpus().length,
      speedGHz: +(((winCpu?.MaxClockSpeed || cpu?.speed || 0) / 1000).toFixed(2)),
    },
    memory: {
      totalBytes: mem?.total || os.totalmem(),
      usedBytes: mem?.active || (os.totalmem() - os.freemem()),
      availableBytes: mem?.available || os.freemem(),
    },
    gpus: gpusRaw.length ? gpusRaw.map(g => ({ name: g.Name, driverVersion: g.DriverVersion, driverDate: g.DriverDate, vramMb: g.AdapterRAM ? Math.round(Number(g.AdapterRAM) / 1024 / 1024) : undefined })) :
      (graphics?.controllers || []).map(g => ({ name: g.model || 'GPU', driverVersion: g.driverVersion, vramMb: g.vram || undefined })),
    disks: disksRaw.length ? disksRaw.map(d => ({ name: d.FriendlyName, type: String(d.MediaType), sizeBytes: Number(d.Size || 0), health: d.HealthStatus, busType: String(d.BusType) })) :
      (diskLayout || []).map(d => ({ name: d.name || d.device, type: d.type || 'unknown', sizeBytes: d.size || 0 })),
    networkAdapters: netArr.filter(n => !n.internal).slice(0, 12).map(n => ({ name: n.iface, type: n.type, speedMbps: n.speed || undefined, ip4: n.ip4, mac: n.mac, state: n.operstate })),
  };
}
