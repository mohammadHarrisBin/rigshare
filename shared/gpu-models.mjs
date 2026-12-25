// Browsers do not expose exact VRAM. This table gives a clearly labelled
// estimate from the GPU model name. Known cards are exact for the common SKU.

const RULES = [
  [/RTX\s*5090/i, 32], [/RTX\s*5080/i, 16], [/RTX\s*5070\s*Ti/i, 16], [/RTX\s*5070/i, 12], [/RTX\s*5060\s*Ti/i, 8], [/RTX\s*5060/i, 8],
  [/RTX\s*4090/i, 24], [/RTX\s*4080/i, 16], [/RTX\s*4070\s*Ti\s*SUPER/i, 16], [/RTX\s*4070\s*Ti/i, 12],
  [/RTX\s*4070\s*SUPER/i, 12], [/RTX\s*4070/i, 12], [/RTX\s*4060\s*Ti/i, 8], [/RTX\s*4060/i, 8], [/RTX\s*4050/i, 6],
  [/RTX\s*3090/i, 24], [/RTX\s*3080\s*Ti/i, 12], [/RTX\s*3080/i, 10], [/RTX\s*3070\s*Ti/i, 8], [/RTX\s*3070/i, 8],
  [/RTX\s*3060\s*Ti/i, 8], [/RTX\s*3060/i, 12], [/RTX\s*3050/i, 8],
  [/RTX\s*2080\s*Ti/i, 11], [/RTX\s*2080/i, 8], [/RTX\s*2070/i, 8], [/RTX\s*2060/i, 6],
  [/GTX\s*1660\s*Ti/i, 6], [/GTX\s*1660/i, 6], [/GTX\s*1080\s*Ti/i, 11], [/GTX\s*1080/i, 8], [/GTX\s*1070/i, 8],
  [/GTX\s*1060/i, 6], [/GTX\s*1050\s*Ti/i, 4], [/GTX\s*1650/i, 4],
  [/RTX\s*6000\s*Ada/i, 48], [/RTX\s*5000\s*Ada/i, 32], [/RTX\s*4500\s*Ada/i, 20], [/RTX\s*4000\s*Ada/i, 20],
  [/RTX\s*A6000/i, 48], [/RTX\s*A5000/i, 24], [/RTX\s*A4500/i, 12], [/RTX\s*A4000/i, 16], [/RTX\s*A2000/i, 12],
  [/H200/i, 141], [/H100/i, 80], [/A100/i, 80], [/L40S/i, 48], [/L40/i, 48], [/L4\b/i, 24], [/T4\b/i, 16], [/V100/i, 16], [/P100/i, 16],
  [/RX\s*9070\s*XT/i, 16], [/RX\s*9070/i, 16], [/RX\s*9060\s*XT/i, 16],
  [/RX\s*7900\s*XTX/i, 24], [/RX\s*7900\s*XT/i, 20], [/RX\s*7900\s*GRE/i, 16], [/RX\s*7800\s*XT/i, 16],
  [/RX\s*7700\s*XT/i, 12], [/RX\s*7600/i, 8],
  [/RX\s*6950\s*XT/i, 16], [/RX\s*6900\s*XT/i, 16], [/RX\s*6800\s*XT/i, 16], [/RX\s*6800/i, 16],
  [/RX\s*6750\s*XT/i, 12], [/RX\s*6700\s*XT/i, 12], [/RX\s*6700/i, 10], [/RX\s*6600\s*XT/i, 8], [/RX\s*6600/i, 8],
  [/RX\s*6500\s*XT/i, 4], [/RX\s*5700\s*XT/i, 8],
  [/W7900/i, 48], [/W7800/i, 32], [/W6800/i, 32], [/MI300X/i, 192], [/MI250X/i, 128], [/MI210/i, 64], [/MI100/i, 32],
  [/Arc\s*B580/i, 12], [/Arc\s*B570/i, 10], [/Arc\s*A770/i, 16], [/Arc\s*A750/i, 8], [/Arc\s*A580/i, 8], [/Arc\s*A380/i, 6], [/Arc\s*Pro\s*A60/i, 12],
];

const SOFTWARE_RE = /swiftshader|llvmpipe|softpipe|software\s*(rasterizer|renderer|adapter)|microsoft basic render|microsoft basic display|virtualbox|vmware svga|mesa offscreen|google swiftshader|apple software/i;

export function isSoftwareRenderer(raw) {
  return SOFTWARE_RE.test(String(raw || ''));
}

export function cleanGpuName(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  s = s.replace(/^ANGLE\s*\(\s*/i, '').replace(/\)\s*$/, '');
  const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2 && /^(nvidia|amd|intel|apple|google|microsoft|qualcomm|arm|imagination)$/i.test(parts[0])) {
    s = parts.slice(1).join(' ');
  }
  s = s
    .replace(/\((?:0x[0-9a-f]+|TM|R)\)/gi, '')
    .replace(/\([^)]*0x[0-9a-f]+[^)]*\)/gi, '')
    .replace(/\b(?:Direct3D\d+|D3D\d+|OpenGL Engine|OpenGL|vs_\d+_\d+|ps_\d+_\d+|PCIe\/SSE2|SSE2|Metal|Vulkan)\b.*$/i, '')
    .replace(/\s*\/\s*PCIe.*$/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s,/-]+$/, '')
    .trim();
  return s;
}

export function estimateVramGb(raw, { ramGb = 0 } = {}) {
  const name = cleanGpuName(raw);
  if (!name || isSoftwareRenderer(name)) return { vramGb: 0, known: false, gpu: false };
  if (/Apple\s+M\d/i.test(name)) {
    const ram = Number(ramGb) || 0;
    if (/Ultra/i.test(name)) return { vramGb: ram >= 96 ? 96 : 64, known: true, gpu: true };
    if (/Max/i.test(name)) return { vramGb: ram >= 64 ? 48 : 32, known: true, gpu: true };
    if (/Pro/i.test(name)) return { vramGb: ram >= 32 ? 24 : 16, known: true, gpu: true };
    return { vramGb: 8, known: true, gpu: true };
  }
  for (const [re, gb] of RULES) {
    if (re.test(name)) return { vramGb: gb, known: true, gpu: true };
  }
  const looksLikeGpu = /nvidia|geforce|rtx|gtx|radeon|amd|intel|arc|apple|adreno|mali|gpu|graphics/i.test(name);
  if (!looksLikeGpu) return { vramGb: 0, known: false, gpu: false };
  return { vramGb: 8, known: false, gpu: true };
}
