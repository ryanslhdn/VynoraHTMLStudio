// src/core/aiMetadata.js
// AI-powered metadata enhancement untuk Adobe Stock.
// Mendukung:
// - Google Gemini (Interactions API, model gemini-3.8-flash)
// - OpenAI (Chat Completions, model gpt-4o-mini)
//
// API key disimpan di localStorage (terpisah dari draft utama),
// tidak pernah dikirim ke server manapun selain provider AI pilihan user.

const AI_CONFIG_KEY = 'vynora_ai_config_v1';
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

// ============================================================
// CONFIG LOAD / SAVE (dengan migrasi model deprecated)
// ============================================================

export function loadAIConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) {
      return { provider: 'gemini', apiKey: '', model: '' };
    }
    const parsed = JSON.parse(raw);
    let model = parsed.model || '';
    const provider = parsed.provider || 'gemini';

    // Migrasi otomatis: model Gemini deprecated di-null-kan agar pakai default baru
    if (
      provider === 'gemini' &&
      model &&
      /gemini-(1\.\d|2\.0|2\.5|3\.0|3\.5)/i.test(model)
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
// HELPER: capture preview canvas → base64 (downscaled)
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
    c2.getContext('2d').drawImage(canvas, 0, 0, w, h);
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
- Return ONLY valid JSON: {"title": "...", "description": "...", "keywords": "..."}
- No markdown, no code fences, no commentary. JSON object only.`;

function buildUserPrompt({ code, settings, mode, baseMetadata }) {
  const meta =
    mode === 'image'
      ? `Still image, ${settings.width}×${settings.height}, ${
          settings.imageFormat === 'png' && settings.transparent
            ? 'transparent background'
            : 'with background'
        }`
      : `Video, ${settings.width}×${settings.height}, ${settings.fps}fps, ${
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

Code snippet (for context — do NOT include technical terms in metadata):
\`\`\`html
${codeSnippet}
\`\`\`

Look at the attached frame image if available. Generate title, description, and keywords that match what a buyer would SEE and SEARCH for. Return JSON only.`;
}

// ============================================================
// JSON PARSER (toleran terhadap noise)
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

  // 3. Extract objek JSON pertama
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
        err?.error?.message || res.statusText
      }`
    );
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return parseJsonResponse(text);
}

// ============================================================
// GEMINI — Interactions API (schema 2026-05-20)
// ============================================================

/**
 * Ekstrak teks dari response Interactions API.
 * Schema baru: { steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] }
 * Fallback schema lama: { candidates: [{ content: { parts: [{ text }] } }] }
 */
function extractGeminiText(data) {
  let text = '';

  if (Array.isArray(data?.steps)) {
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && part.text) {
            text += part.text;
          }
        }
      }
      // Beberapa varian schema menaruh di `step.output`
      if (!text && step?.output?.type === 'text' && step.output.text) {
        text += step.output.text;
      }
    }
  }

  // Fallback schema lama
  if (!text) {
    const parts = data?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      for (const p of parts) {
        if (p?.text) text += p.text;
      }
    }
  }

  // Fallback super-generic
  if (!text && typeof data?.output_text === 'string') {
    text = data.output_text;
  }

  return text;
}

/**
 * Satu percobaan request ke Gemini Interactions API.
 * @param {boolean} useResponseFormat - jika true, sertakan response_format top-level
 */
async function callGeminiOnce({ apiKey, model, prompt, imageBase64, useResponseFormat }) {
  const m = model?.trim() || DEFAULT_GEMINI_MODEL;
  const url = 'https://generativelanguage.googleapis.com/v1beta/interactions';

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

  const body = {
    model: m,
    input,
    generation_config: {
      temperature: 0.3,
    },
  };

  // response_format di TOP-LEVEL (bukan di generation_config).
  // Ini menggantikan response_mime_type yang sudah dihapus dari schema.
  if (useResponseFormat) {
    body.response_format = {
      type: 'text',
      mime_type: 'application/json',
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'Api-Revision': '2026-05-20',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const message =
      err?.error?.message || res.statusText || `HTTP ${res.status}`;

    // Lempar error dengan status code supaya caller bisa retry
    const e = new Error(`Gemini Interactions API error (${res.status}): ${message}`);
    e.status = res.status;
    e.body = err;
    throw e;
  }

  const data = await res.json();
  const text = extractGeminiText(data);

  if (!text) {
    throw new Error('Gemini tidak mengembalikan teks output.');
  }

  return parseJsonResponse(text);
}

/**
 * Wrapper callGemini dengan auto-retry:
 * - Coba pertama dengan response_format (structured JSON output)
 * - Jika API menolak field response_format (400/422), retry tanpa response_format
 *   → andalkan prompt "Return ONLY valid JSON" + parser fallback.
 */
async function callGemini({ apiKey, model, prompt, imageBase64 }) {
  try {
    return await callGeminiOnce({
      apiKey,
      model,
      prompt,
      imageBase64,
      useResponseFormat: true,
    });
  } catch (err) {
    const status = err?.status;
    const msg = String(err?.message || '');

    // Retry hanya untuk kasus response_format / unknown parameter
    const isSchemaRejection =
      (status === 400 || status === 422) &&
      /response_format|response_mime_type|unknown parameter|invalid.*field/i.test(msg);

    if (!isSchemaRejection) throw err;

    console.warn(
      '[vynora] Gemini menolak response_format, retry tanpa field tersebut:',
      msg
    );

    return callGeminiOnce({
      apiKey,
      model,
      prompt,
      imageBase64,
      useResponseFormat: false,
    });
  }
}

// ============================================================
// SANITIZER
// ============================================================

function sanitizeResult(result, provider, model) {
  if (!result || typeof result !== 'object') {
    throw new Error('Response AI tidak lengkap (bukan objek).');
  }
  if (!result.title || !result.description || !result.keywords) {
    throw new Error('Response AI tidak lengkap: title/description/keywords wajib ada.');
  }

  // Title: max 70 char
  let title = String(result.title).trim();
  if (title.length > 70) title = title.slice(0, 67).trimEnd() + '...';

  // Keywords: support array atau comma string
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

/**
 * Enhance metadata pakai AI.
 * @param {object} args
 * @param {string} args.code
 * @param {object} args.settings
 * @param {'video'|'image'} args.mode
 * @param {object} args.baseMetadata - dari buildMetadata() di stockMetadata.js
 * @param {string|null} args.imageBase64 - base64 frame preview (opsional)
 * @param {{provider, apiKey, model}} args.config
 */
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
