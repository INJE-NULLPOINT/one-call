import {
  Ban,
  BellOff,
  BellRing,
  Bot,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  FlaskConical,
  Hospital,
  ListChecks,
  MapPin,
  PhoneCall,
  PhoneForwarded,
  PhoneOff,
  PhoneOutgoing,
  RotateCw,
  Siren,
  SkipForward,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import styles from './LineIcon.module.css';

// 통화 진행 줄·상태 라벨에 쓰는 아이콘(lucide). 이모지 대신 쓴다 — 기기마다 모양이 달라지지 않고 색을 맞출 수 있다.
const ICONS = {
  plan: ListChecks,
  blocked: Ban,
  dialing: PhoneOutgoing,
  ringing: BellRing,
  answered: PhoneCall,
  ai: Bot,
  callee: Hospital,
  ok: CircleCheck,
  wait: Clock,
  closed: CircleX,
  callback: PhoneForwarded,
  unknown: CircleHelp,
  error: TriangleAlert,
  skipped: SkipForward,
  retry: RotateCw,
  ended: PhoneOff,
  canceled: BellOff,
  siren: Siren,
  pin: MapPin,
  demo: FlaskConical,
} satisfies Record<string, LucideIcon>;

export type LineIconName = keyof typeof ICONS;

// 통화 결과 상태값 → 아이콘
export const STATUS_ICON: Record<string, LineIconName> = {
  ok: 'ok',
  wait: 'wait',
  closed: 'closed',
  callback: 'callback',
  unknown: 'unknown',
};

export default function LineIcon({ name, size = 16 }: { name: LineIconName; size?: number }) {
  const Icon = ICONS[name];
  return (
    <span className={styles.icon} data-kind={name}>
      <Icon size={size} strokeWidth={2.2} aria-hidden />
    </span>
  );
}
