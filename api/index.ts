import express from "express";

const app = express();

const pixivHeaders = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.pixiv.net/",
};

const danbooruHeaders = {
  "User-Agent": "ColabPixivToDanbooru/4.0",
};

// Cache stores a Promise so identical in-flight requests share the same promise.
const tagCache = new Map<string, Promise<string>>();

// Concurrency limiter for Danbooru to avoid sequential bottleneck while preventing 429 Custom Limits
const MAX_CONCURRENT = 8;
let activeRequests = 0;
const queue: (() => void)[] = [];

async function acquireLock() {
  if (activeRequests < MAX_CONCURRENT) {
    activeRequests++;
    return;
  }
  return new Promise<void>((resolve) => {
    queue.push(resolve);
  });
}

function releaseLock() {
  activeRequests--;
  if (queue.length > 0) {
    activeRequests++;
    const next = queue.shift();
    if (next) next();
  }
}

async function fetchDanbooruRateLimited(url: string) {
  await acquireLock();
  try {
    const res = await fetch(url, { headers: danbooruHeaders });
    if (!res.ok) {
      if (res.status === 429) {
        console.warn("Danbooru Rate Limited (429)");
        return null; // Handle rate limit gracefully
      }
      throw new Error(`Danbooru API error: ${res.status}`);
    }
    return await res.json();
  } finally {
    setTimeout(releaseLock, 50); // slight spread
  }
}

function getDanbooruTag(jaTag: string, pixivTrans?: string, pixivRomaji?: string): Promise<string> {
  if (tagCache.has(jaTag)) {
    return tagCache.get(jaTag)!;
  }

  const promise = (async () => {
    const fallback = pixivTrans ? pixivTrans.replace(/_/g, " ") : (pixivRomaji ? pixivRomaji.replace(/_/g, " ") : jaTag);
    const encodedTag = encodeURIComponent(jaTag);
    try {
      const aliasUrl = `https://danbooru.donmai.us/tag_aliases.json?search[antecedent_name]=${encodedTag}`;
      const aliases: any = await fetchDanbooruRateLimited(aliasUrl);
      
      if (aliases && aliases.length > 0) {
        const activeAlias =
          aliases.find((a: any) => a.status === "active") || aliases[0];
        return activeAlias.consequent_name.replace(/_/g, " ");
      } else if (aliases === null) {
        return fallback;
      }

      const tagUrl = `https://danbooru.donmai.us/tags.json?search[name]=${encodedTag}`;
      const tags: any = await fetchDanbooruRateLimited(tagUrl);
      if (tags && tags.length > 0) {
        return tags[0].name.replace(/_/g, " ");
      } else if (tags === null) {
        return fallback;
      }
    } catch (err) {
      console.error("Danbooru fetch error:", err);
    }

    return fallback;
  })();

  tagCache.set(jaTag, promise);
  return promise;
}

const keywordToPixivTagCache = new Map<string, string>();

async function getPixivTagFromDanbooru(keyword: string): Promise<string> {
  const normalized = keyword.trim().toLowerCase().replace(/\s+/g, "_");
  if (keywordToPixivTagCache.has(normalized)) return keywordToPixivTagCache.get(normalized)!;

  const jpRegex = /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/;
  if (jpRegex.test(keyword)) {
    keywordToPixivTagCache.set(normalized, keyword);
    return keyword;
  }

  try {
    let realTag = normalized;
    
    // Auto-correct spelling/partial tag with Danbooru tag search
    const tagSearchUrl = `https://danbooru.donmai.us/tags.json?search[name_matches]=*${encodeURIComponent(normalized)}*&limit=1&search[order]=count`;
    const tagData: any = await fetchDanbooruRateLimited(tagSearchUrl);
    if (tagData && tagData.length > 0) {
      realTag = tagData[0].name;
    } else {
      const aliasSearchUrl = `https://danbooru.donmai.us/tag_aliases.json?search[antecedent_name]=${encodeURIComponent(normalized)}`;
      const aliasData: any = await fetchDanbooruRateLimited(aliasSearchUrl);
      if (aliasData && aliasData.length > 0) {
        realTag = aliasData[0].consequent_name;
      }
    }

    if (jpRegex.test(realTag)) {
      keywordToPixivTagCache.set(normalized, realTag);
      return realTag;
    }

    const aliasesUrl = `https://danbooru.donmai.us/tag_aliases.json?search[consequent_name]=${encodeURIComponent(realTag)}`;
    const aliasesForTag: any = await fetchDanbooruRateLimited(aliasesUrl);
    if (aliasesForTag && aliasesForTag.length > 0) {
      for (const alias of aliasesForTag) {
        if (jpRegex.test(alias.antecedent_name)) {
          keywordToPixivTagCache.set(normalized, alias.antecedent_name);
          return alias.antecedent_name;
        }
      }
    }

    const wikiUrl = `https://danbooru.donmai.us/wiki_pages.json?search[title]=${encodeURIComponent(realTag)}`;
    const wikiData: any = await fetchDanbooruRateLimited(wikiUrl);
    if (wikiData && wikiData.length > 0 && wikiData[0].other_names) {
      for (const otherName of wikiData[0].other_names) {
        if (jpRegex.test(otherName)) {
          keywordToPixivTagCache.set(normalized, otherName);
          return otherName;
        }
      }
    }
  } catch (err) {
    console.error("Error mapping tag:", err);
  }

  keywordToPixivTagCache.set(normalized, keyword);
  return keyword;
}

// API Routes
app.get("/api/search", async (req, res) => {
  const q = req.query.q as string;
  const page = parseInt(req.query.page as string) || 1;
  if (!q) {
    res.status(400).json({ error: "Missing query" });
    return;
  }

  const rawKeywords = q
    .split(/[\s,]+/)
    .map((k) => k.trim())
    .filter(Boolean);

  const keywords = await Promise.all(
    rawKeywords.map((kw) => getPixivTagFromDanbooru(kw))
  );

  const limitedKeywords = keywords.slice(0, 4); // Limit to 4 words max
  const queriesToFetch: string[] = [];

  if (limitedKeywords.length > 0) {
    queriesToFetch.push(limitedKeywords.join(" ")); // 1. All
    
    if (limitedKeywords.length > 1) {
      // 2. Pairs
      for (let i = 0; i < limitedKeywords.length; i++) {
        for (let j = i + 1; j < limitedKeywords.length; j++) {
          queriesToFetch.push(`${limitedKeywords[i]} ${limitedKeywords[j]}`);
        }
      }
      // 3. Singles
      for (const kw of limitedKeywords) {
        queriesToFetch.push(kw);
      }
    }
  }
  
  // Deduplicate queries and limit to max 5 concurrent requests
  const uniqueQueries = Array.from(new Set(queriesToFetch)).slice(0, 5);

  try {
    const fetchPromises = uniqueQueries.map(async (queryStr, index) => {
      try {
        const encodedTerm = encodeURIComponent(queryStr);
        const pixivResUrl = `https://www.pixiv.net/ajax/search/artworks/${encodedTerm}?word=${encodedTerm}&mode=all&p=${page}&lang=en`;
        const pixivRes = await fetch(pixivResUrl, { headers: pixivHeaders });
        const data = await pixivRes.json();
        const items = data?.body?.illustManga?.data || data?.body?.illust?.data || [];
        return items.map((p: any) => ({ ...p, _queryPriority: index }));
      } catch (err) {
        console.error(`Error fetching for query "${queryStr}":`, err);
        return [];
      }
    });

    const results = await Promise.all(fetchPromises);
    
    const postMap = new Map<string, any>();
    for (const resultSet of results) {
      for (const p of resultSet) {
        if (!p.id) continue;
        if (!postMap.has(p.id)) {
          postMap.set(p.id, p);
        } else {
          const existing = postMap.get(p.id);
          if (p._queryPriority < existing._queryPriority) {
            existing._queryPriority = p._queryPriority;
          }
        }
      }
    }

    const allPosts = Array.from(postMap.values());
    allPosts.sort((a, b) => a._queryPriority - b._queryPriority);

    const topPosts = allPosts
      .slice(0, 20)
      .map((p: any) => ({
        id: p.id,
        title: p.title || "Untitled",
        thumbUrl: p.url || "",
      }));

    res.json({ posts: topPosts });
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: "Failed to fetch from Pixiv" });
  }
});

app.get("/api/post/:id", async (req, res) => {
  const id = req.params.id;
  try {
    const detailUrl = `https://www.pixiv.net/ajax/illust/${id}?lang=en`;
    const detailRes = await fetch(detailUrl, { headers: pixivHeaders });
    const detailData = await detailRes.json();

    const rawTags = detailData?.body?.tags?.tags || [];

    const tagPromises = rawTags.map(async (t: any) => {
      const jaTag = t.tag;
      const enTag = t.translation?.en || "";
      const romajiTag = t.romaji || "";
      const danbooruTag = await getDanbooruTag(jaTag, enTag, romajiTag);
      return {
        original: jaTag,
        translated: danbooruTag,
      };
    });

    const tags = await Promise.all(tagPromises);
    res.json({ tags });
  } catch (err) {
    console.error("Post details error:", err);
    res.status(500).json({ error: "Failed to fetch post details" });
  }
});

app.get("/api/image", async (req, res) => {
  const url = req.query.url as string;
  if (!url) {
    res.status(400).send("Missing url");
    return;
  }
  try {
    const imgRes = await fetch(url, { headers: pixivHeaders });
    if (!imgRes.ok) {
      res.status(imgRes.status).send("Failed to fetch image");
      return;
    }
    const arrayBuffer = await imgRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    res.set(
      "Content-Type",
      imgRes.headers.get("content-type") || "image/jpeg"
    );
    res.send(buffer);
  } catch (err) {
    console.error("Image proxy error:", err);
    res.status(500).send("Error fetching image");
  }
});

app.get("/api/autocomplete", async (req, res) => {
  const q = req.query.q as string;
  if (!q) {
    res.json({ tags: [] });
    return;
  }
  try {
    const encodedQ = encodeURIComponent(q);
    const url = `https://danbooru.donmai.us/tags.json?search[name_matches]=*${encodedQ}*&limit=10&search[order]=count`;
    const danbooruRes = await fetch(url, { headers: danbooruHeaders });
    if (!danbooruRes.ok) {
      res.json({ tags: [] });
      return;
    }
    const data = await danbooruRes.json();
    const tags = data.map((t: any) => ({
      name: t.name,
      postCount: t.post_count,
      category: t.category,
    }));
    res.json({ tags });
  } catch (err) {
    console.error("Autocomplete error:", err);
    res.status(500).json({ error: "Autocomplete error" });
  }
});

export default app;
