# AI Intel 🤖

Personal AI/ML news aggregator that tracks updates from top research labs and key open-source projects.

## Sources

**Research Labs:**
- 🟢 OpenAI (openai.com/blog)
- 🟤 Anthropic (anthropic.com/news)
- 🔵 Google DeepMind (deepmind.google/discover/blog)
- 🔷 Meta AI (ai.meta.com/blog)
- 🟠 Mistral (mistral.ai/news)

**GitHub Releases:**
- 🤗 huggingface/transformers
- 🦙 ollama/ollama
- ⚡ vllm-project/vllm

## Usage

```bash
# Run the aggregator
npm start

# Or directly
node intel.js
```

## Scoring

Items are scored by:
- **Recency** — Exponential decay over 7 days
- **Relevance** — Keyword matching (models, releases, safety, etc.)
- **Source weight** — Research labs get slight boost

## Output

Generates a formatted digest suitable for Telegram/Discord, grouped by:
1. Lab Updates (blog posts)
2. GitHub Releases

## License

MIT

