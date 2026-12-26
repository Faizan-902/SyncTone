const fs = require('fs');
const os = require('os');
const path = require('path');
const dns = require('dns').promises;
const { Router } = require('express');
const { ttsEngine } = require('../engine/ttsEngine');
const { attributionEngine } = require('../engine/attribution');
const { getParsersStatus } = require('../engine/parsers');
const { config } = require('../config');
const { authenticateUser, requireRole } = require('../middleware/auth');
const { uploadParseLimiter } = require('../middleware/rateLimiter');

const router = Router();
const PARSER_CONFIG_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'synctone-config', 'parser_config.json')
  : path.resolve(__dirname, '../../data/parser_config.json');

const VALID_ENGINES = new Set(['heuristic', 'gemini', 'ollama', 'ocr', 'unlimited-ocr']);
const VALID_SENSITIVITIES = new Set(['balanced', 'aggressive', 'strict']);
const VALID_QUOTE_STYLES = new Set(['auto', 'double', 'single']);

function getDefaultParserConfig() {
  return {
    activeEngine: 'heuristic',
    heuristic: {
      sensitivity: 'balanced',
      turnTaking: true,
      quoteStyle: 'auto',
    },
    gemini: {
      apiKey: config.gemini?.apiKey || '',
      model: config.gemini?.model || 'gemini-2.5-flash',
      temperature: 0.1,
    },
    ollama: {
      url: config.ollama?.url || 'http://localhost:11434',
      model: config.ollama?.model || 'llama3:8b',
    },
    ocr: {
      baseUrl: config.unlimitedOcr?.url || config.unlimitedOcr?.baseUrl || 'http://localhost:8000/v1',
      model: config.unlimitedOcr?.model || 'baidu/Unlimited-OCR',
    },
  };
}

function normalizeEngineName(engine) {
  const raw = String(engine || '').trim().toLowerCase();
  if (raw === 'unlimited-ocr' || raw === 'unlimited_ocr') return 'ocr';
  if (VALID_ENGINES.has(raw)) return raw;
  return 'heuristic';
}

function sanitizeParserConfig(incoming = {}, baseConfig = null) {
  const defaults = baseConfig || getDefaultParserConfig();
  const src = incoming && typeof incoming === 'object' ? incoming : {};
  const ocrSrc = src.ocr || src['unlimited-ocr'] || src.unlimited_ocr || {};
  const heurSrc = src.heuristic || {};
  const gemSrc = src.gemini || {};
  const ollSrc = src.ollama || {};

  const tempNum = gemSrc.temperature !== undefined ? Number(gemSrc.temperature) : defaults.gemini.temperature;
  const clampedTemp = Number.isFinite(tempNum) ? Math.max(0, Math.min(1, Number(tempNum.toFixed(2)))) : defaults.gemini.temperature;

  return {
    activeEngine:
      src.activeEngine !== undefined
        ? normalizeEngineName(src.activeEngine)
        : normalizeEngineName(defaults.activeEngine),
    heuristic: {
      sensitivity: VALID_SENSITIVITIES.has(heurSrc.sensitivity)
        ? heurSrc.sensitivity
        : defaults.heuristic.sensitivity,
      turnTaking:
        typeof heurSrc.turnTaking === 'boolean'
          ? heurSrc.turnTaking
          : defaults.heuristic.turnTaking,
      quoteStyle: VALID_QUOTE_STYLES.has(heurSrc.quoteStyle)
        ? heurSrc.quoteStyle
        : defaults.heuristic.quoteStyle,
    },
    gemini: {
      apiKey:
        gemSrc.clearApiKey === true
          ? ''
          : typeof gemSrc.apiKey === 'string' && gemSrc.apiKey.trim().length > 0
            ? gemSrc.apiKey.trim()
            : defaults.gemini.apiKey,
      model:
        typeof gemSrc.model === 'string' && gemSrc.model.trim()
          ? gemSrc.model.trim()
          : defaults.gemini.model,
      temperature: clampedTemp,
    },
    ollama: {
      url:
        typeof ollSrc.url === 'string' && ollSrc.url.trim()
          ? ollSrc.url.trim().replace(/\/+$/, '')
          : defaults.ollama.url,
      model:
        typeof ollSrc.model === 'string' && ollSrc.model.trim()
          ? ollSrc.model.trim()
          : defaults.ollama.model,
    },
    ocr: {
      baseUrl:
        typeof ocrSrc.baseUrl === 'string' && ocrSrc.baseUrl.trim()
          ? ocrSrc.baseUrl.trim().replace(/\/+$/, '')
          : defaults.ocr.baseUrl,
      model:
        typeof ocrSrc.model === 'string' && ocrSrc.model.trim()
          ? ocrSrc.model.trim()
          : defaults.ocr.model,
    },
  };
}

function loadParserConfig() {
  const defaults = getDefaultParserConfig();
  try {
    if (fs.existsSync(PARSER_CONFIG_PATH)) {
      const raw = fs.readFileSync(PARSER_CONFIG_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      return sanitizeParserConfig(parsed, defaults);
    }
  } catch (err) {
    console.warn(`[Status] Failed to read ${PARSER_CONFIG_PATH}: ${err.message}`);
  }
  return defaults;
}

function saveParserConfig(incoming) {
  const current = loadParserConfig();
  const next = sanitizeParserConfig(incoming, current);
  fs.mkdirSync(path.dirname(PARSER_CONFIG_PATH), { recursive: true });
  fs.writeFileSync(PARSER_CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function isDisallowedSsrfHostname(hostname) {
  let host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (host.startsWith('::ffff:')) {
    const mapped = host.slice(7);
    const hexMapped = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMapped) {
      const hi = parseInt(hexMapped[1], 16);
      const lo = parseInt(hexMapped[2], 16);
      host = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    } else {
      host = mapped;
    }
  }
  if (
    host === '0.0.0.0' ||
    host === '::' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.internal') ||
    host.startsWith('169.254.') ||
    host === 'fe80::' ||
    host.startsWith('fe80:')
  ) {
    return true;
  }
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  if (isProd) {
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '::1' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
      /^fc00:|^fd/i.test(host)
    ) {
      return true;
    }
  }
  return false;
}

function validateHttpUrl(value) {
  try {
    const parsed = new URL(String(value || ''));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isDisallowedSsrfHostname(parsed.hostname)) return false;
    return true;
  } catch (_) {
    return false;
  }
}

async function assertSafeHttpUrl(value) {
  if (!validateHttpUrl(value)) return false;
  try {
    const parsed = new URL(String(value || ''));
    const hostname = String(parsed.hostname || '').replace(/^\[|\]$/g, '');
    const results = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!Array.isArray(results) || results.length === 0) return false;
    for (const entry of results) {
      if (isDisallowedSsrfHostname(entry.address)) return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

function redactParserConfig(cfg) {
  return {
    ...cfg,
    gemini: {
      model: cfg.gemini?.model || 'gemini-2.5-flash',
      temperature: cfg.gemini?.temperature ?? 0.1,
      apiKey: '',
      hasKey: Boolean(cfg.gemini?.apiKey),
    },
    geminiConfigured: Boolean(cfg.gemini?.apiKey),
  };
}

// GET /api/status/parser-config
router.get('/status/parser-config', (_req, res) => {
  const cfg = loadParserConfig();
  return res.json(redactParserConfig(cfg));
});

// POST /api/status/parser-config
router.post('/status/parser-config', uploadParseLimiter, authenticateUser, requireRole('admin'), async (req, res) => {
  try {
    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    const incomingOllamaUrl = payload?.ollama?.url;
    if (incomingOllamaUrl !== undefined && incomingOllamaUrl !== '' && !(await assertSafeHttpUrl(incomingOllamaUrl))) {
      return res.status(400).json({ ok: false, error: 'Invalid or disallowed Ollama URL; must start with http:// or https://' });
    }
    const incomingOcrUrl = payload?.ocr?.baseUrl || payload?.['unlimited-ocr']?.baseUrl;
    if (incomingOcrUrl !== undefined && incomingOcrUrl !== '' && !(await assertSafeHttpUrl(incomingOcrUrl))) {
      return res.status(400).json({ ok: false, error: 'Invalid or disallowed Vision OCR baseUrl; must start with http:// or https://' });
    }

    const saved = saveParserConfig(payload);
    const safeSaved = redactParserConfig(saved);
    return res.json({
      ok: true,
      config: safeSaved,
      ...safeSaved,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /api/status/parser-test
router.post('/status/parser-test', uploadParseLimiter, authenticateUser, requireRole('admin'), async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawEngine = String(body.engine || body.activeEngine || '').trim().toLowerCase();
  if (!rawEngine || !VALID_ENGINES.has(rawEngine)) {
    return res.status(400).json({ ok: false, reachable: false, error: `Unsupported parser engine '${body.engine}'` });
  }

  const engine = normalizeEngineName(rawEngine);
  const saved = loadParserConfig();
  const engCfg = body.config && typeof body.config === 'object' ? body.config : {};

  if (engine === 'heuristic') {
    return res.json({
      ok: true,
      engine: 'heuristic',
      reachable: true,
      message: 'Heuristic rule-based parser is ready',
    });
  }

  if (engine === 'gemini') {
    const apiKey = String(engCfg.apiKey !== undefined ? engCfg.apiKey : saved.gemini.apiKey || '').trim();
    const model = String(engCfg.model || saved.gemini.model || 'gemini-2.5-flash').trim();
    if (!apiKey) {
      return res.json({
        ok: false,
        engine: 'gemini',
        reachable: false,
        error: 'Gemini API key is required',
      });
    }
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!resp.ok) {
        let errDetail = `Gemini API returned HTTP ${resp.status}`;
        try {
          const errJson = await resp.json();
          if (errJson?.error?.message) errDetail = errJson.error.message;
        } catch (_) {}
        return res.json({
          ok: false,
          engine: 'gemini',
          reachable: false,
          status: resp.status,
          error: errDetail,
        });
      }
      const data = await resp.json();
      const models = (data.models || [])
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((name) => name.includes('gemini'));
      return res.json({
        ok: true,
        engine: 'gemini',
        reachable: true,
        model,
        models,
        message: `Connected to Gemini (${models.length} models accessible)`,
      });
    } catch (err) {
      return res.json({
        ok: false,
        engine: 'gemini',
        reachable: false,
        error: err.message || 'Failed to reach Gemini API',
      });
    }
  }

  if (engine === 'ollama') {
    const url = String(engCfg.url || saved.ollama.url || 'http://localhost:11434').trim().replace(/\/+$/, '');
    const model = String(engCfg.model || saved.ollama.model || 'llama3:8b').trim();
    if (!(await assertSafeHttpUrl(url))) {
      return res.status(400).json({ ok: false, engine: 'ollama', reachable: false, error: 'Invalid or disallowed Ollama URL' });
    }
    try {
      const resp = await fetch(`${url}/api/tags`, {
        signal: AbortSignal.timeout(4000),
        redirect: 'manual',
      });
      if (!resp.ok) {
        return res.json({
          ok: false,
          engine: 'ollama',
          reachable: false,
          url,
          models: [],
          error: `Ollama returned HTTP ${resp.status}`,
        });
      }
      const data = await resp.json();
      const models = (data.models || [])
        .map((m) => m.name || m.model)
        .filter(Boolean);
      return res.json({
        ok: true,
        engine: 'ollama',
        reachable: true,
        url,
        model,
        models,
        message: `Ollama reachable (${models.length} local model${models.length === 1 ? '' : 's'})`,
      });
    } catch (err) {
      return res.json({
        ok: false,
        engine: 'ollama',
        reachable: false,
        url,
        models: [],
        error: err.message || 'Ollama server unreachable',
      });
    }
  }

  // engine === 'ocr'
  const baseUrl = String(engCfg.baseUrl || saved.ocr.baseUrl || 'http://localhost:8000/v1').trim().replace(/\/+$/, '');
  const model = String(engCfg.model || saved.ocr.model || 'baidu/Unlimited-OCR').trim();
  if (!(await assertSafeHttpUrl(baseUrl))) {
    return res.status(400).json({ ok: false, engine: 'ocr', reachable: false, error: 'Invalid or disallowed Vision OCR baseUrl' });
  }
  try {
    const resp = await fetch(`${baseUrl}/models`, {
      signal: AbortSignal.timeout(4000),
      redirect: 'manual',
    });
    if (!resp.ok) {
      return res.json({
        ok: false,
        engine: 'ocr',
        reachable: false,
        baseUrl,
        model,
        models: [],
        error: `OCR endpoint returned HTTP ${resp.status}`,
      });
    }
    const data = await resp.json();
    const models = (data.data || data.models || [])
      .map((m) => m.id || m.name)
      .filter(Boolean);
    return res.json({
      ok: true,
      engine: 'ocr',
      reachable: true,
      baseUrl,
      model,
      models,
      message: `Vision OCR reachable (${models.length} model${models.length === 1 ? '' : 's'})`,
    });
  } catch (err) {
    return res.json({
      ok: false,
      engine: 'ocr',
      reachable: false,
      baseUrl,
      model,
      models: [],
      error: err.message || 'Vision OCR endpoint unreachable',
    });
  }
});

// GET /api/status/models
router.get('/status/models', async (req, res) => {
  const probe = req.query.probe === 'true' || req.query.probe === '1';
  const savedConfig = loadParserConfig();
  const [ttsStatus, llmAvailable, parsersStatus] = await Promise.all([
    ttsEngine.checkModelAvailable({ probe }),
    attributionEngine.checkAvailability(),
    getParsersStatus({
      geminiApiKey: savedConfig.gemini.apiKey,
      geminiModel: savedConfig.gemini.model,
      ollamaUrl: savedConfig.ollama.url,
      ollamaModel: savedConfig.ollama.model,
      ocrBaseUrl: savedConfig.ocr.baseUrl,
      ocrModel: savedConfig.ocr.model,
      unlimitedOcrUrl: savedConfig.ocr.baseUrl,
      unlimitedOcrModel: savedConfig.ocr.model,
    }),
  ]);

  return res.json({
    tts: ttsStatus,
    kokoro: {
      available: Boolean((ttsStatus.model_exists && ttsStatus.voices_exists) || ttsStatus.cloud_ready),
      local_onnx: Boolean(ttsStatus.model_exists && ttsStatus.voices_exists),
      cloud_bridge: Boolean(!(ttsStatus.model_exists && ttsStatus.voices_exists) && ttsStatus.cloud_ready),
      model_path: ttsStatus.model_path,
    },
    paradee: {
      available: Boolean(ttsStatus.paradee_ready || ttsStatus.cloud_ready),
      local_onnx: Boolean(ttsStatus.paradee_ready),
      cloud_bridge: Boolean(!ttsStatus.paradee_ready && ttsStatus.cloud_ready),
      model_path: ttsStatus.paradee_model_path,
      voices: ttsStatus.paradee_voices || ['bm_fable', 'bf_isabella', 'am_puck', 'af_heart'],
      mixed_mode_ready: true,
    },
    parsers: parsersStatus,
    parser_config: {
      activeEngine: savedConfig.activeEngine,
      geminiConfigured: Boolean(savedConfig.gemini.apiKey),
      ollamaUrl: savedConfig.ollama.url,
      ollamaModel: savedConfig.ollama.model,
      ocrBaseUrl: savedConfig.ocr.baseUrl,
      ocrModel: savedConfig.ocr.model,
    },
    llm: {
      available: llmAvailable,
      model: savedConfig.ollama.model || config.ollama.model,
      url: savedConfig.ollama.url || config.ollama.url,
    },
  });
});

router.loadParserConfig = loadParserConfig;
router.saveParserConfig = saveParserConfig;
router.getParserConfigPath = () => PARSER_CONFIG_PATH;
router.validateHttpUrl = validateHttpUrl;
router.assertSafeHttpUrl = assertSafeHttpUrl;

module.exports = router;
