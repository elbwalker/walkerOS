/**
 * Curated AI agent UA-substring map (2026-Q4).
 *
 * Each entry: substring matched case-insensitively against the User-Agent,
 * a product label written to botProduct, and the purpose category.
 *
 * Purpose semantics:
 *   - 'training'     — crawls for model training; usually filter from analytics
 *   - 'search-index' — crawls to power AI search answers; AEO-relevant
 *   - 'user-action'  — fetch initiated by a human via an AI tool; often kept as traffic
 *
 * Order matters: first-hit wins. More-specific entries must precede broader ones.
 * This file is scanned BEFORE `crawlers.ts`, so an AI token wins a collision.
 *
 * Every entry must be a substring of a real User-Agent header. robots.txt
 * opt-out directives (`Google-Extended`, `Applebot-Extended`, `Googlebot-News`)
 * look like agent names but never appear in a UA, so they can never match and
 * do not belong here. Google states Google-Extended "doesn't have a separate
 * HTTP request user agent string".
 *
 * Deliberately excluded: OAI-AdsBot and Meta-ExternalAds check pages for ad
 * products, neither training nor search; like AdsBot-Google they stay with
 * isbot as unnamed automation.
 *
 * Vendor docs of record (verified 2026-12-18; the pages read then do not name
 * ChatGPT-Agent, Claude-Code or the legacy anthropic-ai, so those three rest on
 * their own notes below):
 *   OpenAI:        https://developers.openai.com/api/docs/bots
 *   Anthropic:     https://support.claude.com/en/articles/8896518
 *                  https://support.claude.com/en/articles/18234133
 *   Perplexity:    https://docs.perplexity.ai/guides/bots
 *   Mistral:       https://docs.mistral.ai/robots
 *   Meta:          https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers
 *   Google:        https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers
 *                  https://developers.google.com/search/docs/crawling-indexing/google-user-triggered-fetchers
 *   DuckDuckGo:    https://duckduckgo.com/duckduckbot
 *   Common Crawl:  https://commoncrawl.org/faq
 *   Amazon:        https://developer.amazon.com/amazonbot
 *
 * Community cross-reference: https://github.com/ai-robots-txt/ai.robots.txt
 *
 * Reviewed quarterly. Source-of-truth references are listed above. An entry
 * added in a review quotes its operator page, with the read and recheck dates.
 */
export interface AgentEntry {
  match: string;
  product: string;
  purpose: 'training' | 'search-index' | 'user-action';
}

export const agents: AgentEntry[] = [
  // --- OpenAI ---
  { match: 'ChatGPT-User', product: 'ChatGPT-User', purpose: 'user-action' },
  // Not named on the operator page read 2026-12-18; recheck 2027-03.
  { match: 'ChatGPT-Agent', product: 'ChatGPT-Agent', purpose: 'user-action' },
  { match: 'OAI-SearchBot', product: 'OAI-SearchBot', purpose: 'search-index' },
  { match: 'GPTBot', product: 'GPTBot', purpose: 'training' },

  // --- Anthropic ---
  // Claude-SearchBot must precede Claude-User (defensive specificity for composite UAs)
  {
    match: 'Claude-SearchBot',
    product: 'Claude-SearchBot',
    purpose: 'search-index',
  },
  { match: 'Claude-User', product: 'Claude-User', purpose: 'user-action' },
  // Not named on the operator page read 2026-12-18; recheck 2027-03.
  { match: 'Claude-Code', product: 'Claude-Code', purpose: 'user-action' },
  // Article 18234133, read 2026-12-18, recheck 2027-03: hosted browsers carry
  // "the User-Agent header of the browser itself, with the addition of the
  // token Claude-Agent".
  { match: 'Claude-Agent', product: 'Claude-Agent', purpose: 'user-action' },
  { match: 'ClaudeBot', product: 'ClaudeBot', purpose: 'training' },
  // Legacy: only used by older Anthropic crawlers; kept for back-compat with old logs.
  { match: 'anthropic-ai', product: 'anthropic-ai', purpose: 'training' },

  // --- Perplexity ---
  {
    match: 'Perplexity-User',
    product: 'Perplexity-User',
    purpose: 'user-action',
  },
  {
    match: 'PerplexityBot',
    product: 'PerplexityBot',
    purpose: 'search-index',
  },

  // --- Mistral ---
  {
    match: 'MistralAI-User',
    product: 'MistralAI-User',
    purpose: 'user-action',
  },
  // Read 2026-12-18, recheck 2027-03: "It indexes content for Mistral search"
  {
    match: 'MistralAI-Index',
    product: 'MistralAI-Index',
    purpose: 'search-index',
  },
  // Read 2026-12-18, recheck 2027-03: "MistralAI-Training crawls web content
  // to help build datasets for training Mistral generative AI models."
  {
    match: 'MistralAI-Training',
    product: 'MistralAI-Training',
    purpose: 'training',
  },

  // --- Meta ---
  {
    match: 'Meta-ExternalFetcher',
    product: 'Meta-ExternalFetcher',
    purpose: 'user-action',
  },
  {
    match: 'Meta-ExternalAgent',
    product: 'Meta-ExternalAgent',
    purpose: 'training',
  },
  // Read 2026-12-18, recheck 2027-03: "The Meta-WebIndexer crawler navigates
  // the web to improve AI search result quality for users."
  {
    match: 'Meta-WebIndexer',
    product: 'Meta-WebIndexer',
    purpose: 'search-index',
  },

  // --- Google ---
  {
    match: 'Google-CloudVertexBot',
    product: 'Google-CloudVertexBot',
    purpose: 'training',
  },
  {
    match: 'Google-GeminiNotebook',
    product: 'Google-GeminiNotebook',
    purpose: 'user-action',
  },
  { match: 'Google-Agent', product: 'Google-Agent', purpose: 'user-action' },

  // --- Amazon ---
  { match: 'Amazonbot', product: 'Amazonbot', purpose: 'training' },
  // Read 2026-12-18, recheck 2027-03: "Amzn-SearchBot is used to improve
  // search experiences in Amazon products and services."
  {
    match: 'Amzn-SearchBot',
    product: 'Amzn-SearchBot',
    purpose: 'search-index',
  },
  // Read 2026-12-18, recheck 2027-03: "Amzn-User supports user actions, such
  // as responding to Alexa queries that require up-to-date information."
  { match: 'Amzn-User', product: 'Amzn-User', purpose: 'user-action' },

  // --- DuckDuckGo ---
  {
    match: 'DuckAssistBot',
    product: 'DuckAssistBot',
    purpose: 'user-action',
  },

  // --- ByteDance ---
  { match: 'Bytespider', product: 'Bytespider', purpose: 'training' },

  // --- Common Crawl ---
  { match: 'CCBot', product: 'CCBot', purpose: 'training' },
];
