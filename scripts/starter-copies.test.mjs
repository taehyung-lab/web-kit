// 파일 책임: starter의 registry 복사본이 지금 원본에서 다시 만든 내용과 같은지 가리는 점검이 낡은 복사본을 잡는지 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { staleStarterCopies } from './starter-copies.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const starter = join(root, 'apps/starter');

/** 원본 한 파일과 그 복사본 하나만 가진 소비 프로젝트를 만든다. */
async function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'starter-copies-'));
  const source = join(dir, 'source');
  const project = join(dir, 'project');
  mkdirSync(join(source, 'packages/ui-registry/src'), { recursive: true });
  mkdirSync(join(project, 'src/shared/ui/web-kit'), { recursive: true });
  const write = (text) => writeFileSync(join(source, 'packages/ui-registry/src/part.tsx'), text);
  const install = (text) => writeFileSync(join(project, 'src/shared/ui/web-kit/part.tsx'), text);
  writeFileSync(
    join(project, 'registry-installation.json'),
    JSON.stringify({ items: [{ name: 'part', files: [{ source: 'packages/ui-registry/src/part.tsx', installed: 'src/shared/ui/web-kit/part.tsx' }] }] })
  );
  const check = () => staleStarterCopies({ source, project, prettierFrom: starter });
  try {
    return await run({ write, install, check });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('starter 복사본: 별칭만 바뀌고 정렬만 다른 복사본은 원본과 같다', () =>
  fixture(async ({ write, install, check }) => {
    write("import { Button } from '@/components/ui/button';\nexport const Part = () => <Button   >a</Button>;\n");
    install("import { Button } from '@/shared/ui/button';\nexport const Part = () => <Button>a</Button>;\n");
    assert.deepEqual(await check(), []);
  }));

test('starter 복사본: 원본이 바뀐 뒤 다시 설치하지 않은 복사본을 알린다(설치 기록 지문과 무관)', () =>
  fixture(async ({ write, install, check }) => {
    write("import { Button } from '@/components/ui/button';\nexport const Part = () => <Button>새 원본</Button>;\n");
    install("import { Button } from '@/shared/ui/button';\nexport const Part = () => <Button>옛 원본</Button>;\n");
    assert.deepEqual(await check(), ['src/shared/ui/web-kit/part.tsx']);
  }));

test('starter 복사본: 지금 저장소의 starter는 원본과 같다', async () => {
  assert.deepEqual(await staleStarterCopies({ source: root, project: starter }), []);
});
