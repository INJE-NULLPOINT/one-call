// 구급대원용 빠른 선택 항목. 값(key)은 /api/ems/parse·/api/calls와 같다.
import type { EmsNeed } from '@/lib/demoCalls';

export const AGE = [
  { key: 'child', label: '소아' },
  { key: 'adult', label: '성인' },
  { key: 'elderly', label: '고령(65+)' },
] as const;

export const SEX = [
  { key: 'male', label: '남' },
  { key: 'female', label: '여' },
] as const;

export const SYMPTOMS = [
  { key: 'chest_pain', label: '흉통', need: 'cardio' },
  { key: 'dyspnea', label: '호흡곤란', need: 'general' },
  { key: 'unconscious', label: '의식저하', need: 'general' },
  { key: 'stroke', label: '뇌졸중 의심', need: 'stroke' },
  { key: 'trauma', label: '중증 외상', need: 'trauma' },
  { key: 'abdominal', label: '복통', need: 'general' },
  { key: 'seizure', label: '경련', need: 'general' },
  { key: 'bleeding', label: '출혈', need: 'trauma' },
  { key: 'other', label: '기타', need: 'general' },
] as const satisfies readonly { key: string; label: string; need: EmsNeed }[];

export const NEEDS: { key: EmsNeed; label: string }[] = [
  { key: 'cardio', label: '심혈관(PCI)' },
  { key: 'stroke', label: '뇌졸중' },
  { key: 'trauma', label: '중증외상' },
  { key: 'pediatric', label: '소아응급' },
  { key: 'obstetric', label: '산과' },
  { key: 'general', label: '일반' },
];

// KTAS 1(소생)~5(비응급). 색은 현장 분류표 관례(빨강·주황·노랑·초록·파랑)를 따른다.
export const KTAS = [
  { level: 1, label: '소생' },
  { level: 2, label: '긴급' },
  { level: 3, label: '응급' },
  { level: 4, label: '준응급' },
  { level: 5, label: '비응급' },
];

// 의식 수준(AVPU). 응급실이 가장 먼저 묻는 값이라 항상 보인다.
export const AVPU = [
  { key: 'A', label: '명료', speak: '의식 명료' },
  { key: 'V', label: '음성 반응', speak: '음성에 반응' },
  { key: 'P', label: '통증 반응', speak: '통증에만 반응' },
  { key: 'U', label: '무반응', speak: '무반응' },
] as const;

// 흉통·심혈관일 때만 묻는다. speak는 TTS가 'S T E M I'로 읽지 않게 한 표기.
export const ECG = [
  { key: 'stemi', label: 'STEMI 의심', text: 'STEMI 의심', speak: '스테미 의심' },
  { key: 'no_change', label: 'ST 변화 없음', text: 'ECG ST 변화 없음', speak: '심전도 ST 변화 없음' },
  { key: 'not_done', label: '미시행', text: 'ECG 미시행', speak: '심전도 미시행' },
] as const;

// 뇌졸중은 발병(마지막 정상) 시각으로 혈전용해 가능 여부가 갈린다.
export const LKW = ['방금', '30분 전', '1시간 전', '3시간 이상', '모름'] as const;

export const ETA = [5, 10, 15, 20, 30];

export const labelOf = <T extends { key: string; label: string }>(list: readonly T[], key?: string) =>
  list.find((x) => x.key === key)?.label;
