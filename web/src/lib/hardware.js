import { cleanGpuName, estimateVramGb, isSoftwareRenderer } from '../../../shared/gpu-models.mjs';

function browserName(ua) {
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return 'Safari';
  return 'Browser';
}

function osName(ua, platform) {
  const p = `${platform} ${ua}`;
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Win/i.test(p)) return 'Windows';
  if (/Mac/i.test(p) && !/iPhone|iPad/i.test(ua)) return 'macOS';
  if (/CrOS/i.test(p)) return 'ChromeOS';
  if (/Linux/i.test(p)) return 'Linux';
  return platform || 'Unknown OS';
}

// Reads what the browser really exposes:
//  - GPU name: WebGPU adapter info, falling back to WebGL's renderer string
//  - CPU cores: navigator.hardwareConcurrency
//  - RAM: navigator.deviceMemory (an estimate; browsers cap it at 8 GB)
// WebGPU and WebGL do not expose exact VRAM, so VRAM is estimated from the
// GPU model and clearly labelled as an estimate. The member can edit it.
export async function detectHardware() {
  const ua = navigator.userAgent || '';
  const platform = navigator.userAgentData?.platform || navigator.platform || '';
  const cpuCores = Math.max(1, Number(navigator.hardwareConcurrency) || 1);
  const deviceMemory = Number(navigator.deviceMemory) || null;
  const ramGb = deviceMemory || 8;
  const ramNote = deviceMemory
    ? (deviceMemory >= 8 ? 'Browser estimate, capped at 8 GB. Raise it if your machine has more.' : 'Browser estimate. Change it if it is wrong.')
    : 'Not exposed by this browser. Confirm your RAM below.';

  let webgpu = false;
  let wgInfo = null;
  let wgName = '';
  if (navigator.gpu && typeof navigator.gpu.requestAdapter === 'function') {
    try {
      const adapter = (await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })) || (await navigator.gpu.requestAdapter());
      if (adapter) {
        webgpu = true;
        wgInfo = adapter.info || (typeof adapter.requestAdapterInfo === 'function' ? await adapter.requestAdapterInfo() : null);
        const description = wgInfo?.description ? cleanGpuName(wgInfo.description) : '';
        const parts = [wgInfo?.vendor, wgInfo?.architecture, wgInfo?.device].filter(Boolean);
        wgName = description || cleanGpuName(parts.join(' ')) || 'WebGPU adapter';
      }
    } catch { /* WebGPU can be blocked or absent */ }
  }

  let webgl = false;
  let glRaw = '';
  let glName = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (gl) {
      webgl = true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      glRaw = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
      glName = cleanGpuName(glRaw);
    }
  } catch { /* WebGL can be blocked */ }

  const glSoftware = !glName || isSoftwareRenderer(glName) || isSoftwareRenderer(glRaw) || /^WebKit WebGL$/i.test(glName);
  const wgSoftware = Boolean(wgInfo?.isFallbackAdapter) || isSoftwareRenderer(wgName);

  let hasGpu = false;
  let gpuName = '';
  let apiUsed = 'None';
  if (webgpu && !wgSoftware) {
    hasGpu = true;
    apiUsed = 'WebGPU';
  } else if (!glSoftware) {
    hasGpu = true;
    apiUsed = 'WebGL fallback';
  }

  let vramGb = 0;
  let vramKnown = false;
  let vramNote = '';
  if (hasGpu) {
    const wgKnown = wgName ? estimateVramGb(wgName, { ramGb }).known : false;
    const glKnown = !glSoftware && glName ? estimateVramGb(glName, { ramGb }).known : false;
    if (webgpu && !wgSoftware) {
      if (wgKnown) gpuName = wgName;
      else if (glKnown) { gpuName = glName; apiUsed = 'WebGPU + WebGL'; }
      else gpuName = wgName || glName || 'WebGPU adapter';
    } else {
      gpuName = glName;
    }
    let estimate = estimateVramGb(gpuName, { ramGb });
    if (!estimate.gpu && !glSoftware && glName) {
      const alt = estimateVramGb(glName, { ramGb });
      if (alt.gpu) { estimate = alt; gpuName = glName; }
    }
    vramGb = estimate.vramGb;
    vramKnown = estimate.known;
    vramNote = vramKnown
      ? 'Browsers do not expose exact VRAM. This is estimated from the GPU model.'
      : 'GPU model not in our table. 8 GB is a rough default. Check and edit it.';
  } else {
    gpuName = 'No hardware GPU found';
    vramNote = webgpu || webgl
      ? 'Only a software graphics adapter was found. Share CPU and RAM, or enter VRAM if you know it.'
      : 'This browser did not give access to a hardware GPU. Share CPU and RAM, or enter VRAM if you know it.';
  }

  return {
    cpuCores, ramGb, ramNote, os: `${osName(ua, platform)} · ${browserName(ua)}`,
    gpuName, gpuCount: hasGpu ? 1 : 0, vramGb, vramKnown, vramNote,
    hasGpu, apiUsed, webgpu, webgl,
  };
}
