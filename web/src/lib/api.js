async function request(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Cannot reach the RigShare server. Check that it is running.');
  }
  let data = null;
  try { data = await response.json(); } catch { /* not JSON */ }
  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  getState(demo) {
    return request(`/api/state?demo=${demo ? '1' : '0'}`);
  },
  join(payload) {
    return request('/api/nodes/join', { method: 'POST', body: payload });
  },
  linkNode(token) {
    return request('/api/nodes/link', { method: 'POST', body: { token } });
  },
  submitJob(payload) {
    return request('/api/jobs', { method: 'POST', body: payload });
  },
  setRate(pricePerGpuHour) {
    return request('/api/settings', { method: 'PATCH', body: { pricePerGpuHour } });
  },
  setMining(nodeId, token, settings) {
    return request(`/api/nodes/${nodeId}/mining`, { method: 'POST', token, body: settings });
  },
  resetDemo() {
    return request('/api/demo/reset', { method: 'POST' });
  },
};
