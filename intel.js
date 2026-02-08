#!/usr/bin/env node

/**
 * AI Intel 🤖
 * Aggregates AI/ML news from top research labs + key GitHub releases
 */

const SOURCES = {
  blogs: [
    {
      name: 'OpenAI',
      emoji: '🟢',
      url: 'https://openai.com/blog',
      rssUrl: 'https://openai.com/blog/rss.xml',
    },
    {
      name: 'Anthropic',
      emoji: '🟤',
      url: 'https://www.anthropic.com/news',
      rssUrl: 'https://www.anthropic.com/rss.xml',
    },
    {
      name: 'DeepMind',
      emoji: '🔵',
      url: 'https://deepmind.google/discover/blog/',
      rssUrl: 'https://deepmind.google/blog/rss.xml',
    },
    {
      name: 'Meta AI',
      emoji: '🔷',
      url: 'https://ai.meta.com/blog/',
      rssUrl: null,
    },
    {
      name: 'Mistral',
      emoji: '🟠',
      url: 'https://mistral.ai/news/',
      rssUrl: null,
    },
  ],
  github: [
    { repo: 'huggingface/transformers', emoji: '🤗' },
    { repo: 'ollama/ollama', emoji: '🦙' },
    { repo: 'vllm-project/vllm', emoji: '⚡' },
  ],
};

// Keywords for relevance scoring
const HOT_KEYWORDS = [
  'gpt-5', 'gpt5', 'claude', 'gemini', 'llama', 'mistral',
  'reasoning', 'agents', 'multimodal', 'vision', 'safety',
  'benchmark', 'sota', 'breakthrough', 'release', 'launch',
  'open source', 'weights', 'api', 'fine-tuning', 'rlhf',
  'context window', 'tokens', 'inference', 'training',
];

// Fetch with timeout
async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'AI-Intel/0.1 (github.com/simonfel/ai-intel)',
        ...options.headers,
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetchWithTimeout(url, options);
  return res.json();
}

async function fetchText(url, options = {}) {
  const res = await fetchWithTimeout(url, options);
  return res.text();
}

// Parse RSS/Atom feed (basic XML parsing without deps)
function parseRSS(xml) {
  const items = [];
  
  // Try RSS 2.0 format
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
  for (const match of itemMatches) {
    const content = match[1];
    const title = content.match(/<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>/i)?.[1]?.trim();
    const link = content.match(/<link>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/link>/i)?.[1]?.trim();
    const pubDate = content.match(/<pubDate>(.*?)<\/pubDate>/i)?.[1];
    const description = content.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i)?.[1]?.trim();
    
    if (title && link) {
      items.push({
        title: decodeHTML(title),
        url: link,
        time: pubDate ? new Date(pubDate).getTime() : Date.now(),
        description: description ? decodeHTML(description).slice(0, 200) : '',
      });
    }
  }
  
  // Try Atom format if no RSS items found
  if (items.length === 0) {
    const entryMatches = xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi);
    for (const match of entryMatches) {
      const content = match[1];
      const title = content.match(/<title[^>]*>(.*?)<\/title>/i)?.[1]?.trim();
      const link = content.match(/<link[^>]*href="([^"]+)"/i)?.[1];
      const updated = content.match(/<updated>(.*?)<\/updated>/i)?.[1];
      const published = content.match(/<published>(.*?)<\/published>/i)?.[1];
      
      if (title && link) {
        items.push({
          title: decodeHTML(title),
          url: link,
          time: new Date(published || updated || Date.now()).getTime(),
          description: '',
        });
      }
    }
  }
  
  return items;
}

function decodeHTML(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ''); // strip remaining HTML tags
}

// Scrape blog page for articles (fallback when no RSS)
function scrapeBlogPage(html, baseUrl) {
  const items = [];
  
  // Common patterns for blog article links
  const patterns = [
    // OpenAI/Anthropic style: /blog/article-slug or /news/article-slug
    /<a[^>]+href="(\/(?:blog|news|research|discover\/blog)\/[^"#?]+)"[^>]*>([^<]+)</gi,
    // With full URL
    /<a[^>]+href="(https?:\/\/[^"]+\/(?:blog|news|research)\/[^"#?]+)"[^>]*>([^<]+)</gi,
  ];
  
  const seenUrls = new Set();
  
  for (const pattern of patterns) {
    const matches = html.matchAll(pattern);
    for (const match of matches) {
      let url = match[1];
      const title = match[2]?.trim();
      
      if (!title || title.length < 10 || title.length > 200) continue;
      if (title.toLowerCase().includes('read more')) continue;
      
      // Make URL absolute
      if (url.startsWith('/')) {
        const base = new URL(baseUrl);
        url = `${base.protocol}//${base.host}${url}`;
      }
      
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      
      items.push({
        title: decodeHTML(title),
        url,
        time: Date.now(), // Can't determine from scraping
        description: '',
      });
    }
  }
  
  return items.slice(0, 10); // Limit scraped results
}

// Fetch blog posts from a source
async function fetchBlog(source) {
  console.log(`  📡 Fetching ${source.name}...`);
  
  try {
    // Try RSS first
    if (source.rssUrl) {
      try {
        const xml = await fetchText(source.rssUrl);
        const items = parseRSS(xml);
        if (items.length > 0) {
          console.log(`    ✅ Got ${items.length} items from RSS`);
          return items.map(item => ({
            ...item,
            source: source.name,
            emoji: source.emoji,
            type: 'blog',
          }));
        }
      } catch (e) {
        console.log(`    ⚠️ RSS failed, trying HTML...`);
      }
    }
    
    // Fallback to HTML scraping
    const html = await fetchText(source.url);
    const items = scrapeBlogPage(html, source.url);
    console.log(`    ✅ Scraped ${items.length} items from HTML`);
    
    return items.map(item => ({
      ...item,
      source: source.name,
      emoji: source.emoji,
      type: 'blog',
    }));
    
  } catch (e) {
    console.error(`    ❌ Failed: ${e.message}`);
    return [];
  }
}

// Fetch GitHub releases
async function fetchGitHubReleases(repoInfo) {
  const { repo, emoji } = repoInfo;
  console.log(`  📡 Fetching ${repo} releases...`);
  
  try {
    const releases = await fetchJson(
      `https://api.github.com/repos/${repo}/releases?per_page=5`,
      { headers: { Accept: 'application/vnd.github.v3+json' } }
    );
    
    console.log(`    ✅ Got ${releases.length} releases`);
    
    return releases.map(release => ({
      title: `${repo.split('/')[1]} ${release.tag_name}${release.name && release.name !== release.tag_name ? ': ' + release.name : ''}`,
      url: release.html_url,
      time: new Date(release.published_at).getTime(),
      description: (release.body || '').slice(0, 200),
      source: 'GitHub',
      emoji,
      type: 'release',
      repo,
      isPrerelease: release.prerelease,
    }));
  } catch (e) {
    console.error(`    ❌ Failed: ${e.message}`);
    return [];
  }
}

// Calculate relevance/interestingness score
function calculateScore(item) {
  let score = 0;
  
  // Recency: exponential decay over 7 days
  const ageHours = (Date.now() - item.time) / (1000 * 60 * 60);
  const recencyScore = Math.exp(-ageHours / 168) * 10; // 168 hours = 7 days
  score += recencyScore;
  
  // Keyword relevance
  const text = (item.title + ' ' + item.description).toLowerCase();
  for (const keyword of HOT_KEYWORDS) {
    if (text.includes(keyword.toLowerCase())) {
      score += 2;
    }
  }
  
  // Source weight (research labs get slight boost)
  const sourceWeights = {
    'OpenAI': 1.5,
    'Anthropic': 1.5,
    'DeepMind': 1.4,
    'Meta AI': 1.3,
    'Mistral': 1.3,
    'GitHub': 1.2,
  };
  score *= sourceWeights[item.source] || 1;
  
  // Penalize pre-releases slightly
  if (item.isPrerelease) score *= 0.8;
  
  return score;
}

// Dedupe by similar titles/URLs
function dedupe(items) {
  const seen = new Set();
  return items.filter(item => {
    const titleKey = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
    const urlKey = item.url.replace(/https?:\/\//, '').split('?')[0];
    
    if (seen.has(titleKey) || seen.has(urlKey)) return false;
    seen.add(titleKey);
    seen.add(urlKey);
    return true;
  });
}

// Format relative time
function relativeTime(timestamp) {
  const diff = Date.now() - timestamp;
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  return 'just now';
}

// Format the digest
function formatDigest(items, limit = 20) {
  const sorted = items
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-US', { 
    weekday: 'long', 
    month: 'short', 
    day: 'numeric',
    year: 'numeric'
  });
  
  let digest = `🤖 **AI Intel** — ${dateStr}\n\n`;
  
  // Group by source type
  const blogs = sorted.filter(i => i.type === 'blog');
  const releases = sorted.filter(i => i.type === 'release');
  
  if (blogs.length > 0) {
    digest += `**📰 Lab Updates**\n\n`;
    for (const item of blogs) {
      digest += `${item.emoji} **${item.title}**\n`;
      digest += `   ${item.source} • ${relativeTime(item.time)}\n`;
      digest += `   ${item.url}\n\n`;
    }
  }
  
  if (releases.length > 0) {
    digest += `**🚀 GitHub Releases**\n\n`;
    for (const item of releases) {
      const prerelease = item.isPrerelease ? ' (pre-release)' : '';
      digest += `${item.emoji} **${item.title}**${prerelease}\n`;
      digest += `   ${relativeTime(item.time)}\n`;
      digest += `   ${item.url}\n\n`;
    }
  }
  
  digest += `---\n_Powered by AI Intel 🤖_`;
  
  return digest;
}

// Main
async function main() {
  console.log('🤖 AI Intel starting...\n');
  console.log('📰 Fetching from research labs...');
  
  // Fetch all blogs in parallel
  const blogResults = await Promise.all(
    SOURCES.blogs.map(source => fetchBlog(source))
  );
  const blogItems = blogResults.flat();
  
  console.log('\n🚀 Fetching GitHub releases...');
  
  // Fetch GitHub releases in parallel
  const releaseResults = await Promise.all(
    SOURCES.github.map(repo => fetchGitHubReleases(repo))
  );
  const releaseItems = releaseResults.flat();
  
  // Combine and score
  const allItems = [...blogItems, ...releaseItems].map(item => ({
    ...item,
    score: calculateScore(item),
  }));
  
  console.log(`\n✅ Collected ${blogItems.length} blog posts, ${releaseItems.length} releases`);
  
  // Dedupe and format
  const unique = dedupe(allItems);
  const digest = formatDigest(unique, 20);
  
  console.log('\n' + '='.repeat(60) + '\n');
  console.log(digest);
  console.log('\n' + '='.repeat(60));
  
  return digest;
}

main().catch(console.error);
