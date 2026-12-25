export const GITHUB_URL = 'https://github.com/mohammadHarrisBin/rigshare';
export const APP_NAME = 'RigShare';
export const JOB_PRESETS = [
  { label: 'Llama 3 8B', title: 'Run Llama 3 8B · chat batch', model: 'meta-llama/Meta-Llama-3-8B-Instruct', vramGb: 8, gpuHours: 1 },
  { label: 'Mistral 7B', title: 'Run Mistral 7B · support replies', model: 'mistralai/Mistral-7B-Instruct-v0.3', vramGb: 6, gpuHours: 0.5 },
  { label: 'SDXL images', title: 'Stable Diffusion XL · 4 images', model: 'stabilityai/stable-diffusion-xl-base-1.0', vramGb: 10, gpuHours: 1.5 },
  { label: 'Qwen 14B', title: 'Run Qwen2.5 14B · code review', model: 'Qwen/Qwen2.5-14B-Instruct', vramGb: 12, gpuHours: 2 },
  { label: 'Llama 70B', title: 'Run Llama 3 70B · chat batch', model: 'meta-llama/Meta-Llama-3-70B-Instruct', vramGb: 64, gpuHours: 4 },
];
