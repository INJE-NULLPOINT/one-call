// 구급대원 입력값 → 발신 문구(findings)·복창 문장·음성 재입력 병합. 화면 컴포넌트와 분리해 둔다.
import type { EmsNeed } from '@/lib/demoCalls';
import { AGE, AVPU, ECG, labelOf, NEEDS, SEX, SYMPTOMS } from './labels';

export type Avpu = (typeof AVPU)[number]['key'];
export type Ecg = (typeof ECG)[number]['key'];

export type Form = {
  age?: string;
  sex?: string;
  symptoms: string[];
  ktas?: number;
  needs: EmsNeed[];
  eta?: number;
  vitals: string;
  otherSymptom: string; // 주증상 '기타' 내용
  needOtherOn: boolean; // 필요 처치 '기타' 선택
  needOther: string;
  memo: string; // 특이사항(병력·복용약·현장 상황 등)
  avpu?: Avpu;
  ecg?: Ecg;
  lkw?: string; // 발병(마지막 정상) 시각
  glucose: string; // 입력 중 빈 값을 허용하려고 글자로 둔다
};

export const EMPTY_FORM: Form = {
  symptoms: [],
  needs: [],
  vitals: '',
  otherSymptom: '',
  needOtherOn: false,
  needOther: '',
  memo: '',
  glucose: '',
};

// 화면에서 보이는 조건과 같아야 숨겨진 칸 값이 문구에 섞이지 않는다.
export const showEcg = (f: Form) => f.symptoms.includes('chest_pain') || f.needs.includes('cardio');
export const showLkw = (f: Form) => f.symptoms.includes('stroke');

export function patientText(f: Form) {
  const sex = labelOf(SEX, f.sex);
  return [labelOf(AGE, f.age), sex && `${sex}성`].filter(Boolean).join(' ') || '환자';
}

export function symptomText(f: Form) {
  return f.symptoms
    .map((s) => (s === 'other' && f.otherSymptom.trim() ? f.otherSymptom.trim() : labelOf(SYMPTOMS, s)))
    .join(', ');
}

export function needText(f: Form) {
  const needs = f.needs.length ? f.needs : ['general'];
  const t = needs
    .filter((x) => x !== 'general')
    .map((x) => labelOf(NEEDS, x))
    .concat(f.needOtherOn && f.needOther.trim() ? [f.needOther.trim()] : [])
    .join('·');
  return t ? `${t} 처치` : undefined;
}

const glucoseOf = (f: Form) => {
  const n = parseInt(f.glucose, 10);
  return n > 0 ? n : undefined;
};

// 예: "의식 명료(A), STEMI 의심, 발병 30분 전, 혈당 110"
export function findingsText(f: Form) {
  const parts: string[] = [];
  const avpu = AVPU.find((a) => a.key === f.avpu);
  if (avpu) parts.push(`의식 ${avpu.label}(${avpu.key})`);
  const ecg = showEcg(f) ? ECG.find((e) => e.key === f.ecg) : undefined;
  if (ecg) parts.push(ecg.text);
  if (showLkw(f) && f.lkw) parts.push(f.lkw === '모름' ? '발병 시각 모름' : `발병 ${f.lkw}`);
  const g = glucoseOf(f);
  if (g) parts.push(`혈당 ${g}`);
  return parts.join(', ');
}

// 활력징후 약어를 소리 내 읽기 좋게 바꾼다("BP 90/60" → "혈압 90에 60").
function speakVitals(v: string) {
  return v
    .replace(/BP\s*(\d+)\s*\/\s*(\d+)/gi, '혈압 $1에 $2')
    .replace(/HR\s*(\d+)/gi, '맥박 $1')
    .replace(/RR\s*(\d+)/gi, '호흡 $1')
    .replace(/SpO2\s*(\d+)\s*%?/gi, '산소포화도 $1')
    .replace(/BT\s*([\d.]+)/gi, '체온 $1');
}

export function readbackText(f: Form) {
  const parts: string[] = [];
  const who = patientText(f);
  if (who !== '환자') parts.push(who);
  const sym = symptomText(f);
  if (sym) parts.push(sym);
  if (f.ktas) parts.push(`KTAS ${f.ktas}`);
  const avpu = AVPU.find((a) => a.key === f.avpu);
  if (avpu) parts.push(avpu.speak);
  const ecg = showEcg(f) ? ECG.find((e) => e.key === f.ecg) : undefined;
  if (ecg) parts.push(ecg.speak);
  if (showLkw(f) && f.lkw) parts.push(f.lkw === '모름' ? '발병 시각 모름' : `발병 ${f.lkw}`);
  const g = glucoseOf(f);
  if (g) parts.push(`혈당 ${g}`);
  if (f.vitals) parts.push(speakVitals(f.vitals));
  if (f.eta) parts.push(`${f.eta}분 후 도착`);
  if (!parts.length) return '알아듣지 못했어요. 다시 말씀해 주세요.';
  const ok = f.symptoms.length && f.ktas;
  return `${parts.join(', ')}. ${ok ? '맞으면 수용 병원 찾기를 누르세요.' : '주증상과 KTAS를 확인해 주세요.'}`;
}

export type Parsed = {
  ageGroup?: string;
  sex?: string;
  symptoms?: string[];
  ktas?: number;
  needs?: EmsNeed[];
  etaMin?: number;
  vitals?: string;
  avpu?: string;
  ecg?: string;
  lkw?: string;
  glucose?: number;
  note?: string;
};

const appendText = (prev: string, add?: string) => {
  const a = add?.trim();
  if (!a || prev.includes(a)) return prev;
  return prev.trim() ? `${prev.trim()}, ${a}` : a;
};

// 음성 재입력: 목록은 합치고, 새로 들린 값만 바꾼다. 바뀐 칸 이름을 함께 돌려 강조에 쓴다.
export function mergeParsed(f: Form, p: Parsed): { form: Form; changed: string[] } {
  const next: Form = { ...f };
  const changed = new Set<string>();
  const put = <K extends keyof Form>(k: K, v: Form[K] | undefined, group: string) => {
    if (v === undefined || v === f[k]) return;
    next[k] = v;
    changed.add(group);
  };

  put('age', p.ageGroup && p.ageGroup !== 'unknown' ? p.ageGroup : undefined, 'who');
  put('sex', p.sex && p.sex !== 'unknown' ? p.sex : undefined, 'who');

  const sym = [...new Set([...f.symptoms, ...(p.symptoms ?? [])])];
  if (sym.length !== f.symptoms.length) {
    next.symptoms = sym;
    changed.add('symptoms');
  }
  const wantNeeds = [...(p.needs ?? []), ...(p.ageGroup === 'child' ? (['pediatric'] as EmsNeed[]) : [])];
  const needs = [...new Set([...f.needs, ...wantNeeds])];
  if (needs.length !== f.needs.length) {
    next.needs = needs;
    changed.add('needs');
  }

  put('ktas', p.ktas && p.ktas >= 1 && p.ktas <= 5 ? p.ktas : undefined, 'ktas');
  put('eta', p.etaMin && p.etaMin > 0 ? p.etaMin : undefined, 'eta');
  put('vitals', p.vitals?.trim() || undefined, 'vitals');
  put('avpu', AVPU.some((a) => a.key === p.avpu) ? (p.avpu as Avpu) : undefined, 'avpu');
  put('ecg', ECG.some((e) => e.key === p.ecg) ? (p.ecg as Ecg) : undefined, 'ecg');
  put('lkw', p.lkw?.trim() || undefined, 'lkw');
  put('glucose', p.glucose && p.glucose > 0 ? String(p.glucose) : undefined, 'glucose');

  // '기타' 증상이면 설명을 기타 칸에, 아니면 특이사항에 덧붙인다
  if (p.note?.trim()) {
    if (next.symptoms.includes('other') && !f.otherSymptom.trim()) put('otherSymptom', p.note.trim(), 'symptoms');
    else put('memo', appendText(f.memo, p.note), 'memo');
  }
  return { form: next, changed: [...changed] };
}
