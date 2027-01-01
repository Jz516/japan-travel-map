/**
 * GitHub Private Repo Sync Engine
 * - Stores Fine-grained PAT ONLY in browser localStorage (never committed to code)
 * - Syncs travel-data.json with SHA conflict checking (prevents silent cross-device overwrites)
 * - Uploads compressed WebP photos to photos/<id>.webp in the private repo and caches in IndexedDB
 */

import { getPhotoLocal, savePhotoLocal } from './store.js?v=10';

const GH_CFG_KEY = 'tabilog_gh_config_v1';

export function getSyncConfig() {
  try {
    const raw = localStorage.getItem(GH_CFG_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return {
    owner: 'Jz516',
    repo: 'japan-travel-data',
    branch: 'main',
    path: 'travel-data.json',
    token: '',
    lastSha: null,
    lastSyncedAt: null
  };
}

export function saveSyncConfig(cfg) {
  const merged = { ...getSyncConfig(), ...cfg };
  localStorage.setItem(GH_CFG_KEY, JSON.stringify(merged));
  return merged;
}

export function clearSyncToken() {
  const cfg = getSyncConfig();
  cfg.token = '';
  cfg.lastSha = null;
  localStorage.setItem(GH_CFG_KEY, JSON.stringify(cfg));
  return cfg;
}

export function isSyncConfigured() {
  const cfg = getSyncConfig();
  return Boolean(cfg.owner && cfg.repo && cfg.token);
}

// UTF-8 safe base64 encode / decode for CJK JSON
function encodeUtf8Base64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeUtf8Base64(b64) {
  const clean = b64.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function ghHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28'
  };
}

function contentUrl(cfg, filePath = cfg.path) {
  const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
  return `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${encodedPath}`;
}

/**
 * Pull travel-data.json from the configured private GitHub repository.
 * Returns { status: 'ok'|'empty', data?, sha? }
 */
function cleanToken(t) {
  return String(t || '').replace(/\s+/g, '').trim();
}

async function parseGhError(res) {
  try {
    const j = await res.json();
    return j.message || '';
  } catch (_) {
    return '';
  }
}

function formatGhStatusError(status, msg, cfg) {
  if (status === 401) {
    return `Token 无效或已过期 (401)：请确认粘贴的是完整的 github_pat_...（不要贴成令牌名称）${msg ? ` [${msg}]` : ''}`;
  }
  if (status === 403) {
    return `Token 权限不足 (403)：请确认该 Token 勾选了私有仓库 ${cfg.owner}/${cfg.repo}，且 Repository permissions → Contents 已设为 Read and write${msg ? ` [${msg}]` : ''}`;
  }
  if (status === 422) {
    return `分支或路径参数有误 (422)：请确认分支为 main${msg ? ` [${msg}]` : ''}`;
  }
  return `同步检查失败 (${status})${msg ? `：${msg}` : ''}`;
}

export async function pullFromGitHub(overrideCfg = null) {
  const cfg = overrideCfg ? saveSyncConfig({ ...overrideCfg, token: cleanToken(overrideCfg.token) }) : getSyncConfig();
  cfg.token = cleanToken(cfg.token);
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    throw new Error('请先填写 GitHub 用户名、私有仓库名和 Token');
  }

  const url = `${contentUrl(cfg)}?ref=${encodeURIComponent(cfg.branch || 'main')}&_=${Date.now()}`;
  const res = await fetch(url, { headers: ghHeaders(cfg.token) });

  if (res.status === 404) {
    const repoRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`,
      { headers: ghHeaders(cfg.token) }
    );
    if (!repoRes.ok) {
      const msg = await parseGhError(repoRes);
      throw new Error(`无法访问仓库 ${cfg.owner}/${cfg.repo} (${repoRes.status})：请确认该 Token 在 Repository access 中勾选了 ${cfg.repo}${msg ? ` [${msg}]` : ''}`);
    }
    saveSyncConfig({ lastSha: null });
    return { status: 'empty' };
  }

  if (res.status === 401 || res.status === 403 || res.status === 422) {
    const msg = await parseGhError(res);
    throw new Error(formatGhStatusError(res.status, msg, cfg));
  }

  if (!res.ok) {
    const msg = await parseGhError(res);
    throw new Error(`拉取失败 (${res.status})${msg ? `：${msg}` : ''}`);
  }

  const json = await res.json();
  const decoded = decodeUtf8Base64(json.content || '');
  const data = JSON.parse(decoded);

  saveSyncConfig({
    lastSha: json.sha,
    lastSyncedAt: new Date().toISOString()
  });

  return { status: 'ok', data, sha: json.sha };
}

/**
 * Push local travel-data.json and any unsynced WebP photos to the private GitHub repository.
 * Includes remote SHA conflict protection so edits from another machine are never silently overwritten.
 */
export async function pushToGitHub(data, { force = false } = {}) {
  const cfg = getSyncConfig();
  cfg.token = cleanToken(cfg.token);
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    throw new Error('请先配置 GitHub 私有仓库与 Token');
  }

  // 1. Check current remote SHA for conflict safety
  let remoteSha = null;
  const checkRes = await fetch(
    `${contentUrl(cfg)}?ref=${encodeURIComponent(cfg.branch || 'main')}&_=${Date.now()}`,
    { headers: ghHeaders(cfg.token) }
  );
  if (checkRes.ok) {
    const remoteMeta = await checkRes.json();
    remoteSha = remoteMeta.sha;
    if (!force && cfg.lastSha && remoteSha && remoteSha !== cfg.lastSha) {
      const err = new Error('CONFLICT');
      err.code = 'CONFLICT';
      throw err;
    }
  } else if (checkRes.status !== 404) {
    const msg = await parseGhError(checkRes);
    throw new Error(formatGhStatusError(checkRes.status, msg, cfg));
  }

  // 2. Upload any local photos that don't yet have a ghPath
  const cloned = JSON.parse(JSON.stringify(data));
  for (const poi of cloned.pois || []) {
    if (!Array.isArray(poi.photos)) continue;
    for (const ph of poi.photos) {
      if (!ph.ghPath) {
        const localDataUrl = await getPhotoLocal(ph.id);
        if (localDataUrl) {
          const commaIdx = localDataUrl.indexOf(',');
          const b64 = commaIdx >= 0 ? localDataUrl.slice(commaIdx + 1) : localDataUrl;
          const ext = localDataUrl.startsWith('data:image/webp') ? 'webp' : 'jpg';
          const photoPath = `photos/${ph.id}.${ext}`;
          const upRes = await fetch(contentUrl(cfg, photoPath), {
            method: 'PUT',
            headers: { ...ghHeaders(cfg.token), 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: `Add photo ${ph.id}`,
              content: b64,
              branch: cfg.branch || 'main'
            })
          });
          if (upRes.ok) {
            ph.ghPath = photoPath;
          }
        }
      }
      // Never embed huge base64 strings directly inside travel-data.json
      delete ph.dataUrl;
    }
  }

  // 3. Commit travel-data.json
  const summary = `Update TabiLog (${Object.keys(cloned.municipalities || {}).length} munis, ${(cloned.railways || []).length} rails, ${(cloned.flights || []).length} flights, ${(cloned.pois || []).length} POIs)`;
  const body = {
    message: summary,
    content: encodeUtf8Base64(JSON.stringify(cloned, null, 2)),
    branch: cfg.branch || 'main'
  };
  if (remoteSha) body.sha = remoteSha;

  const putRes = await fetch(contentUrl(cfg), {
    method: 'PUT',
    headers: { ...ghHeaders(cfg.token), 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (putRes.status === 409) {
    const err = new Error('CONFLICT');
    err.code = 'CONFLICT';
    throw err;
  }

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`推送失败 (${putRes.status}): ${errText.slice(0, 140)}`);
  }

  const result = await putRes.json();
  const newSha = result.content?.sha || null;
  saveSyncConfig({
    lastSha: newSha,
    lastSyncedAt: new Date().toISOString()
  });

  return { sha: newSha, data: cloned };
}

/**
 * Load a POI photo from local IndexedDB first, falling back to private GitHub repo fetch.
 */
export async function resolvePhotoUrl(photo) {
  if (!photo) return null;
  const cached = await getPhotoLocal(photo.id);
  if (cached) return cached;

  if (photo.ghPath && isSyncConfigured()) {
    const cfg = getSyncConfig();
    try {
      const res = await fetch(
        `${contentUrl(cfg, photo.ghPath)}?ref=${encodeURIComponent(cfg.branch || 'main')}`,
        { headers: ghHeaders(cfg.token) }
      );
      if (res.ok) {
        const json = await res.json();
        const mime = photo.ghPath.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        const dataUrl = `data:${mime};base64,${(json.content || '').replace(/\s+/g, '')}`;
        await savePhotoLocal(photo.id, dataUrl);
        return dataUrl;
      }
    } catch (e) {
      console.warn('Photo fetch failed:', e);
    }
  }
  return null;
}
