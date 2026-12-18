// src/core/aiMetadata.js
// AI-powered metadata enhancement.
// Mendukung OpenAI (GPT-4o/mini) dan Google Gemini (2.0 Flash).
// API key disimpan terpisah di localStorage, TIDAK di draft utama.

const AI_CONFIG_KEY = 'vynora_ai_config_v1';

export function loadAIConfig() {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY);
    if (!raw) return { provider: 'gemini', apiKey: '', model: '' };
    const parsed = JSON.parse(raw);
    return {
      provider: parsed.provider || 'gemini',
      apiKey: parsed.apiKey || '',
      model: parsed.model || '',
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

/**
 * Capture preview canvas → base64 PNG (downscaled untuk efisiensi API).
 */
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
- Buyers search: subject ("particles", "spiral"), style ("neon", "minimal", "3d"), mood ("cinematic", "futuristic"), usage ("corporate", "business"), format ("4k", "motion graphics", "video background").
- Return ONLY valid JSON: {"title": "...", "description": "...", "keywords": "..."}`;

function buildUserPrompt({ code, settings, mode, baseMetadata }) {
  const meta = mode === 'image'
    ? `Still image, ${settings.width}×${settings.height}, ${settings.imageFormat === 'png' && settings.transparent ? 'transparent background' : 'with background'}`
    : `Video, ${settings.width}×${settings.height}, ${settings.fps}fps, ${settings.duration}s, ${settings.transparent ? 'transparent (alpha)' : 'opaque background'}`;

  // Trim code untuk hemat token (max 1500 chars)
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

Look at the attached frame image to see the actual visual. Generate title, description, and keywords that match what a buyer would SEE and SEARCH for. Return JSON only.`;
}

function parseJsonResponse(text) {
  // Coba extract JSON from response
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
      model: model || (imageBase64 ? 'gpt-4o-mini' : 'gpt-4o-mini'),
      messages,
      response_format: { type: 'json_object' },
      temperature: 0.3,
      max_tokens: 1000,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`OpenAI API error (${res.status}): ${err?.error?.message || res.statusText}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return parseJsonResponse(text);
}

async function callGemini({ apiKey, model, prompt, imageBase64 }) {
  const m = model || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`;

  const parts = [{ text: `${SYSTEM_PROMPT}\n\n${prompt}` }];
  if (imageBase64) {
    parts.push({
      inline_data: { mime_type: 'image/png', data: imageBase64 },
    });
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.3,
      },
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Gemini API error (${res.status}): ${err?.error?.message || res.statusText}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return parseJsonResponse(text);
}

/**
 * Enhance metadata dengan AI.
 * @param {object} args
 * @param {string} args.code
 * @param {object} args.settings
 * @param {'video'|'image'} args.mode
 * @param {object} args.baseMetadata - dari buildMetadata()
 * @param {string|null} args.imageBase64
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

  const prompt = buildUserPrompt({ code, settings, mode, baseMetadata });

  let result;
  if (config.provider === 'openai') {
    result = await callOpenAI({
      apiKey: config.apiKey.trim(),
      model: config.model?.trim(),
      prompt,
      imageBase64,
    });
  } else if (config.provider === 'gemini') {
    result = await callGemini({
      apiKey: config.apiKey.trim(),
      model: config.model?.trim(),
      prompt,
      imageBase64,
    });
  } else {
    throw new Error(`Provider tidak didukung: ${config.provider}`);
  }

  if (!result.title || !result.description || !result.keywords) {
    throw new Error('Response AI tidak lengkap. Coba lagi.');
  }

  // Sanitize: max 70 char title, max 49 keywords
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
    _aiModel: config.model || (config.provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.0-flash'),
  };
}
