/*
Bible Scripture Finder - React

What's included:
- A single-file React component (default export) built with Tailwind classes.
- UI: natural-language description input, model selection, direct-key (unsafe) toggle, results list with references and excerpts.
- Two ways to connect to OpenAI:
  1) Recommended: call your own backend proxy at /api/find-scripture (safer, keeps API key on server).
  2) Quick & unsafe: enter an API key in the page and call OpenAI directly from the browser (NOT recommended for production).

Also included below in this same file: a minimal Node/Express server example and a Next.js API route example that you can use as the proxy.

Security note: Never commit your API key to public repos. Store keys in environment variables and use a server-side proxy. See official OpenAI docs for the Responses API.
  - Official docs: https://platform.openai.com/docs/api-reference/responses

*/

import React, { useState } from "react";


type ScriptureResult = {
  book?: string;
  chapter_start?: number;
  verse_start?: number;
  chapter_end?: number;
  verse_end?: number;
  reference?: string;
  excerpt?: string;
  confidence?: number;
  location?: string;
};

export default function ScriptureFinder() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ScriptureResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apiMode, setApiMode] = useState<"proxy" | "direct">("proxy"); // 'proxy' or 'direct'
  const [directKey, setDirectKey] = useState("");
  const [model] = useState("gpt-4.1"); // Default to ChatGPT 4.1, no option to change

  interface ProxyResponse {
    results?: ScriptureResult[];
    [key: string]: any;
  }

  interface OpenAIResponse {
    output_text?: string;
    output?: Array<{
      type: string;
      content?: Array<{
        type?: string;
        text?: string;
        [key: string]: any;
      } | string>;
      text?: string;
      [key: string]: any;
    }>;
    [key: string]: any;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setResults([]);
    if (!query.trim()) return setError("Please describe the passage you're looking for.");

    setLoading(true);
    try {
      if (apiMode === "proxy") {
        // Recommended: call your server-side proxy which holds the API key.
        const resp: Response = await fetch("http://localhost:5000/api/find-scripture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, model }),
        });
        if (!resp.ok) throw new Error(`Server error: ${resp.status}`);
        const data: ProxyResponse = await resp.json();
        // Expect the server to return structured JSON: { results: [ { reference, excerpt, location, confidence } ] }
        setResults(data.results || []);
      } else {
        // Direct call from browser (unsafe for production). User must paste their key.
        if (!directKey) throw new Error("Enter an API key or switch to proxy mode.");

        // Use the Responses API endpoint. This code is defensive when parsing the response.
        const payload: {
          model: string;
          input: string;
          max_output_tokens: number;
        } = {
          model,
          // Give the model an instruction to return a JSON array of matches.
          input: `You are an assistant that finds Bible passages.\nUser request: "${query}"\n\nTask: Return a JSON array named \"results\" where each item has: {book, chapter_start, verse_start, chapter_end (optional), verse_end (optional), reference (string e.g. \"John 3:16\"), excerpt (1-3 sentences), confidence (0-1) }. If you are not sure exactly which verses match, provide best-effort guesses and set confidence lower. Output ONLY valid JSON.`,
          max_output_tokens: 800,
        };

        const resp: Response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${directKey}`,
          },
          body: JSON.stringify(payload),
        });
        if (!resp.ok) {
          const txt: string = await resp.text();
          throw new Error(`OpenAI error ${resp.status}: ${txt}`);
        }
        const json: OpenAIResponse = await resp.json();

        // The Responses API can include text in several places. Try common fields robustly.
        let text: string = "";
        if (json.output_text) text = json.output_text;
        else if (json.output && Array.isArray(json.output)) {
          // Find first output_text item or concatenate output content
          for (const out of json.output) {
            if (out.type === "message") {
              for (const c of out.content || []) {
                if (typeof c === "string") text += c;
                else if (c.type === "output_text" && c.text) text += c.text;
              }
            } else if (out.type === "output_text" && out.text) text += out.text;
          }
        }

        // Attempt to parse JSON embedded in the output.
        let parsed: { results?: ScriptureResult[] } | ScriptureResult[] | null = null;
        try {
          // Some models may return markdown or code fences — try to extract JSON block.
          const jsonMatch: RegExpMatchArray | null = text.match(/```(?:json)?\n([\s\S]*?)\n```/i);
          const candidate: string = jsonMatch ? jsonMatch[1].trim() : text.trim();
          parsed = JSON.parse(candidate);
        } catch (err) {
          // Last resort: try to find the first { ... } block
          try {
            const braceMatch: RegExpMatchArray | null = text.match(/({[\s\S]*})/);
            parsed = braceMatch ? JSON.parse(braceMatch[1]) : null;
          } catch (err2) {
            parsed = null;
          }
        }

        if (parsed && Array.isArray(parsed)) setResults(parsed as ScriptureResult[]);
        else if (parsed && typeof parsed === "object" && parsed.results) setResults(parsed.results);
        else throw new Error("Could not parse JSON results from model response. See console for raw output.");
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center p-6">
      <div className="w-full max-w-3xl bg-white rounded-2xl shadow p-6">
        <h1 className="text-2xl font-semibold mb-2">Bible Scripture Finder</h1>
        <p className="text-sm text-gray-600 mb-4">Describe what happens in a passage and the app will try to find matching scriptures.</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. 'A man heals a blind beggar by spitting on his eyes' or 'the prodigal son returns home'
"            className="w-full p-3 border rounded-lg h-28"
          />

          {apiMode === "direct" && (
            <div className="space-y-2">
              <input
                value={directKey}
                onChange={(e) => setDirectKey(e.target.value)}
                placeholder="Paste OpenAI API key (sk-...)"
                className="w-full p-2 border rounded"
                type="password"
              />
              <p className="text-xs text-red-600">Warning: calling OpenAI directly from the browser exposes your key to users and logs. Use only for quick testing.</p>
            </div>
          )}

          <div className="flex gap-2 items-center">

            <button disabled={loading} type="submit" className="mr-auto px-4 py-2 rounded bg-indigo-600 text-white">
              {loading ? "Searching..." : "Find Scripture"}
            </button>
          </div>
        </form>

        <div className="mt-6">
          {error && <div className="text-red-600 mb-3">Error: {error}</div>}

          {results.length === 0 && !loading && <div className="text-sm text-gray-500">No results yet.</div>}

          {results.map((r, i) => (
            <div key={i} className="p-3 border rounded mb-3">
              <div className="flex items-baseline justify-between">
                <div className="text-sm font-medium">{r.reference || `${r.book} ${r.chapter_start}:${r.verse_start}${r.verse_end ? `-${r.verse_end}` : ""}`}</div>
                <div className="text-xs text-gray-500">Confidence: {typeof r.confidence === 'number' ? r.confidence.toFixed(2) : r.confidence}</div>
              </div>
              <div className="text-sm text-gray-700 mt-2">{r.excerpt}</div>
              {r.location && <div className="text-xs text-gray-400 mt-2">Location: {r.location}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/*

Notes & tips:
- Testing: start with simple queries like "Who forgives sins and heals the paralytic lowered through the roof?" and adjust model instructions if responses aren't structured.
- Rate limits & cost: choose an appropriate model and set limits. Consider caching results for common queries.
- Model choice: Responses API and the model names used above (gpt-4o-mini etc.) are examples; pick the appropriate model available to your account.
*/
