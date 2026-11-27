import type { IconName } from '@/content/site';

type Props = {
  name: IconName;
  size?: number;
  // 탭바의 선택된 탭은 채운 모양으로 바꿔 색 말고도 상태를 구분한다(inje-map과 같은 규칙).
  filled?: boolean;
};

const PATHS: Record<IconName, { line: string; fill?: string; detail?: string }> = {
  home: {
    line: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
    fill: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  },
  map: {
    line: 'M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6zM9 4v14M15 6v14',
    fill: 'M9 4 3.5 6v14L9 18zM15 6 9 4v14l6 2zM20.5 4 15 6v14l5.5-2z',
  },
  users: {
    line: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6zM16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3c1.8.8 3 2.7 3 5.7h-2.5',
    fill: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6zM16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3c1.8.8 3 2.7 3 5.7h-2.5',
  },
  menu: {
    line: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
    fill: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  },
  phone: {
    line: 'M5 4.5h3.2l1.6 4-2 1.3a10 10 0 0 0 6.4 6.4l1.3-2 4 1.6V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 6 1.5 1.5 0 0 1 5 4.5z',
  },
  chevron: { line: 'M9.5 6l6 6-6 6' },
  pin: {
    line: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  },
  child: { line: 'M12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7 12.5l5-1.5 5 1.5M12 11v5M9 21l3-5 3 5' },
  bandage: {
    line: 'M4.9 14.1 14.1 4.9a2.8 2.8 0 0 1 4 0l1 1a2.8 2.8 0 0 1 0 4l-9.2 9.2a2.8 2.8 0 0 1-4 0l-1-1a2.8 2.8 0 0 1 0-4zM10 12h.01M12 10h.01M12 14h.01M14 12h.01',
  },
  pill: { line: 'M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7zM7 10.5l6.5 6.5' },
  alert: { line: 'M12 4 2.8 19.5h18.4zM12 10v4.5M12 17h.01' },
  search: { line: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4' },
  user: {
    line: 'M12 11a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5z',
    fill: 'M12 11a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5z',
  },
  ambulance: {
    line: 'M2.5 7h11v10h-11zM13.5 10h4l3 3.5V17h-7zM7 17.5a1.75 1.75 0 1 0 0 .01M17 17.5a1.75 1.75 0 1 0 0 .01M8 9.5v4M6 11.5h4',
    fill: 'M2.5 7h11v10h-11zM13.5 10h4l3 3.5V17h-7z',
    detail: 'M8 9.5v4M6 11.5h4',
  },
  mic: { line: 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v3.5M9 20.5h6' },
  message: { line: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z' },
};

export default function Icon({ name, size = 24, filled = false }: Props) {
  const p = PATHS[name];
  const solid = filled && p.fill;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {solid ? (
        <>
          <path d={p.fill} fill="currentColor" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" />
          {p.detail && <path d={p.detail} fill="none" stroke="var(--oc-bg)" strokeWidth={1.8} strokeLinecap="round" />}
        </>
      ) : (
        <path
          d={p.line}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
