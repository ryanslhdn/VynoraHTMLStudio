// src/core/aiMetadata.js
// AI-powered metadata enhancement untuk Adobe Stock.
// Mendukung Google Gemini (Interactions API + fallback generateContent)
// dan OpenAI Chat Completions.
//
// API key disimpan di localStorage browser user dan hanya dikirim
// ke provider AI yang dipilih.

const AI_CONFIG_KEY = 'vynora_ai_config_v1';
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-2.0-flash';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

// ============================================================
// CONFIG LOAD / SAVE
// ============================================================

export function loadAIConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) {
      return { provider: 'gemini', apiKey: '', model: '' };
    }
    const parsed = JSON.parse(raw);
    const provider = parsed.provider || 'gemini';
    let model = parsed.model || '';

    // Migrasi otomatis: model Gemini lama/deprecated dikosongkan
    // agar memakai default terbaru (gemini-3.8-flash).
    if (
      provider === 'gemini' &&
      model &&
      /gemini-(1\.\d|2\.0|2\.5)/i.test(model)
    ) {
      model = '';
    }

    return {
      provider,
      apiKey: parsed.apiKey || '',
      model,
    };
  } catch {
    return { provider: 'gemini', apiKey: '', model: '' };
  }
}

export function saveAIConfig(config) {
  try {
    localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config));
  } catch {}
}

// ============================================================
// CAPTURE PREVIEW CANVAS → BASE64
// ============================================================

export function capturePreviewBase64(canvas, maxSide = 768) {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return null;
  try {
    const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
    const w = Math.round(canvas.width * scale);
    const h = Math.round(canvas.height * scale);
    const c2 = document.createElement('canvas');
    c2.width = w;
    c2.height = h;
    const ctx = c2.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, w, h);
    return c2.toDataURL('image/png', 0.85).split(',')[1];
  } catch {
    return null;
  }
}

// ============================================================
// PROMPTS
// ============================================================

const SYSTEM_PROMPT = `You are a metadata expert for Adobe Stock stock footage. Your job is to generate metadata that maximizes discoverability by matching what buyers actually search for.

Rules:
- Focus on VISUAL content buyers can see. Not technical implementation.
- Title: max 70 chars, descriptive, NO brand names, NO marketing fluff.
- Description: 1-2 sentences describing visuals + usage context.
- Keywords: max 49, comma-separated, ordered by importance. Include subject, style, color, mood, format, usage context.
- Buyers search: subject ("particles", "spiral"), style ("neon", "minimal", "3d"), mood ("cinematic", "futuristic"), usage ("corporate", "business"), format ("4k", "motion graphics", "video background").
- Return ONLY valid JSON with this exact shape: {"title": "...", "description": "...", "keywords": "..."}
- No markdown, no code fences, no explanation before or after the JSON.`;

function buildUserPrompt({ code, settings, mode, baseMetadata }) {
  const meta =
    mode === 'image'
      ? `Still image, ${settings.width}x${settings.height}, ${
          settings.imageFormat === 'png' && settings.transparent
            ? 'transparent background'
            : 'with background'
        }`
      : `Video, ${settings.width}x${settings.height}, ${settings.fps}fps, ${
          settings.duration
        }s, ${settings.transparent ? 'transparent (alpha)' : 'opaque background'}`;

  const codeSnippet = (code || '').slice(0, 1500);

  return `Analyze this animation and generate Adobe Stock metadata.

Context: ${meta}

Baseline heuristic guess (improve on this):
- Title: ${baseMetadata.title}
- Subjects detected: ${baseMetadata.features.subjects.join(', ') || 'none'}
- Motion detected: ${baseMetadata.features.motions.join(', ') || 'none'}
- Colors detected: ${baseMetadata.features.colors.palette.join(', ') || 'none'}
- Styles detected: ${baseMetadata.features.styles.join(', ') || 'none'}

Code snippet (for context, do NOT include technical terms in metadata):
\`\`\`html
${codeSnippet}
\`\`\`

Look at the attached frame image if available. Generate title, description, and keywords that match what a buyer would SEE and SEARCH for. Return JSON only.`;
}

// ============================================================
// JSON PARSER
// ============================================================

function parseJsonResponse(text) {
  if (!text || typeof text !== 'string') {
    throw new Error('AI response kosong.');
  }

  const trimmed = text.trim();

  // 1. Direct parse
  try {
    return JSON.parse(trimmed);
  } catch {}

  // 2. Extract dari code fence ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {}
  }

  // 3. Extract object JSON pertama
  const objMatch = trimmed.match(/\{[\s\S]*\}/);
  if (objMatch) {
    try {
      return JSON.parse(objMatch[0]);
    } catch {}
  }

  throw new Error('AI response tidak bisa di-parse sebagai JSON.');
}

// ============================================================
// OPENAI
// ============================================================

async function callOpenAI({ apiKey, model, prompt, imageBase64 }) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: imageBase64
        ? [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${imageBase64}` },
            },
          ]
        : prompt,
    },
  ];

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: model || DEFAULT_OPENAI_MODEL,
      messages,
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 1000,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      `OpenAI API error (${res.status}): ${
        err?.error?.message || res.statusText || 'Unknown error'
      }`
    );
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return parseJsonResponse(text);
}

// ============================================================
// GEMINI HELPERS
// ============================================================

function extractGeminiText(data) {
  let text = '';

  // Schema Interactions API baru: steps array
  if (Array.isArray(data?.steps)) {
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && part.text) {
            text += part.text;
          }
        }
      }
      if (!text && step?.output?.type === 'text' && step.output.text) {
        text += step.output.text;
      }
    }
  }

  // Schema lama (generateContent / candidates)
  if (!text && Array.isArray(data?.candidates)) {
    for (const cand of data.candidates) {
      const parts = cand?.content?.parts;
      if (Array.isArray(parts)) {
        for (const p of parts) {
          if (p?.text) text += p.text;
        }
      }
    }
  }

  // Fallback umum
  if (!text && typeof data?.output_text === 'string') {
    text = data.output_text;
  }

  return text;
}

/**
 * Interactions API — key lewat query param agar tidak trigger CORS preflight.
 * Tanpa header Api-Revision. Tanpa response_mime_type.
 */
async function callGeminiInteractions({ apiKey, model, prompt, imageBase64 }) {
  const m = model?.trim() || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/interactions?key=${encodeURIComponent(
    apiKey
  )}`;

  const input = [
    {
      type: 'text',
      text: `${SYSTEM_PROMPT}\n\n${prompt}`,
    },
  ];

  if (imageBase64) {
    input.push({
      type: 'image',
      uri: `data:image/png;base64,${imageBase64}`,
      mime_type: 'image/png',
    });
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: m,
      input,
      generation_config: {
        temperature: 0.3,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const message =
      err?.error?.message || res.statusText || `HTTP ${res.status}`;
    const e = new Error(
      `Gemini Interactions API error (${res.status}): ${message}`
    );
    e.status = res.status;
    e.body = err;
    throw e;
  }

  const data = await res.json();
  const text = extractGeminiText(data);
  if (!text) {
    throw new Error('Gemini Interactions API tidak mengembalikan teks.');
  }
  return parseJsonResponse(text);
}

/**
 * Fallback: generateContent API klasik (paling kompatibel di browser).
 */
async function callGeminiGenerateContent({ apiKey, model, prompt, imageBase64 }) {
  const m = model?.trim() || DEFAULT_GEMINI_FALLBACK_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    m
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const parts = [{ text: `${SYSTEM_PROMPT}\n\n${prompt}` }];
  if (imageBase64) {
    parts.push({
      inline_data: {
        mime_type: 'image/png',
        data: imageBase64,
      },
    });
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.3,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const message =
      err?.error?.message || res.statusText || `HTTP ${res.status}`;
    const e = new Error(
      `Gemini generateContent error (${res.status}): ${message}`
    );
    e.status = res.status;
    e.body = err;
    throw e;
  }

  const data = await res.json();
  const text = extractGeminiText(data);
  if (!text) {
    throw new Error('Gemini generateContent tidak mengembalikan teks.');
  }
  return parseJsonResponse(text);
}

/**
 * Wrapper Gemini dengan strategi berlapis:
 * 1) Interactions API dengan model utama (mis. gemini-3.8-flash)
 * 2) Kalau gagal (CORS/404/400), coba generateContent dengan model yang sama
 * 3) Kalau masih gagal, coba generateContent dengan model fallback
 */
async function callGemini({ apiKey, model, prompt, imageBase64 }) {
  const primaryModel = model?.trim() || DEFAULT_GEMINI_MODEL;

  // Try 1: Interactions API
  try {
    return await callGeminiInteractions({
      apiKey,
      model: primaryModel,
      prompt,
      imageBase64,
    });
  } catch (err1) {
    console.warn(
      '[vynora] Interactions API gagal, coba generateContent:',
      err1?.message
    );
  }

  // Try 2: generateContent dengan model yang sama
  try {
    return await callGeminiGenerateContent({
      apiKey,
      model: primaryModel,
      prompt,
      imageBase64,
    });
  } catch (err2) {
    console.warn(
      '[vynora] generateContent model utama gagal, coba model fallback:',
      err2?.message
    );
  }

  // Try 3: generateContent dengan model fallback
  try {
    return await callGeminiGenerateContent({
      apiKey,
      model: DEFAULT_GEMINI_FALLBACK_MODEL,
      prompt,
      imageBase64,
    });
  } catch (err3) {
    console.error('[vynora] Semua jalur Gemini gagal:', err3);
    throw new Error(
      `Gagal memanggil Gemini. Cek API key, koneksi internet, atau blokir CORS/ekstensi browser. Detail: ${
        err3?.message || 'unknown'
      }`
    );
  }
}

// ============================================================
// SANITIZER RESULT
// ============================================================

function sanitizeResult(result, provider, model) {
  if (!result || typeof result !== 'object') {
    throw new Error('Response AI tidak lengkap (bukan objek JSON).');
  }
  if (!result.title || !result.description || !result.keywords) {
    throw new Error(
      'Response AI tidak lengkap: title, description, keywords wajib ada.'
    );
  }

  let title = String(result.title).trim();
  if (title.length > 70) {
    title = title.slice(0, 67).trimEnd() + '...';
  }

  let kwStr = result.keywords;
  if (Array.isArray(kwStr)) {
    kwStr = kwStr.join(', ');
  }
  const kwArr = String(kwStr)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 49);

  const description = String(result.description).trim();

  return {
    title,
    description,
    keywords: kwArr.join(', '),
    _aiProvider: provider,
    _aiModel: model,
  };
}

// ============================================================
// MAIN ENHANCE FUNCTION
// ============================================================

export async function enhanceMetadataWithAI({
  code,
  settings,
  mode,
  baseMetadata,
  imageBase64,
  config,
}) {
  if (!config?.apiKey?.trim()) {
    throw new Error('API key belum diisi. Buka panel AI Settings dulu.');
  }

  const provider = config.provider || 'gemini';
  const prompt = buildUserPrompt({ code, settings, mode, baseMetadata });

  let rawResult;
  let usedModel;

  if (provider === 'openai') {
    usedModel = config.model?.trim() || DEFAULT_OPENAI_MODEL;
    rawResult = await callOpenAI({
      apiKey: config.apiKey.trim(),
      model: usedModel,
      prompt,
      imageBase64,
    });
  } else if (provider === 'gemini') {
    usedModel = config.model?.trim() || DEFAULT_GEMINI_MODEL;
    rawResult = await callGemini({
      apiKey: config.apiKey.trim(),
      model: usedModel,
      prompt,
      imageBase64,
    });
  } else {
    throw new Error(`Provider tidak didukung: ${provider}`);
  }

  return sanitizeResult(rawResult, provider, usedModel);
}
