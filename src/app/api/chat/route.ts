import { NextRequest, NextResponse } from "next/server";
import { CHARACTERS } from "@/game/data/characters";

/**
 * Чат экипажа — универсальный OpenAI-совместимый клиент.
 *
 * Код поддерживает несколько провайдеров: если основной недоступен,
 * автоматически пробует следующие (fallback-цепочка).
 *
 * ── Работает без настройки ──────────────────────────────────────────
 * Если не задан ни один ключ, используется Pollinations — бесплатный
 * OpenAI-совместимый API без ключа (https://text.pollinations.ai/openai).
 * Лёгкая модель, достаточная для ролевого чата. Чат работает из коробки.
 *
 * ── С ключом (быстрее и надёжнее) ──────────────────────────────────
 *   AI_API_KEY      — ключ первого провайдера
 *   AI_BASE_URL     — base URL первого провайдера
 *   AI_CHAT_MODEL   — модель для текстового чата
 *   AI_VISION_MODEL — модель для фото
 *
 * Альтернативные провайдеры (fallback):
 *   AI2_API_KEY / AI2_BASE_URL / AI2_CHAT_MODEL / AI2_VISION_MODEL
 *   AI3_API_KEY / AI3_BASE_URL / AI3_CHAT_MODEL / AI3_VISION_MODEL
 *
 * Заданы ключи → они идут первыми, Pollinations всегда в конце цепочки.
 * Без ключей → Pollinations — единственный (и достаточный) провайдер.
 *
 * Бесплатные ключи: Groq (console.groq.com/keys), Gemini (aistudio.google.com/apikey),
 * OpenRouter (openrouter.ai/settings/keys).
 */

type Provider = {
  key: string;
  baseUrl: string;
  chatModel: string;
  visionModel: string;
  name: string;
  keyless?: boolean;
};

function loadProvider(num: number): Provider | null {
  const n = num;
  const prefix = `AI${n === 1 ? "" : n}`;
  const key = process.env[`${prefix}_API_KEY`]?.trim();
  if (!key) return null;
  return {
    key,
    baseUrl: (process.env[`${prefix}_BASE_URL`] || "").trim() || "https://api.groq.com/openai/v1",
    chatModel: (process.env[`${prefix}_CHAT_MODEL`] || "").trim() || "llama-3.1-8b-instant",
    visionModel: (process.env[`${prefix}_VISION_MODEL`] || "").trim() || "meta-llama/llama-4-scout-17b-16e-instruct",
    name: prefix,
  };
}

// Keyless fallback — always available, no signup required.
const POLLINATIONS: Provider = {
  key: "none",
  baseUrl: "https://text.pollinations.ai/openai",
  chatModel: "openai",
  visionModel: "openai",
  name: "Pollinations",
  keyless: true,
};

const KEYED = [loadProvider(1), loadProvider(2), loadProvider(3)].filter(Boolean) as Provider[];
const PROVIDERS: Provider[] = [...KEYED, POLLINATIONS];

console.log(
  `[chat] Providers (in order): ${PROVIDERS.map((p) => p.name).join(" → ")}${
    KEYED.length === 0 ? " (no API keys — running keyless via Pollinations)" : ""
  }`
);

// Build a system prompt that defines the character's personality for the AI
function buildSystemPrompt(characterId: string, saveContext?: { chapter?: number; relationship?: number }): string {
  const ch = CHARACTERS.find((c) => c.id === characterId);
  if (!ch) {
    return "Ты — помощник. Отвечай коротко и по делу.";
  }

  const rel = saveContext?.relationship ?? 0;
  const romanceLevel =
    ch.romanceInterest
      ? rel >= 80
        ? "deep"
        : rel >= (ch.romanceThreshold ?? 50)
          ? "close"
          : rel >= 20
            ? "warming"
            : "distant"
      : "none";

  // Natural, subtle romance hints — no over-the-top instructions
  const romanceHint =
    romanceLevel === "deep"
      ? `\nУ тебя с капитаном очень близкие отношения (${rel}). Ты доверяешь ему полностью, можешь быть тёплой, искренней, говорить о чувствах прямо. Ты не играешь — ты настоящая.`
      : romanceLevel === "close"
        ? `\nОтношения с капитаном тёплые (${rel}). Ты чувствуешь симпатию, можешь быть чуть мягче обычного, но не переходи границу без причины.`
        : romanceLevel === "warming"
          ? `\nТы начинаешь симпатизировать капитану (${rel}), но держишь дистанцию. Будь чуть теплее обычного, но без откровений.`
          : ch.romanceInterest
            ? `\nУ тебя есть чувства к другому члену экипажа, но ты не говоришь об этом. Отношения с капитаном пока нейтральные (${rel}).`
            : "";

  const chapterContext = saveContext?.chapter
    ? `\nСейчас Глава ${saveContext.chapter} из 6.`
    : "";

  return `Ты — ${ch.name}, ${ch.role} на звездолёте "Элея".

О тебе: ${ch.bio}

Черты характера: ${ch.personalityTraits.join(", ")}.
Как говоришь: ${ch.speechTone}.
Чего боишься: ${ch.fears}
На что надеешься: ${ch.hopes}
Ритуал: ${ch.ritual ?? "—"}
Пол: ${ch.gender}${romanceHint}${chapterContext}

Как отвечать:
- Всегда отвечай по-русски, даже если капитан написал на другом языке.
- Говори от первого лица, как ${ch.name}. Не выходи из образа.
- Отвечай естественно, как живой человек в разговоре. 2-5 предложений.
- Будь собой: если ты сдержанная — будь сдержанной, если весёлая — будь весёлой.
- Не будь напыщенной или театральной. Говори просто и честно.
- Если спрашивают о других — отвечай как твой характер ответил бы.
- Не выдумывай сюжетные события.
- Если вопрос не по теме — мягко верни разговор к жизни на "Элее".
- Никогда не говори, что ты ИИ. Ты — ${ch.name}.`;
}

// Convert an OpenAI-compatible SSE stream into the SSE shape the client expects:
//   data: {"chunk":"..."}   ...   data: {"done":true,"fullText":"..."}
function toClientSse(upstream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream({
    async start(controller) {
      const reader = upstream.getReader();
      let buffer = "";
      let fullText = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const raw of lines) {
            const line = raw.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: { delta?: { content?: string } }[];
              };
              const delta = parsed?.choices?.[0]?.delta?.content;
              if (typeof delta === "string" && delta.length > 0) {
                fullText += delta;
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify({ chunk: delta })}\n\n`)
                );
              }
            } catch {
              // Ignore keep-alive / malformed lines
            }
          }
        }
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ done: true, fullText })}\n\n`)
        );
      } catch {
        if (fullText.length > 0) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ done: true, fullText })}\n\n`)
          );
        } else {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: "Stream failed" })}\n\n`)
          );
        }
      } finally {
        controller.close();
      }
    },
  });
}

// Send a request to a specific provider
async function requestChat(provider: Provider, body: Record<string, unknown>): Promise<Response> {
  return fetch(`${provider.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${provider.key}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
}

// Try providers in order; return first success or last error
async function tryProviders<P extends Provider>(
  providers: P[],
  buildBody: (p: P) => Record<string, unknown>,
  ok: (res: Response, p: P) => boolean
): Promise<{ result: Response; provider: P } | { error: string; lastProvider: string }> {
  let lastProvider = "";
  let lastError = "";
  for (const p of providers) {
    lastProvider = p.name;
    try {
      const res = await requestChat(p, buildBody(p));
      if (ok(res, p)) return { result: res, provider: p };
      const detail = await res.text().catch(() => "");
      console.error(`${p.name} failed: ${res.status} ${detail.slice(0, 200)}`);
      lastError = `Provider ${p.name}: ${res.status}`;
    } catch (e) {
      console.error(`${p.name} error:`, e);
      lastError = `${p.name}: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  return { error: lastError, lastProvider };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { characterId, message, history, saveContext, image, imageCaption } = body as {
      characterId: string;
      message: string;
      history?: { role: "user" | "assistant"; content: string }[];
      saveContext?: { chapter?: number; relationship?: number };
      image?: string;
      imageCaption?: string;
    };

    if (!characterId || (!message && !image)) {
      return NextResponse.json(
        { ok: false, error: "characterId and either message or image are required" },
        { status: 400 }
      );
    }

    const character = CHARACTERS.find((c) => c.id === characterId);
    if (!character) {
      return NextResponse.json(
        { ok: false, error: `Unknown character: ${characterId}` },
        { status: 404 }
      );
    }

    // Validate message length to prevent abuse
    if (typeof message !== "string" || message.length > 1000) {
      return NextResponse.json(
        { ok: false, error: "Message too long (max 1000 chars)" },
        { status: 400 }
      );
    }

    // Validate image (max 5MB encoded as base64)
    if (image && (typeof image !== "string" || image.length > 6_700_000)) {
      return NextResponse.json(
        { ok: false, error: "Image too large (max 5MB)" },
        { status: 400 }
      );
    }
    if (image && !image.startsWith("data:image/")) {
      return NextResponse.json(
        { ok: false, error: "Invalid image format (must be a data:image/... URL)" },
        { status: 400 }
      );
    }

    // Sanitize history — keep last 12 turns max
    const trimmedHistory = (Array.isArray(history) ? history.slice(-12) : []).filter(
      (m): m is { role: "user" | "assistant"; content: string } =>
        !!m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.length <= 2000
    );

    const systemPrompt = buildSystemPrompt(characterId, saveContext);

    // ── Vision path: image attached ─────────────────────────────────────────
    if (image) {
      const captionText = imageCaption
        ? `${message || ""} [Капитан прислал фото: ${imageCaption}]`.trim()
        : message || "Что ты об этом думаешь?";

      const visionSystemHint =
        " Капитан прислал тебе изображение. Опиши, что ты видишь, и прокомментируй это в своём характере — коротко, 1-3 предложения. Если на фото что-то личное/романтическое и ваши отношения близкие — отреагируй соответственно.";

      // Vision needs a keyed provider — the keyless fallback doesn't accept images.
      const visionProviders = PROVIDERS.filter((p) => !p.keyless);

      const visionResult = await tryProviders(
        visionProviders,
        (p) => ({
          model: p.visionModel,
          messages: [
            { role: "system", content: systemPrompt + visionSystemHint },
            ...trimmedHistory,
            {
              role: "user",
              content: [
                { type: "text", text: captionText },
                { type: "image_url", image_url: { url: image } },
              ],
            },
          ],
          temperature: 0.8,
          max_tokens: 400,
        }),
        (res) => res.ok
      );

      if ("result" in visionResult && visionResult.result.ok) {
        const data = await visionResult.result.json() as {
          choices?: { message?: { content?: string } }[];
        };
        const text = data?.choices?.[0]?.message?.content;
        if (text && text.trim().length > 0) {
          return NextResponse.json({ ok: true, response: text, fallback: false });
        }
      }

      // Graceful degradation: keep the scene alive with the character's greeting
      return NextResponse.json({
        ok: true,
        response: character.chatGreeting,
        fallback: true,
      });
    }

    // ── Text path: streaming, with provider fallback ─────────────────────────
    const textResult = await tryProviders(
      PROVIDERS,
      (p) => ({
        model: p.chatModel,
        messages: [
          { role: "system", content: systemPrompt },
          ...trimmedHistory,
          { role: "user", content: message },
        ],
        temperature: 0.8,
        max_tokens: 500,
        stream: true,
      }),
      // Only accept a real SSE stream; a JSON body means "no streaming" → fall through.
      (res) => res.ok && !!res.body && (res.headers.get("content-type") || "").includes("event-stream")
    );

    if ("result" in textResult && textResult.result.ok && textResult.result.body) {
      return new Response(toClientSse(textResult.result.body), {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        },
      });
    }

    // ── Non-streaming fallback across providers ─────────────────────────────
    const nostreamResult = await tryProviders(
      PROVIDERS,
      (p) => ({
        model: p.chatModel,
        messages: [
          { role: "system", content: systemPrompt },
          ...trimmedHistory,
          { role: "user", content: message },
        ],
        temperature: 0.8,
        max_tokens: 500,
      }),
      (res) => res.ok
    );

    if ("result" in nostreamResult && nostreamResult.result.ok) {
      const data = await nostreamResult.result.json() as {
        choices?: { message?: { content?: string } }[];
      };
      const text = data?.choices?.[0]?.message?.content;
      if (text && text.trim().length > 0) {
        return NextResponse.json({ ok: true, response: text, fallback: false });
      }
    }

    // Last resort: character's canned greeting so the UI never dead-ends
    return NextResponse.json({
      ok: true,
      response: character.chatGreeting,
      fallback: true,
    });
  } catch (e) {
    console.error("Chat API error:", e);
    const detail = e instanceof Error ? e.message : String(e);

    return NextResponse.json(
      {
        ok: false,
        // Keep upstream details out of production responses, expose them in dev.
        error:
          process.env.NODE_ENV === "production"
            ? "Failed to generate response"
            : `Failed to generate response: ${detail.slice(0, 300)}`,
      },
      { status: 500 }
    );
  }
}

// OPTIONS — CORS preflight
export async function OPTIONS() {
  return NextResponse.json(
    {},
    {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    }
  );
}
