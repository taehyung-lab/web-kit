// 파일 책임: 선택 칸 복사본을 스타터 스타일로 그려 choice.spec.ts가 모양·커서를 보게 한다. 앱 화면에는 라디오 선택 칸이 없다.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Choice, type ChoiceValue } from '@/shared/ui/web-kit';
import '@/styles.css';

const seats = [
  { value: 'R', label: 'R석' },
  { value: 'S', label: 'S석' },
];

function SeatChoices() {
  const [many, setMany] = useState<ChoiceValue>([]);
  const [one, setOne] = useState<ChoiceValue>(undefined);
  const [locked, setLocked] = useState<ChoiceValue>(undefined);

  return (
    <>
      <Choice
        label="좌석 여러 개"
        appearance="vertical"
        multiple
        nodes={[{ label: '1층', children: seats }]}
        value={many}
        onValueChange={setMany}
      />
      <Choice label="좌석 하나" appearance="vertical" nodes={seats} value={one} onValueChange={setOne} />
      <Choice label="막힌 좌석" appearance="vertical" disabled nodes={seats} value={locked} onValueChange={setLocked} />
    </>
  );
}

const root = document.getElementById('root');
if (root === null) throw new Error('#root element is missing');
createRoot(root).render(<SeatChoices />);
