// 파일 책임: 폼 검증·서버 필드 오류 문구를 번역 참조로 저장하고 렌더할 때 현재 언어로 해소한다(web-kit createFormMessages).
// 키트 폼·대화창의 앱 기본 문구는 앱 맨 위 한 곳(app/AppCopyDefaults)이 공급한다.
import { createFormMessages, serverFieldError } from '@boosterlab/web-kit/form';
import { useTranslation } from 'react-i18next';

export const formMessages = createFormMessages('i18n:');

/**
 * 필드 오류 목록에서 첫 문구를 현재 언어로 돌려준다.
 * 화면이 문구를 고르지 않은 서버 필드 오류(같은 경로로 키트가 붙인 것)는 검증 코드와 관계없이 공통 문구 하나다.
 */
export function useFieldMessage(): (errors: readonly unknown[]) => string | undefined {
  const { t } = useTranslation();
  return (errors) => {
    if (errors[0] === undefined) return undefined;
    if (serverFieldError(errors[0]) !== undefined) return t('common.serverFieldInvalid');
    return formMessages.resolve(errors[0], (key, values) => t(key, values));
  };
}
