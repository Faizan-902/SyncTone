/**
 * SyncTone — Reusable Cookie-Authenticated API Client
 *
 * Adheres to The Cookie Rule: Auth tokens are managed strictly via
 * httpOnly, Secure, SameSite=Lax cookies. Never touches localStorage/sessionStorage.
 * All requests explicitly supply `credentials: 'include'`.
 */

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

const ENV_API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE_URL) || '';
const ENV_UPLOAD_API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_UPLOAD_API_BASE_URL) || '';
const ENV_BACKEND_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_BACKEND_ORIGIN) || '';

const API_BASE = (ENV_API_BASE || '/api').replace(/\/$/, '');
const UPLOAD_API_BASE = (ENV_UPLOAD_API_BASE || API_BASE).replace(/\/$/, '');

const NOVEL_CACHE_KEYS = [
  'synctone_cached_novels_all',
  'synctone_cached_novels_verified',
  'synctone_cached_novels_community',
];
let lastNovelMutationAt = 0;

export function clearNovelCatalogCache() {
  lastNovelMutationAt = Date.now();
  try {
    if (typeof sessionStorage !== 'undefined') {
      for (const key of NOVEL_CACHE_KEYS) {
        sessionStorage.removeItem(key);
      }
    }
  } catch (_) {}
}

export function shouldForceFreshNovels() {
  return lastNovelMutationAt > 0 && Date.now() - lastNovelMutationAt < 60000;
}

export function resolveMediaUrl(url) {
  if (!url || typeof url !== 'string') return url;
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  if (ENV_BACKEND_ORIGIN && url.startsWith('/')) {
    return `${ENV_BACKEND_ORIGIN.replace(/\/$/, '')}${url}`;
  }
  return url;
}

function getFriendlyError(status, data) {
  const serverMsg = data && typeof data === 'object' && (data.error || data.detail || data.message);
  if (data?.code === 'PERMANENT_DELETION_DISABLED' && serverMsg) {
    return serverMsg;
  }
  if (status === 401) return 'Please sign in to continue.';
  if (status === 403) return "You don't have permission to do that.";
  if (status === 404) return "We couldn't find what you were looking for.";
  if (status === 429) return 'Too many requests — please wait a moment and try again.';
  if (status >= 500) return 'Something went wrong on our end. Please try again shortly.';
  // Use server message only if it doesn't contain technical terms
  if (serverMsg && !/(status|error|exception|stack|sql|db|mongo|postgres|prisma)/i.test(serverMsg)) {
    return serverMsg;
  }
  return 'Something went wrong. Please try again.';
}

async function request(endpoint, options = {}) {
  const { apiBaseOverride, ...fetchOptions } = options;
  const activeBase = apiBaseOverride || API_BASE;
  const url = endpoint.startsWith('http')
    ? endpoint
    : `${activeBase}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

  const headers = {
    Accept: 'application/json',
    ...(fetchOptions.headers || {}),
  };

  const isFormData = typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  if (!isFormData) {
    if (fetchOptions.body && typeof fetchOptions.body === 'object') {
      headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(fetchOptions.body);
    } else if (typeof fetchOptions.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
  }

  const config = {
    method: 'GET',
    credentials: 'include', // Non-negotiable Cookie Rule
    ...fetchOptions,
    headers,
  };

  const isGet = !fetchOptions.method || fetchOptions.method === 'GET';
  const maxRetries = isGet ? 2 : 0;
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (config.signal?.aborted) {
      throw config.signal.reason || new DOMException('The operation was aborted.', 'AbortError');
    }
    if (attempt > 0) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          cleanup();
          resolve();
        }, attempt * 1000);
        const onAbort = () => {
          clearTimeout(timer);
          cleanup();
          reject(config.signal.reason || new DOMException('The operation was aborted.', 'AbortError'));
        };
        const cleanup = () => config.signal?.removeEventListener?.('abort', onAbort);
        config.signal?.addEventListener?.('abort', onAbort, { once: true });
      });
    }

    try {
      const response = await fetch(url, config);

      let data = null;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch (_) {
          data = null;
        }
      } else {
        try {
          data = await response.text();
        } catch (_) {
          data = null;
        }
      }

      // Retry transient free-tier cold-wake gateway codes (502, 503, 504) on idempotent GETs
      if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt < maxRetries) {
        lastError = new ApiError(getFriendlyError(response.status, null), response.status, null);
        continue;
      }

      if (!response.ok) {
        const errorMsg = getFriendlyError(response.status, data);
        throw new ApiError(errorMsg, response.status, data);
      }

      return data;
    } catch (networkError) {
      if (networkError instanceof ApiError) throw networkError;
      if (networkError.name === 'AbortError' || config.signal?.aborted) {
        throw networkError;
      }
      lastError = new ApiError('Check your connection and try again.', 0, null);
      if (attempt < maxRetries) continue;
    }
  }

  throw lastError;
}

export const api = {
  get: (endpoint, options) => request(endpoint, { method: 'GET', ...options }),
  post: (endpoint, body, options) => request(endpoint, { method: 'POST', body, ...options }),
  put: (endpoint, body, options) => request(endpoint, { method: 'PUT', body, ...options }),
  patch: (endpoint, body, options) => request(endpoint, { method: 'PATCH', body, ...options }),
  delete: (endpoint, options) => {
    if (typeof endpoint === 'string' && /^\/?(api\/)?novels(\/|$)/i.test(endpoint.trim())) {
      return Promise.reject(
        new ApiError(
          'Permanent deletion of novels is prohibited. SyncTone preserves all literary works.',
          403,
          { code: 'PERMANENT_DELETION_DISABLED' }
        )
      );
    }
    return request(endpoint, { method: 'DELETE', ...options });
  },

  // Auth Endpoints
  auth: {
    register: (username, email, password, role = 'reader') =>
      api.post('/auth/register', { username, email, password, role }),
    login: (email, password) =>
      api.post('/auth/login', { email, password }),
    logout: () =>
      api.post('/auth/logout'),
    me: () =>
      api.get('/auth/session'),
    session: () =>
      api.get('/auth/session'),
    providers: () =>
      api.get('/auth/providers'),
    oauthNeonSession: (token, provider = 'google') =>
      api.post('/auth/oauth/neon-session', { token, provider }),
    passkey: {
      registerOptions: (payload = {}) => api.post('/auth/passkey/register-options', payload),
      registerVerify: (payload) => api.post('/auth/passkey/register-verify', payload),
      loginOptions: (payload = {}) => api.post('/auth/passkey/login-options', payload),
      loginVerify: (payload) => api.post('/auth/passkey/login-verify', payload),
      list: () => api.get('/auth/passkeys'),
      remove: (credentialId) => api.delete(`/auth/passkeys/${encodeURIComponent(credentialId)}`),
    },
    profile: {
      get: () => api.get('/auth/profile'),
      update: (payload) => api.patch('/auth/profile', payload),
      changePassword: (payload) => api.post('/auth/password', payload),
    },
  },

  // Novels Endpoints
  novels: {
    list: (channel, opts = {}) => {
      const { fresh, ...reqOpts } = opts || {};
      const params = new URLSearchParams();
      if (channel) params.set('channel', channel);
      const shouldBypass = Boolean(fresh || shouldForceFreshNovels());
      if (shouldBypass) {
        params.set('fresh', '1');
      }
      const qs = params.toString();
      return api.get(`/novels${qs ? `?${qs}` : ''}`, {
        ...(shouldBypass ? { cache: 'no-store' } : {}),
        ...reqOpts,
      });
    },
    get: (id, opts) => api.get(`/novels/${id}`, opts),
    create: async (novelData) => {
      const res = await api.post('/novels', novelData);
      clearNovelCatalogCache();
      return res;
    },
    patch: async (id, data) => {
      const res = await api.patch(`/novels/${id}`, data);
      clearNovelCatalogCache();
      return res;
    },
    delete: (_id) =>
      Promise.reject(
        new ApiError(
          'Permanent deletion of novels is prohibited. SyncTone preserves all literary works.',
          403,
          { code: 'PERMANENT_DELETION_DISABLED' }
        )
      ),
    uploadChapter: async (novelId, chapterData) => {
      const res = await api.post(`/novels/${novelId}/chapters`, chapterData);
      clearNovelCatalogCache();
      return res;
    },
    parseFile: (payload, parserEngine = 'heuristic', parserConfig = null) => {
      if (typeof FormData !== 'undefined' && payload instanceof FormData) {
        if (parserEngine && !payload.has('parser_engine')) {
          payload.append('parser_engine', parserEngine);
        }
        if (parserConfig && !payload.has('parser_config')) {
          payload.append('parser_config', JSON.stringify(parserConfig));
        }
        const resolvedEngine = payload.get('parser_engine') || parserEngine || 'heuristic';
        return request(
          `/novels/parse-file?parser_engine=${encodeURIComponent(resolvedEngine)}`,
          { method: 'POST', body: payload, apiBaseOverride: UPLOAD_API_BASE }
        );
      }
      const bodyPayload =
        payload && typeof payload === 'object'
          ? {
              parser_engine: parserEngine,
              ...(parserConfig ? { parser_config: parserConfig } : {}),
              ...payload,
            }
          : payload;
      return api.post('/novels/parse-file', bodyPayload, { apiBaseOverride: UPLOAD_API_BASE });
    },
    uploadAsset: (payload) => {
      if (typeof FormData !== 'undefined' && payload instanceof FormData) {
        return request('/novels/upload-asset', {
          method: 'POST',
          body: payload,
          apiBaseOverride: UPLOAD_API_BASE,
        });
      }
      return api.post('/novels/upload-asset', payload, { apiBaseOverride: UPLOAD_API_BASE });
    },
  },

  // Chapters & Synthesis Endpoints
  chapters: {
    list: () => api.get('/chapters'),
    get: (id) => api.get(`/chapters/${id}`),
    getSegments: (id) => api.get(`/chapters/${id}/segments`),
    getManifest: (id) => api.get(`/manifest/${id}`),
    uploadDirect: (text, title) => api.post('/upload', { text, title }),
    parse: (chapterId, parserEngine, parserConfig) => {
      const body = {};
      if (parserEngine) body.parser_engine = parserEngine;
      if (parserConfig && typeof parserConfig === 'object') body.parser_config = parserConfig;
      return api.post(`/parse/${chapterId}`, Object.keys(body).length > 0 ? body : undefined);
    },
    synthesize: (chapterId, engine) =>
      api.post(`/synthesize/${chapterId}`, engine ? { engine } : undefined),
  },

  // Voices Endpoints
  voices: {
    list: () => api.get('/voices'),
    assign: ({ character_id, new_voice_id, chapter_id, novel_id }) => {
      const payload = { character_id, new_voice_id, chapter_id };
      if (novel_id) payload.novel_id = novel_id;
      return api.post('/voices/assign', payload);
    },
  },

  // Playback Endpoints
  playback: {
    getProgress: (novelId, userId) => {
      const params = new URLSearchParams({ novel_id: novelId });
      if (userId) params.append('user_id', userId);
      return api.get(`/playback/progress?${params.toString()}`);
    },
    saveProgress: ({ novel_id, chapter_id, segment_order = 0, position_ms = 0, user_id }) =>
      api.post('/playback/progress', { novel_id, chapter_id, segment_order, position_ms, user_id }),
    history: () => api.get('/playback/history'),
    removeHistory: (novelId) => api.delete(`/playback/history/${encodeURIComponent(novelId)}`),
  },

  // Status & Health
  status: {
    models: (opts = {}) => api.get(`/status/models${opts && opts.probe ? '?probe=true' : ''}`),
    getParserConfig: () => api.get('/status/parser-config'),
    updateParserConfig: (config) => api.post('/status/parser-config', config),
    testParserConnection: (payload) => api.post('/status/parser-test', payload),
    health: () => request('/health'),
  },
};

export default api;
