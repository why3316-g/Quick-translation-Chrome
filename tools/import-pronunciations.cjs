// Mechanical import of MIT-licensed IPA wordlists. Run only when refreshing
// shipped lexical data; the extension itself never downloads these sources.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);

(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kuaiyi-ipa-import-'));
  const sources = ['en_US.txt', 'en_UK.txt', 'LICENSE'];
  try {
    const records = await Promise.all(sources.map(async (file) => {
      const url = `https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/${file === 'LICENSE' ? file : `data/${file}`}`;
      const destination = path.join(temp, file);
      await run(process.platform === 'win32' ? 'curl.exe' : 'curl', [
        '--fail', '--silent', '--show-error', '--connect-timeout', '8', '--max-time', '45', '--output', destination, url
      ], { timeout: 50000 });
      const content = await fs.readFile(destination, 'utf8');
      return { file, url, content, sha256: crypto.createHash('sha256').update(content).digest('hex') };
    }));
    const words = Object.create(null);
    const counts = [];
    records.slice(0, 2).forEach((record, regionIndex) => {
      let count = 0;
      for (const line of record.content.split(/\r?\n/)) {
        const split = line.indexOf('\t');
        if (split < 1) continue;
        const word = line.slice(0, split).trim().toLowerCase();
        const ipa = line.slice(split + 1).trim();
        if (!/^[a-z]+(?:[-'][a-z]+)?$/.test(word) || !ipa.startsWith('/') || !ipa.endsWith('/')) continue;
        words[word] ||= ['', ''];
        words[word][regionIndex] = ipa;
        count += 1;
      }
      counts.push(count);
    });
    if (counts.some((count) => count < 10000) || !words.review || !words.please) throw Error('Incomplete IPA source');
    const directory = path.resolve(__dirname, '..', 'data');
    await fs.mkdir(directory, { recursive: true });
    const verifiedRaw = await fs.readFile(path.join(directory, 'verified-pronunciations.json'), 'utf8');
    const verified = JSON.parse(verifiedRaw);
    for (const [word, entry] of Object.entries(verified)) words[word] = entry.ipa;
    const data = JSON.stringify(Object.fromEntries(Object.entries(words).sort(([a], [b]) => a.localeCompare(b))));
    await fs.writeFile(path.join(directory, 'english-ipa.json'), data);
    await fs.writeFile(path.join(directory, 'IPA-DICT-LICENSE.txt'), records[2].content);
    await fs.writeFile(path.join(directory, 'ipa-source.json'), JSON.stringify({
      repository: 'https://github.com/open-dict-data/ipa-dict', license: 'MIT',
      downloadedAt: new Date().toISOString(),
      sources: records.map(({ file, url, sha256 }) => ({ file, url, sha256 })),
      regions: ['en-US', 'en-GB'], regionEntries: counts,
      verifiedEntries: Object.keys(verified).length,
      verifiedSha256: crypto.createHash('sha256').update(verifiedRaw).digest('hex'),
      totalEntries: Object.keys(words).length, bytes: Buffer.byteLength(data),
      dataSha256: crypto.createHash('sha256').update(data).digest('hex')
    }, null, 2) + '\n');
    console.log(JSON.stringify({ words: Object.keys(words).length, regionEntries: counts, bytes: Buffer.byteLength(data), review: words.review, please: words.please }));
  } finally {
    for (const file of sources) await fs.unlink(path.join(temp, file)).catch(() => {});
    await fs.rmdir(temp);
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
