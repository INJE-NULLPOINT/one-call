// GPS 좌표 → 한국어 주소. OpenStreetMap Nominatim(키 없음, 초당 1회 정책)을 쓴다.
// 운영 단계에서는 카카오 로컬 API(좌표→행정동)로 바꾸는 것이 정확하다.

type NominatimAddress = Partial<
  Record<'city' | 'province' | 'state' | 'borough' | 'county' | 'town' | 'quarter' | 'suburb' | 'village' | 'neighbourhood' | 'road' | 'house_number', string>
>;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return Response.json({ error: '좌표가 올바르지 않아요.' }, { status: 400 });
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&accept-language=ko`,
      { headers: { 'User-Agent': 'one-call-dev/0.1' }, signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) throw new Error(`nominatim ${res.status}`);
    const data = (await res.json()) as { address?: NominatimAddress };
    const a = data.address ?? {};
    const area = [a.city ?? a.province ?? a.state, a.borough ?? a.county ?? a.town, a.quarter ?? a.suburb ?? a.village ?? a.neighbourhood]
      .filter(Boolean)
      .join(' ');
    const road = [a.road, a.house_number].filter(Boolean).join(' ');
    if (!area) throw new Error('주소 없음');
    return Response.json({ area, road }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('[geo/reverse]', e);
    return Response.json({ error: '주소로 바꾸지 못했어요.' }, { status: 502 });
  }
}
