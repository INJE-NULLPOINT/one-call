// 실제 발신 안전장치: 010 휴대폰 번호(010 + 8자리)만 허용한다.
// 119·112·070·지역번호·국제번호 등은 어떤 경우에도 걸지 않는다.
// 같은 검사가 voip/call-worker.mjs에도 있다(마지막 관문). 둘 다 고칠 때는 함께 고친다.
export function safeMobile(phone: string): string | null {
  const digits = phone.replace(/[^0-9]/g, '');
  return /^010\d{8}$/.test(digits) ? digits : null;
}
