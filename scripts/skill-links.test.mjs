// 파일 책임: 배포 스킬·패키지 문서의 링크 대상 존재, starter 업무 파일을 본보기로 가리키는 링크의 재등장, 제거된 패키지 UI 입구의 재등장을 검사한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { parsers } from 'prettier/plugins/markdown';
import { checkMarkdownLinks } from './document-links.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
/**
 * 문서 링크 중 starter의 업무 파일을 가리키는 것: 업무 폴더(src/features/, 인증 포함)와 업무 화면 route(src/routes/<묶음>/<업무>/…).
 * 판정은 단어가 아니라 링크 대상 경로로 한다(`.`·`..`를 풀어 포장기와 같은 목적지로 본다). 앱 조립·실행 기반·설정·적합성 검사·묶음 route.tsx 링크는 허용한다.
 */
async function featureLinks(text) {
  const targets = [];
  function visit(node) {
    if (node.type === 'link' || node.type === 'image' || node.type === 'definition') targets.push(node.url);
    node.children?.forEach(visit);
  }
  visit(await parsers.markdown.parse(text, {}));
  return targets
    .map((target) => posix.normalize(decodeURIComponent(target.split('#')[0])).match(/(?:^|\/)apps\/starter\/(.+?)(?:\.txt)?$/)?.[1])
    .filter((path) => path !== undefined && /^src\/(?:features\/|routes\/_[^/]+\/[^/]+\/)/.test(path));
}
for (const document of ['README.md', ...readdirSync(resolve(root, 'packages/web-kit/docs')).filter((file) => file.endsWith('.md')).map((file) => 'docs/' + file)]) {
  test(`packages/web-kit/${document}: starter 업무 파일을 본보기로 링크하지 않는다`, async () => {
    assert.deepEqual(await featureLinks(readFileSync(resolve(root, 'packages/web-kit', document), 'utf8')), []);
  });
}
test('업무 파일 링크 판정은 경로로 하고 앱 조립·실행 기반·적합성 검사 링크는 허용한다', async () => {
  assert.deepEqual(
    await featureLinks('[a](../../references/apps/starter/src/features/products/api/products.ts.txt) [b](../../references/apps/starter/src/runtime/web-kit.ts.txt) [c](../../references/apps/starter/src/features/auth/index.ts.txt) [d](../../references/apps/starter/src/shared/ui/web-kit/checks/form-ui.test.tsx.txt) [e](../../references/apps/starter/src/routes/_app/products/index.tsx.txt) [f](../../references/apps/starter/src/routes/_public/route.tsx.txt)'),
    ['src/features/products/api/products.ts', 'src/features/auth/index.ts', 'src/routes/_app/products/index.tsx']
  );
  assert.deepEqual(await featureLinks('상품 목록과 products 단어만 있는 문장'), []);
  // 같은 목적지는 경로 표기와 관계없이 같은 판정을 받는다.
  assert.deepEqual(
    await featureLinks('[a](../../references/apps/starter/src/./features/products/api/products.ts.txt) [b](../../references/apps/starter/src/features/../runtime/web-kit.ts.txt)'),
    ['src/features/products/api/products.ts']
  );
  assert.deepEqual(await featureLinks('[상품][product]\n\n[product]: ../../../../apps/starter/src/features/products/api/products.ts'), ['src/features/products/api/products.ts']);
});
test('인용문과 공백이 있는 업무 링크를 찾고 코드 예시는 건너뛴다', async () => {
  const path = '../../../../apps/starter/src/features/products/api/products.ts';
  const target = 'src/features/products/api/products.ts';
  assert.deepEqual(await featureLinks(`> [상품][product]\n>\n> [product]: ${path}`), [target]);
  assert.deepEqual(await featureLinks(`[상품]( ${path} )`), [target]);
  assert.deepEqual(await featureLinks('`[상품](' + path + ')`'), []);
});
const skills =readdirSync(resolve(root, 'packages/web-kit/skills')).filter((name) => name.startsWith('web-kit-'));
for (const name of skills) {
  const path = resolve(root, 'packages/web-kit/skills', name, 'SKILL.md');
  const text = readFileSync(path, 'utf8');
  // 스킬이 가리키는 파일의 존재를 확인한다.
  test(name + ': 문서의 로컬 링크가 실제 파일을 가리킨다', () => {
    for (const [, target] of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^https?:/.test(target)) continue;
      assert.ok(existsSync(resolve(dirname(path), decodeURIComponent(target.split('#')[0]))), name + ' → ' + target);
    }
  });
  // 보장은 계약 문장으로 설명한다. starter 업무 폴더의 파일을 새 업무의 본보기로 가리키지 않는다.
  test(name + ': starter 업무 파일을 본보기로 링크하지 않는다', async () => {
    assert.deepEqual(await featureLinks(text), [], name);
  });
  // 제거된 패키지 입구를 다시 권하지 않도록 막는다.
  test(name + ': 제거된 패키지 UI 입구 안내가 없다', () => {
    assert.doesNotMatch(text, /`\/(?:list\/ui|form\/ui|detail\/ui|ui|filter)`|@boosterlab\/web-kit\/(?:list\/ui|form\/ui|detail\/ui|ui[\x27\x22`]|styles\.css)/);
  });
}

/** 풀어 낸 패키지의 모든 문서 링크가 패키지 안에서 읽히는지 확인한다. */
function checkPackedLinks(packageRoot) {
  const documents = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) { walk(path); continue; }
      if (!path.endsWith('.md')) continue;
      documents.push(path);
      for (const [, href] of readFileSync(path, 'utf8').matchAll(/\]\(([^)]+)\)/g)) {
        if (/^(?:https?:|#)/.test(href)) continue;
        const target = resolve(dirname(path), decodeURIComponent(href.split('#')[0]));
        assert.ok(target.startsWith(packageRoot + '/') || target === packageRoot, path + ': 패키지 밖 링크 ' + href);
        assert.ok(existsSync(target), path + ': 없는 링크 ' + href);
      }
    }
  };
  walk(packageRoot);
  checkMarkdownLinks(documents, { root: packageRoot });
}

test('실제 tarball의 문서·스킬 예제를 독립 폴더에서 읽고, 누락된 예제는 거절한다', () => {
  const temporary = mkdtempSync(resolve(tmpdir(), 'web-kit-links-'));
  try {
    execFileSync('pnpm', ['pack', '--pack-destination', temporary], { cwd: resolve(root, 'packages/web-kit'), stdio: 'pipe' });
    const archive = readdirSync(temporary).find((name) => name.endsWith('.tgz'));
    execFileSync('tar', ['xzf', resolve(temporary, archive), '-C', temporary]);
    const packed = resolve(temporary, 'package');
    checkPackedLinks(packed);
    // 읽기용 예제는 실제 검사 앱 원본과 같은 바이트여야 한다.
    const examples = resolve(packed, 'references/apps/starter');
    const compare = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = resolve(dir, entry.name);
        if (entry.isDirectory()) compare(path);
        else if (!path.endsWith('.md')) assert.deepEqual(readFileSync(path), readFileSync(resolve(root, 'apps/starter', path.slice(examples.length + 1).replace(/(\.[cm]?[jt]sx?)\.txt$/, '$1'))));
      }
    };
    compare(examples);
    rmSync(resolve(examples, 'src/shared/ui/web-kit/checks/auth.page.tsx.txt'));
    assert.throws(() => checkPackedLinks(packed), /없는 링크/);
  } finally { rmSync(temporary, { recursive: true, force: true }); }
});
