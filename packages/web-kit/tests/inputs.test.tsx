// @vitest-environment jsdom
// 파일 책임: registry 원본(체크박스+글자)과 검사용 shadcn 기본 부품을 패키지 공통 적합성 검사에 연결한다.
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { CheckboxLabel } from '../../ui-registry/src/checkbox-label';
import { checkInputsConformance } from '../src/testing/unit/primitives';
checkInputsConformance({ Button, Input, Checkbox, CheckboxLabel }, { registryVersion: 'source', registryCommit: 'source' });
