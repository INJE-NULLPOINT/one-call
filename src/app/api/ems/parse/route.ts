import { GoogleGenAI, Type } from '@google/genai';

// 구급대원이 말한 환자 정보(WAV) → 빠른 선택 항목. 화면은 결과로 버튼을 채우고, 구급대원이 확인 후 발신한다.
const MODEL = 'gemini-3.8-flash';

const PROMPT = `너는 119 구급대원의 구두 보고를 구조화하는 도우미다. 녹음을 듣고 아래 JSON만 출력한다. 모든 칸을 채우되, 들리지 않은 값은 숫자는 0, ageGroup·sex·avpu·ecg는 unknown, 그 밖의 글자는 빈 문자열, 목록은 빈 목록으로 둔다(추측하지 않는다).
- transcript: 들은 말 그대로(한국어)
- ageGroup: child(소아, 15세 미만) | adult | elderly(65세 이상)
- sex: male | female
- symptoms: 다음 중 해당하는 것 모두 — chest_pain(흉통) dyspnea(호흡곤란) unconscious(의식저하) stroke(뇌졸중 의심·편마비·언어장애) trauma(중증 외상·교통사고·추락) abdominal(복통) seizure(경련) bleeding(출혈) other
- ktas: 1~5 정수. "케이타스", "케이티에이에스", "중증도"로 말해도 KTAS다("케이타스 2" → 2)
- needs: 필요한 처치 — cardio(심혈관·PCI) stroke(뇌졸중·혈전) trauma(중증외상) pediatric(소아응급) obstetric(산과) general. 말하지 않았으면 증상에서 정한다: 흉통→cardio, 뇌졸중 의심→stroke, 중증 외상→trauma, 소아→pediatric, 임신 관련→obstetric, 그 밖→general
- etaMin: 도착까지 분("10분 후 도착" → 10)
- vitals: 활력징후를 정확히 "BP 90/60, HR 120, SpO2 92%" 형식으로만(괄호·중복 없이). "혈압 90에 60"은 BP 90/60
- avpu: 의식 수준 — A(명료·의식 있음) | V(음성에 반응) | P(통증에만 반응) | U(무반응). "의식 명료" → A, "부르면 반응" → V, "통증 자극에 반응" → P, "반응 없음" → U
- ecg: 심전도 — stemi("STEMI 의심", "ST 상승", "스테미") | no_change("ST 변화 없음", "심전도 정상") | not_done("심전도 못 찍음", "미시행")
- lkw: 증상 발생(마지막 정상) 시각을 짧게. 가능하면 다음 중 하나로: "방금" | "30분 전" | "1시간 전" | "3시간 이상" | "모름". 그 밖엔 들은 그대로 짧게("2시간 전", "오후 3시"). 말하지 않았으면 빈 문자열
- glucose: 혈당 수치(mg/dL) 정수("혈당 110" → 110). 말하지 않았으면 0
- note: 그 밖에 중요한 정보 한 줄(위 칸에 넣은 것은 빼고)`;

export async function POST(req: Request) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return Response.json({ error: 'GEMINI_API_KEY가 설정되지 않았어요.' }, { status: 503 });
  const { audio } = (await req.json().catch(() => ({}))) as { audio?: string };
  if (!audio) return Response.json({ error: '녹음이 비어 있어요.' }, { status: 400 });

  try {
    const ai = new GoogleGenAI({ apiKey });
    const res = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ text: PROMPT }, { inlineData: { mimeType: 'audio/wav', data: audio } }] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transcript: { type: Type.STRING },
            ageGroup: { type: Type.STRING, enum: ['child', 'adult', 'elderly', 'unknown'] },
            sex: { type: Type.STRING, enum: ['male', 'female', 'unknown'] },
            symptoms: {
              type: Type.ARRAY,
              items: {
                type: Type.STRING,
                enum: [
                  'chest_pain',
                  'dyspnea',
                  'unconscious',
                  'stroke',
                  'trauma',
                  'abdominal',
                  'seizure',
                  'bleeding',
                  'other',
                ],
              },
            },
            ktas: { type: Type.INTEGER },
            needs: {
              type: Type.ARRAY,
              items: { type: Type.STRING, enum: ['cardio', 'stroke', 'trauma', 'pediatric', 'obstetric', 'general'] },
            },
            etaMin: { type: Type.INTEGER },
            vitals: { type: Type.STRING },
            avpu: { type: Type.STRING, enum: ['A', 'V', 'P', 'U', 'unknown'] },
            ecg: { type: Type.STRING, enum: ['stemi', 'no_change', 'not_done', 'unknown'] },
            lkw: { type: Type.STRING },
            glucose: { type: Type.INTEGER },
            note: { type: Type.STRING },
          },
          required: [
            'transcript',
            'ageGroup',
            'sex',
            'symptoms',
            'ktas',
            'needs',
            'etaMin',
            'vitals',
            'avpu',
            'ecg',
            'lkw',
            'glucose',
            'note',
          ],
          propertyOrdering: [
            'transcript',
            'ageGroup',
            'sex',
            'symptoms',
            'ktas',
            'needs',
            'etaMin',
            'vitals',
            'avpu',
            'ecg',
            'lkw',
            'glucose',
            'note',
          ],
        },
      },
    });
    return Response.json(JSON.parse(res.text ?? '{}'), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[ems/parse]', e);
    return Response.json({ error: '음성을 정리하지 못했어요.' }, { status: 502 });
  }
}
