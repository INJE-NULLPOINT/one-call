import { Suspense } from 'react';
import LiveCall from '@/components/LiveCall';

const SITUATIONS = ['child', 'injury', 'pharmacy'] as const;
type Situation = (typeof SITUATIONS)[number];

// 주소창으로 아무 값이나 들어올 수 있어 허용된 상황만 넘긴다.
function toSituation(value: string | string[] | undefined): Situation | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return SITUATIONS.find((s) => s === v);
}

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

// cacheComponents에서는 요청마다 달라지는 searchParams를 Suspense 안에서 읽어야 한다(밖에서 읽으면 개발 오버레이 경고).
async function FindWithSituation({ searchParams }: { searchParams: SearchParams }) {
  const { type } = await searchParams;
  return <LiveCall situation={toSituation(type)} />;
}

export default function FindPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<LiveCall />}>
      <FindWithSituation searchParams={searchParams} />
    </Suspense>
  );
}
