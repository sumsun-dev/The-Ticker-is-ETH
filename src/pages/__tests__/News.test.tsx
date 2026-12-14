import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import News from '../News';
import { renderWithProviders } from '../../test/helpers/render';

vi.mock('../../data/ethNewsData', async () => {
  const actual = await vi.importActual<typeof import('../../data/ethNewsData')>('../../data/ethNewsData');
  const full = [
      {
        date: '2026-08-25',
        title: '설전 감지 첫날의 다이제스트',
        intro: '오늘의 에디터 노트입니다.',
        coverImage: '/assets/digests/2026-08-25.png',
        coverWebp: '/assets/digests/2026-08-25.webp',
        sections: [
          {
            heading: '프로토콜 · 리서치',
            items: [
              {
                title: 'EIP-8390 다이제스트 항목',
                summary: '한국어 요약 세 문장.',
                why: '라이트 클라이언트 로드맵의 방향 전환 신호입니다.',
                url: 'https://ethereum-magicians.org/t/eip-8390',
                sources: ['https://ethereum-magicians.org/t/eip-8390', 'https://x.com/a/status/2', 'https://x.com/b/status/3'],
                source: 'Eth Magicians',
                date: '2026-08-24',
              },
            ],
          },
          {
            heading: '오늘의 논쟁 · 담론',
            items: [
              {
                title: 'ePBS를 둘러싼 공방',
                summary: '참여자별 입장 정리.',
                why: '글램스터담 포크의 핵심 쟁점입니다.',
                url: 'https://x.com/ryanberckmans/status/1',
                source: '@ryanberckmans',
                date: '2026-08-24',
              },
            ],
          },
        ],
      },
      {
        date: '2026-08-24',
        title: '싱크 커미티 제거 제안 등장',
        intro: '지난 호 인트로.',
        coverImage: '/assets/digests/2026-08-24.png',
        sections: [
          {
            heading: '프로토콜 · 리서치',
            items: [
              {
                title: '지난 호 항목',
                summary: '요약.',
                url: 'https://example.com/a',
                source: 'ethresear.ch',
                date: '2026-08-23',
              },
            ],
          },
        ],
      },
  ];
  return {
    ...actual,
    loadEthDigests: vi.fn().mockResolvedValue(full),
    // 빌드 때 만드는 목록판처럼 지난 호는 본문(sections)을 비운다
    loadEthDigestList: vi.fn().mockResolvedValue(full.map((d, i) => (i === 0 ? d : { ...d, sections: [] }))),
  };
});

describe('News', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should show only the active section and switch via tabs', async () => {
    renderWithProviders(<News />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: '설전 감지 첫날의 다이제스트' })).toBeInTheDocument();
    });
    // 기본: 첫 번째 구분만 표시
    expect(screen.getByText('EIP-8390 다이제스트 항목')).toBeInTheDocument();
    expect(screen.getByText('라이트 클라이언트 로드맵의 방향 전환 신호입니다.')).toBeInTheDocument();
    expect(screen.queryByText('ePBS를 둘러싼 공방')).not.toBeInTheDocument();

    // 논쟁 탭 전환
    fireEvent.click(screen.getByRole('tab', { name: /오늘의 논쟁 · 담론/ }));
    expect(screen.getByText('ePBS를 둘러싼 공방')).toBeInTheDocument();
    expect(screen.queryByText('EIP-8390 다이제스트 항목')).not.toBeInTheDocument();

    // 화면은 가벼운 WebP 를 받는다 (PNG 는 공유 미리보기·텔레그램용)
    expect(screen.getByRole('img', { name: '설전 감지 첫날의 다이제스트' })).toHaveAttribute(
      'src',
      '/assets/digests/2026-08-25.webp',
    );
  });

  it('should fall back to the PNG cover when a digest has no WebP', async () => {
    renderWithProviders(<News />, { route: '/news?date=2026-08-24' });
    await waitFor(() => {
      expect(screen.getByRole('img', { name: '싱크 커미티 제거 제안 등장' })).toHaveAttribute(
        'src',
        '/assets/digests/2026-08-24.png',
      );
    });
  });

  it('should switch digest via the archive grid', async () => {
    renderWithProviders(<News />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: '설전 감지 첫날의 다이제스트' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole('button', { name: /싱크 커미티 제거 제안 등장/ })[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: '싱크 커미티 제거 제안 등장' })).toBeInTheDocument();
    });
    expect(screen.getByText('지난 호 인트로.')).toBeInTheDocument();
  });

  it('should load a specific digest from the date query param', async () => {
    renderWithProviders(<News />, { route: '/news?date=2026-08-24' });

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: '싱크 커미티 제거 제안 등장' })).toBeInTheDocument();
    });
  });

  it('should show extra source links only when an item has two or more sources', async () => {
    renderWithProviders(<News />);
    await waitFor(() => {
      expect(screen.getByText('EIP-8390 다이제스트 항목')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: '원문 2' })).toHaveAttribute('href', 'https://x.com/a/status/2');
    expect(screen.getByRole('link', { name: '원문 2' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: '원문 3' })).toHaveAttribute('href', 'https://x.com/b/status/3');
    expect(screen.getAllByRole('link', { name: /원문 보기/ })).toHaveLength(1);

    // sources 없는 항목에는 추가 링크가 없다
    fireEvent.click(screen.getByRole('tab', { name: /오늘의 논쟁 · 담론/ }));
    expect(screen.queryByRole('link', { name: /원문 \d/ })).not.toBeInTheDocument();
  });
});
