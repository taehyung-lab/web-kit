import type { ComponentProps, ReactNode } from 'react';
import { cn } from 'cn';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

/**
 * 일부 선택(indeterminate)을 체크와 다르게 보이는 체크박스. shadcn Checkbox는 일부 선택에도 체크 표시를 그리므로
 * 그 상태에서만 표시를 가로줄로 바꾼다(색은 테마 토큰). 목록 선택 열과 `CheckboxLabel`이 같은 부품을 쓴다.
 */
export function MixedCheckbox({ className, ...props }: ComponentProps<typeof Checkbox>) {
  return (
    <Checkbox
      {...props}
      className={cn(
        'data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-indeterminate:before:h-0.5 data-indeterminate:before:w-2 data-indeterminate:before:rounded-full data-indeterminate:before:bg-current data-indeterminate:[&_svg]:hidden',
        className
      )}
    />
  );
}

export type CheckboxLabelProps = Omit<
  ComponentProps<typeof Checkbox>,
  'nativeButton' | 'render'
> & {
  /** 체크박스 옆 글자. 따로 이름(aria-label)을 주지 않으면 체크박스의 이름이 되고, 눌러도 체크가 바뀐다. */
  readonly label: ReactNode;
  /** 글자 묶음(label)의 모양. 체크박스 모양은 className으로 준다. */
  readonly labelClassName?: string;
};

/**
 * 체크박스와 그 옆 글자 한 묶음. 글자를 눌러도 체크가 바뀐다. 키트 UI에서 체크박스 옆에 글자를 두는 곳은 모두 이 부품을 쓴다.
 * 손 모양 커서는 `@boosterlab/web-kit/action-cursor.css`가 쓸 수 있는 체크박스를 감싼 글자에 준다(여기서 따로 붙이지 않는다).
 * 체크박스 자체(button)가 id를 받아 라벨 연결·오류 포커스가 보이는 요소로 간다. `Form.Checkbox`도 이 부품을 쓴다.
 * 폼 값이 boolean 하나가 아닌 칸(예: 체크와 함께 다른 값을 바꾸는 칸)은 `Form.Field`의 control을 이 부품에 건다.
 * 글자와 다른 이름(`aria-label`, 예: 상위 경로까지 붙인 이름)을 주면 그 이름으로 읽고 옆 글자는 낭독에서 숨긴다(이름을 두 번 읽지 않게).
 */
export function CheckboxLabel({
  label,
  labelClassName,
  id,
  disabled,
  ...checkbox
}: CheckboxLabelProps) {
  const named = checkbox['aria-label'] !== undefined;

  return (
    <Label htmlFor={id} className={cn('font-normal', labelClassName)}>
      <MixedCheckbox
        {...checkbox}
        id={id}
        disabled={disabled}
        nativeButton
        render={<button type="button" />}
      />
      {named ? <span aria-hidden="true">{label}</span> : label}
    </Label>
  );
}
