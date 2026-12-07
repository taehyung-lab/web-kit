// 파일 책임: starter의 registry 복사본이 지금 원본에서 다시 만든 내용(별칭 바꾸기 + starter 정렬)과 같은지 가린다.
// 설치 기록의 지문은 기록을 다시 쓰면 지금 원본을 따라가므로 낡은 복사본을 잡지 못한다. 그래서 내용으로 비교한다.
//
//   node scripts/starter-copies.mjs          다르면 파일을 알리고 실패한다(starter:check·release:candidate)
//   node scripts/starter-copies.mjs --write  다른 복사본을 원본에서 다시 만든다(그 뒤 설치 기록을 다시 쓴다)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** registry 원본의 shadcn 별칭(@/components/ui)을 starter의 components.json 별칭으로 바꾼다. */
function aliasFor(project) {
  const { aliases } = JSON.parse(readFileSync(join(project, 'components.json'), 'utf8'));
  return (text) => text.replaceAll('@/components/ui/', `${aliases.ui}/`);
}

/** prettierFrom(starter)의 prettier와 설정을 읽는다. 플러그인·스타일시트 경로는 그 폴더 기준으로 푼다. */
async function formatterFor(prettierFrom) {
  const require = createRequire(join(prettierFrom, 'package.json'));
  const loaded = await import(pathToFileURL(require.resolve('prettier')).href);
  const prettier = loaded.default ?? loaded;
  const config = (await prettier.resolveConfig(join(prettierFrom, 'src/index.tsx'))) ?? {};
  const options = {
    ...config,
    plugins: (config.plugins ?? []).map((plugin) => require.resolve(plugin)),
    ...(config.tailwindStylesheet === undefined ? {} : { tailwindStylesheet: resolve(prettierFrom, config.tailwindStylesheet) }),
  };
  return (text, filepath) => prettier.format(text, { ...options, filepath });
}

/** 원본에서 다시 만든 내용과 다른 복사본의 설치 경로 목록. write면 그 복사본을 다시 만든다. */
export async function staleStarterCopies({ source, project, prettierFrom = project, write = false }) {
  const record = JSON.parse(readFileSync(join(project, 'registry-installation.json'), 'utf8'));
  const alias = aliasFor(prettierFrom);
  const format = await formatterFor(prettierFrom);
  const stale = [];
  for (const file of record.items.flatMap((item) => item.files)) {
    if (!/\.(ts|tsx)$/.test(file.installed)) continue;
    const installed = join(project, file.installed);
    const expected = await format(alias(readFileSync(join(source, file.source), 'utf8')), installed);
    if ((await format(readFileSync(installed, 'utf8'), installed)) === expected) continue;
    stale.push(file.installed);
    if (write) writeFileSync(installed, expected);
  }
  return stale;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const write = process.argv.includes('--write');
  const stale = await staleStarterCopies({ source: root, project: join(root, 'apps/starter'), write });
  if (stale.length === 0) console.log('starter 복사본: registry 원본과 같다');
  else if (write) console.log(`starter 복사본을 원본에서 다시 만들었다(설치 기록을 다시 쓴다):\n${stale.join('\n')}`);
  else {
    console.error(`starter 복사본이 registry 원본과 다르다(원본을 바꾼 뒤 다시 설치하지 않았다). node scripts/starter-copies.mjs --write 로 맞춘다:\n${stale.join('\n')}`);
    process.exitCode = 1;
  }
}
