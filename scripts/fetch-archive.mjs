import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { archive, archiveInventory, archiveItem, capturePattern, sources } from './sources.mjs';

function curl(args, config = '') {
  return new Promise((resolve, reject) => {
    const process = spawn('curl', ['--fail', '--location', '--silent', '--show-error',
      '--retry', '2', '--connect-timeout', '15', '--max-time', '30', ...args], {
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    process.on('error', reject);
    process.on('close', resolve);
    process.stdin.on('error', reject);
    process.stdin.end(config);
  });
}

async function hasSize(file, size) {
  try {
    return (await stat(file)).size === size;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function fetchSource(source) {
  const item = archiveItem(source);
  const metadata = archiveInventory(source);
  const metadataPart = new URL(`${metadata.href}.part`);
  const inventoryUrl = `https://archive.org/metadata/${item}`;
  if (await curl(['--output', fileURLToPath(metadataPart), inventoryUrl]) !== 0) {
    throw new Error('Could not download the archive inventory. The previous cache is unchanged.');
  }
  const inventory = JSON.parse(await readFile(metadataPart, 'utf8'));
  const pattern = capturePattern(source);
  const assets = inventory.files.filter(({ name }) => pattern.test(name));
  if (!assets.length) throw new Error('The archive inventory contains no hyperlink files.');
  await rename(metadataPart, metadata);

  const pending = [];
  for (const { name, size } of assets) {
    const file = new URL(`./${name}`, archive);
    const part = new URL(`./${name}.part`, archive);
    if (await hasSize(file, Number(size))) continue;
    if (await hasSize(part, Number(size))) await rename(part, file);
    else pending.push({ name, file, part, size: Number(size) });
  }

  console.log(`${source.label}: ${assets.length} snapshots listed; downloading ${pending.length}.`);
  const assetBase = /^ia\d+\.us\.archive\.org$/.test(inventory.d1) &&
    new RegExp(`^/\\d+/items/${item}$`).test(inventory.dir)
    ? `https://${inventory.d1}${inventory.dir}/`
    : `https://archive.org/download/${item}/`;

  let failed = 0;
  for (let start = 0; start < pending.length; start += 50) {
    const batch = pending.slice(start, start + 50);
    const config = batch.map(({ name, part }) =>
      `url = ${JSON.stringify(assetBase + encodeURIComponent(name))}\n` +
      `output = ${JSON.stringify(fileURLToPath(part))}\n`).join('');
    await curl(['--parallel', '--parallel-max', '5', '--config', '-'], config);
    for (const { file, part, size } of batch) {
      if (await hasSize(part, size)) await rename(part, file);
      else failed += 1;
    }
    console.log(`${source.label}: processed ${start + batch.length} of ${pending.length} (${failed} failed).`);
  }
  if (failed) process.exitCode = 1;
}

const requested = process.argv.slice(2);
if (requested.some(id => !sources.some(source => source.id === id))) {
  throw new Error('Specify nytimes, cnn, or foxnews; omit source names to fetch all three.');
}
await mkdir(archive, { recursive: true });
for (const source of sources.filter(({ id }) => !requested.length || requested.includes(id))) {
  try {
    await fetchSource(source);
  } catch (error) {
    console.error(`${source.label}: ${error.message}`);
    process.exitCode = 1;
  }
}
