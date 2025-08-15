require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const OpenAI = require('openai');
const cors = require('cors');

const app = express();
app.use(cors({ origin: 'http://localhost:3000' }));
app.use(bodyParser.json());

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.post('/api/find-scripture', async (req, res) => {
  try {
    const { query, model = 'gpt-4o-mini' } = req.body;
    if (!query) return res.status(400).json({ error: 'Missing query' });

    // Strong instruction to the model to return JSON only
    const prompt = `You are a scripture finder.\nUser: "${query}"\nTask: Return valid JSON only with a top-level object { "results": [ ... ] }. Each result must contain: book, chapter_start, verse_start, chapter_end (optional), verse_end (optional), reference, excerpt (1-3 sentences), confidence (0.0-1.0). Make best-effort guesses.`;

    const response = await client.responses.create({
      model,
      input: prompt,
      max_output_tokens: 800,
    });

    // Pull text from response
    let text = response.output_text || '';
    if (!text && Array.isArray(response.output)) {
      for (const out of response.output) {
        if (out.type === 'message') {
          for (const c of out.content || []) {
            if (c.type === 'output_text' && c.text) text += c.text;
          }
        } else if (out.type === 'output_text' && out.text) text += out.text;
      }
    }

    // Try to parse JSON
    let parsed = null;
    try {
      const jsonMatch = text.match(/```(?:json)?\n([\s\S]*?)\n```/i);
      const candidate = jsonMatch ? jsonMatch[1].trim() : text.trim();
      parsed = JSON.parse(candidate);
    } catch (e) {
      // fallback
      try {
        const braceMatch = text.match(/({[\s\S]*})/);
        parsed = braceMatch ? JSON.parse(braceMatch[1]) : null;
      } catch (e2) {
        parsed = null;
      }
    }

    if (!parsed) return res.status(500).json({ error: 'Failed to parse model response', raw: text });
    return res.json(parsed);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
});

const port = process.env.PORT || 5000;
app.listen(port, () => console.log(`Server listening on ${port}`));
