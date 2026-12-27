import { env } from '../config/env.js';

export async function runExternalWebSearch(query, maxResults = 5) {
  const cleanQuery = String(query || '').trim().slice(0, 300);
  if (!cleanQuery) return { results: [], provider: 'none' };

  if (env.tavilyApiKey) {
    const resp = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: env.tavilyApiKey,
        query: cleanQuery,
        max_results: maxResults,
        search_depth: 'basic',
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      return {
        provider: 'tavily',
        results: (data.results || []).map((r) => ({
          title: r.title || r.url,
          url: r.url,
          snippet: String(r.content || '').slice(0, 350),
        })),
      };
    }
  }

  if (env.braveSearchApiKey) {
    const url = new URL('https://api.search.brave.com/res/v1/web/search');
    url.searchParams.set('q', cleanQuery);
    url.searchParams.set('count', String(maxResults));
    const resp = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': env.braveSearchApiKey,
      },
    });
    if (resp.ok) {
      const data = await resp.json();
      return {
        provider: 'brave',
        results: (data.web?.results || []).map((r) => ({
          title: r.title || r.url,
          url: r.url,
          snippet: String(r.description || '').slice(0, 350),
        })),
      };
    }
  }

  return { results: [], provider: 'gemini_grounding' };
}

export function formatSearchContext(results = []) {
  if (!results.length) return '';
  return results
    .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`)
    .join('\n\n');
}
