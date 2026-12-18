// src/core/aiMetadata.js
// AI-powered metadata enhancement.
// Mendukung Gemini Interactions API (model gemini-3.8-flash) dan OpenAI.

const AI_CONFIG_KEY = 'vynora_ai_config_v1';
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

export function loadAIConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) {
      return { provider: 'gemini', apiKey: '', model: '' };
    }
    const parsed = JSON.parse(raw);
    let model = parsed.model || '';

    // Migrasi otomatis: model lama yang sudah deprecated di-null-kan
    if (
      parsed.provider === 'gemini' &&
      (!model || model.includes('gemini-2.0') || model.includes('gemini-1.5'))
    ) {
      model = '';
    }

    return {
      provider: parsed.provider || 'gemini',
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

const SYSTEM_PROMPT = `You are a metadata expert for Adobe Stock stock footage. Your job is to generate metadata that maximizes discoverability by matching what buyers actually search for.

Rules:
- Focus on VISUAL content buyers can see. Not technical implementation.
- Title: max 70 chars, descriptive, NO brand names, NO marketing fluff.
- Description: 1-2 sentences describing visuals + usage context.
- Keywords: max 49, comma-separated, ordered by importance. Include subject, style, color, mood, format, usage context.
- Return ONLY valid JSON: {"title": "...", "description": "...", "keywords": "..."}`;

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

Code snippet:
\`\`\`html
${codeSnippet}
\`\`\`

Look at the attached frame image if available. Generate title, description, and keywords based on what buyers would SEE and SEARCH. Return JSON only.`;
}

function parseJsonResponse(text) {
  try {
    return JSON.parse(text);
  } catch {}
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      return JSON.parse(match[0]);
    } catch {}
  }
  throw new Error('AI response tidak bisa di-parse sebagai JSON.');
}

// ============================================================
// OpenAI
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
// Gemini — Interactions API (model gemini-3.8-flash)
// ============================================================

async function callGemini({ apiKey, model, prompt, imageBase64 }) {
  // Pastikan pakai model baru, bukan gemini-2.0-flash yang deprecated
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

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      model: m,
      input,
      generation_config: {
        response_mime_type: 'application/json',
        temperature: 0.3,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      `Gemini Interactions API error (${res.status}): ${
        err?.error?.message || res.statusText
      }`
    );
  }

  const data = await res.json();

  // Interactions API mengembalikan array `steps`.
  // Ambil output model dari step bertipe model_output.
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
    }
  }

  // Fallback kalau response ternyata masih gaya lama
  if (!text) {
    text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  if (!text) {
    throw new Error('Gemini tidak mengembalikan teks output.');
  }

  return parseJsonResponse(text);
}

// ============================================================
// Main Enhance Function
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

  const prompt = buildUserPrompt({ code, settings, mode, baseMetadata });

  let result;

  if (config.provider === 'openai') {
    result = await callOpenAI({
      apiKey: config.apiKey.trim(),
      model: config.model?.trim() || DEFAULT_OPENAI_MODEL,
      prompt,
      imageBase64,
    });
  } else if (config.provider === 'gemini') {
    result = await callGemini({
      apiKey: config.apiKey.trim(),
      model: config.model?.trim() || DEFAULT_GEMINI_MODEL,
      prompt,
      imageBase64,
    });
  } else {
    throw new Error(`Provider tidak didukung: ${config.provider}`);
  }

  if (!result.title || !result.description || !result.keywords) {
    throw new Error('Response AI tidak lengkap. Coba lagi.');
  }

  let title = String(result.title).trim();
  if (title.length > 70) title = title.slice(0, 67) + '...';

  let kwStr = result.keywords;
  if (Array.isArray(kwStr)) kwStr = kwStr.join(', ');

  const kwArr = String(kwStr)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 49);

  return {
    title,
    description: String(result.description).trim(),
    keywords: kwArr.join(', '),
    _aiProvider: config.provider,
    _aiModel:
      config.model?.trim() ||
      (config.provider === 'openai'
        ? DEFAULT_OPENAI_MODEL
        : DEFAULT_GEMINI_MODEL),
  };
}
