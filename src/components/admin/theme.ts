/** 성과 대시보드 채널 색과 숫자 표기. 밝은 관리자 화면에서 읽히는 채도로 맞춘다 */
export const CHANNEL = {
  site: { label: '홈페이지', color: '#7357D6' },
  telegram: { label: '텔레그램', color: '#2481CC' },
  linkedin: { label: '링크드인', color: '#C27C0E' },
  overall: { label: '전체', color: '#52525B' },
} as const;
export type ChannelKey = keyof typeof CHANNEL;

/** 관리자 남색(로고 워드마크 색). 리터럴은 여기에만 둔다 */
export const NAVY = '#10163A';
/** Tailwind 는 클래스를 글자 그대로 찾으므로 남색 클래스도 이 한 곳에서 완성형으로 둔다 */
export const NAVY_CLS = { bg: 'bg-[#10163A]', text: 'text-[#10163A]', badge: 'bg-[#10163A]/10 text-[#10163A]' } as const;

export const n = (x: number) => x.toLocaleString('en-US');
