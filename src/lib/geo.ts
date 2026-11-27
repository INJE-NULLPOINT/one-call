// 브라우저 GPS로 현재 위치를 잡고 주소로 바꾼다. 단계마다 onStep으로 진행 상황을 알린다.

export type GeoResult = { ok: true; area: string; road: string; accuracy: number } | { ok: false; reason: string };

export async function locate(onStep: (text: string) => void): Promise<GeoResult> {
  // 어르신도 바로 알아듣게 기술 용어(GPS·좌표·위성) 없이 안내한다
  if (!('geolocation' in navigator)) return { ok: false, reason: '이 기기에서는 위치를 찾을 수 없어요.' };

  onStep('내 위치 찾는 중…');
  let pos: GeolocationPosition;
  try {
    pos = await new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }),
    );
  } catch (e) {
    const code = (e as GeolocationPositionError).code;
    return {
      ok: false,
      reason:
        code === 1
          ? '위치 사용을 허용하지 않으셨어요.'
          : code === 3
            ? '위치를 찾는 데 시간이 오래 걸려요.'
            : '위치를 찾지 못했어요.',
    };
  }

  const accuracy = Math.round(pos.coords.accuracy);
  onStep('거의 다 찾았어요. 주소를 확인하는 중…');
  try {
    const res = await fetch(`/api/geo/reverse?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    return { ok: true, area: body.area, road: body.road, accuracy };
  } catch {
    return { ok: false, reason: '주소를 확인하지 못했어요.' };
  }
}
