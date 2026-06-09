const http = require('https');

async function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers: { "User-Agent": "AistudioBot/1.0" } },(res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function test() {
  const normalized = "vera_levit";
  let realTag = normalized;
      
  const tagSearchUrl = `https://danbooru.donmai.us/tags.json?search[name_matches]=*${encodeURIComponent(normalized)}*&limit=1&search[order]=count`;
  const tagData = await get(tagSearchUrl);
  if (tagData && tagData.length > 0) {
    realTag = tagData[0].name;
  }
  
  console.log("realTag: ", realTag);
  
  const wikiUrl = `https://danbooru.donmai.us/wiki_pages.json?search[title]=${encodeURIComponent(realTag)}`;
  const wikiData = await get(wikiUrl);
  let finalTag = realTag;
  if (wikiData && wikiData.length > 0 && wikiData[0].other_names) {
    console.log("other names: ", wikiData[0].other_names);
    for (const otherName of wikiData[0].other_names) {
      if (/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/.test(otherName)) {
        finalTag = otherName;
        break;
      }
    }
  }
  console.log("final res: ", finalTag);
}
test();
