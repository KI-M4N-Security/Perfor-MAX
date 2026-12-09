import os from 'node:os';
import si from 'systeminformation';
import { runPwshJson } from '../powershell.js';
import { runJson } from '../shell.js';

export interface SystemInventory {
  hostname: string;
  os: string;
  osVersion: string;
  arch: string;
  manufacturer?: string;
  model?: string;
  chip?: string;
  isAppleSilicon?: boolean;
  cpu: { brand: string; cores: number; threads: number; speedGHz: number; };
  memory: { totalBytes: number; usedBytes: number; availableBytes: number; };
  gpus: Array<{ name: string; driverVersion?: string; driverDate?: string; vramMb?: number }>;
  disks: Array<{ name: string; type: string; sizeBytes: number; health?: string; busType?: string }>;
  networkAdapters: Array<{ name: string; type: string; speedMbps?: number; ip4?: string; mac?: string; state?: string }>;
}

async function readMacHardware(): Promise<any | null> {
  if (process.platform !== 'darwin') return null;
  const data = await runJson<any>('system_profiler', ['SPHardwareDataType', '-json'], 10000);
  return data?.SPHardwareDataType?.[0] || null;
}

export async function getInventory(): Promise<SystemInventory> {
  const [cpu, mem, graphics, diskLayout, osInfo, netIf, winSys, winCpu, winGpu, winDisks, macHW] = await Promise.all([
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
    readMacHardware().catch(() => null),
  ]);

  const gpusRaw = Array.isArray(winGpu) ? winGpu : winGpu ? [winGpu] : [];
  const disksRaw = Array.isArray(winDisks) ? winDisks : winDisks ? [winDisks] : [];
  const netArr = Array.isArray(netIf) ? netIf : [];
  const isAppleSilicon = process.platform === 'darwin' && process.arch === 'arm64';
  const macCores = Number(macHW?.number_processors) || cpu?.physicalCores || os.cpus().length;
  const macThreads = Number(macHW?.total_number_of_cores) || cpu?.cores || os.cpus().length;
  const cpuBrand = process.platform === 'darwin'
    ? String(macHW?.chip_type || macHW?.processor_name || cpu?.brand || 'Apple Silicon')
    : String(winCpu?.Name || cpu?.brand || 'Unknown CPU');
  const cpuSpeed = process.platform === 'darwin'
    ? Number(cpu?.speed || 0)
    : Number(winCpu?.MaxClockSpeed || cpu?.speed || 0) / 1000;

  return {
    hostname: os.hostname(),
    os: osInfo?.distro || (process.platform === 'darwin' ? 'macOS' : os.type()),
    osVersion: osInfo?.release || os.release(),
    arch: os.arch(),
    manufacturer: process.platform === 'darwin' ? 'Apple Inc.' : winSys?.Manufacturer,
    model: process.platform === 'darwin' ? String(macHW?.machine_name || macHW?.machine_model || 'Mac') : winSys?.Model,
    chip: process.platform === 'darwin' ? String(macHW?.chip_type || macHW?.processor_name || cpuBrand) : undefined,
    isAppleSilicon: process.platform === 'darwin' ? isAppleSilicon : undefined,
    cpu: {
      brand: cpuBrand,
      cores: process.platform === 'darwin' ? macCores : (winCpu?.NumberOfCores || cpu?.physicalCores || os.cpus().length),
      threads: process.platform === 'darwin' ? macThreads : (winCpu?.NumberOfLogicalProcessors || cpu?.cores || os.cpus().length),
      speedGHz: +(cpuSpeed.toFixed(2)),
    },
    memory: {
      totalBytes: mem?.total || os.totalmem(),
      usedBytes: (mem?.total && mem?.available != null) ? mem.total - mem.available : (mem?.active || (os.totalmem() - os.freemem())),
      availableBytes: mem?.available || os.freemem(),
    },
    gpus: gpusRaw.length ? gpusRaw.map(g => ({ name: g.Name, driverVersion: g.DriverVersion, driverDate: g.DriverDate, vramMb: g.AdapterRAM ? Math.round(Number(g.AdapterRAM) / 1024 / 1024) : undefined })) :
      (graphics?.controllers || []).map(g => ({ name: g.model || 'GPU', driverVersion: g.driverVersion, vramMb: g.vram || undefined })),
    disks: disksRaw.length ? disksRaw.map(d => ({ name: d.FriendlyName, type: String(d.MediaType), sizeBytes: Number(d.Size || 0), health: d.HealthStatus, busType: String(d.BusType) })) :
      (diskLayout || []).map(d => ({ name: d.name || d.device, type: d.type || 'unknown', sizeBytes: d.size || 0 })),
    networkAdapters: netArr.filter(n => !n.internal).slice(0, 12).map(n => ({ name: n.iface, type: n.type, speedMbps: n.speed || undefined, ip4: n.ip4, mac: n.mac, state: n.operstate })),
  };
}
