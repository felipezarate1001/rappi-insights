// Verifica que la API key de Gemini funcione. Uso: npm run ai:check
import { google } from "@ai-sdk/google";
import { generateText } from "ai";

const model = process.env.AI_MODEL || "gemini-2.5-flash";
try {
  const r = await generateText({ model: google(model), prompt: "Responde únicamente con la palabra OK." });
  console.log(`✓ ${model} respondió: ${r.text.trim()}`);
} catch (err) {
  const e = err as { statusCode?: number; message?: string };
  console.error(`✗ Error ${e.statusCode ?? ""}: ${e.message?.slice(0, 400)}`);
  process.exitCode = 1;
}
