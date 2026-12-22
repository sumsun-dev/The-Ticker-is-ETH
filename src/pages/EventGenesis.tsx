import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, PlayCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import usePageMeta from '../hooks/usePageMeta';
import SessionPhotos from '../components/events/SessionPhotos';
import JustifiedGallery from '../components/events/JustifiedGallery';
import Lightbox from '../components/events/Lightbox';
import { LT, T } from '../utils/lang';
import {
    GENESIS_BANNER,
    GENESIS_PHOTOS,
    GENESIS_SESSIONS,
    NETWORKING_SETS,
    sessionsOf,
    type GenesisSession,
    type Track,
} from '../data/ek1GenesisData';

const FLOORS: Track[] = ['2f', '3f', '4f'];

const formatClass = (f: string) =>
    [LT('대담'), LT('키노트'), LT('개회')].includes(f)
        ? 'text-eth-purple border-eth-purple/40'
        : f === LT('라운드테이블')
          ? 'text-amber-300 border-amber-300/40'
          : 'text-brand-accent border-brand-accent/40';

interface SessionRowProps {
    s: GenesisSession;
    onPhoto: (set: string, i: number) => void;
}

const SessionRow: React.FC<SessionRowProps> = ({ s, onPhoto }) => {
    const { t } = useTranslation('events');
    const photos = GENESIS_PHOTOS[s.id] ?? [];
    return (
        <li className="grid gap-1.5 border-b border-theme-border-secondary py-6 sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-5">
            <div className="pt-0.5 text-[13px] tabular-nums text-theme-text-muted">{s.time}</div>
            <div className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2 text-[11px] font-semibold tracking-wide ${formatClass(s.format)}`}>{s.format}</span>
                    {s.eck && <span className="rounded-full bg-brand-accent px-2 text-[11px] font-bold text-black">ECK</span>}
                </div>
                <h3 className="text-[17px] font-semibold leading-snug text-theme-text">{s.title}</h3>
                {s.titleEn && <div className="mt-0.5 text-[13px] text-theme-text-muted">{s.titleEn}</div>}
                <div className="mt-1.5 text-[13px] text-theme-text-secondary">{s.speakers}</div>
                {s.summary && <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-theme-text-secondary">{s.summary}</p>}
                {s.track !== '4f' && (
                    <p className="mt-3 inline-block rounded-full border border-theme-border-secondary px-3 py-1 text-[12.5px] text-theme-text-muted">{t('genesis.contentPending')}</p>
                )}
                {photos.length > 0 && (
                    <div className="mt-3.5">
                        <SessionPhotos set={s.id} photos={photos} onOpen={onPhoto} />
                    </div>
                )}
            </div>
        </li>
    );
};

const EventGenesis: React.FC = () => {
    const { t } = useTranslation('events');
    usePageMeta({ title: 'Ethereum Korea One · Genesis', description: t('genesis.metaDescription'), image: GENESIS_BANNER.replace('.webp', '.jpg') });

    const [floor, setFloor] = useState<Track>('2f');
    const [lightbox, setLightbox] = useState<{ set: string; index: number } | null>(null);

    const openPhoto = useCallback((set: string, index: number) => setLightbox({ set, index }), []);
    const closeLightbox = useCallback(() => setLightbox(null), []);

    const titleOf = (set: string) =>
        (NETWORKING_SETS as readonly string[]).includes(set) ? t(`genesis.net.${set}`) : (GENESIS_SESSIONS.find((s) => s.id === set)?.title ?? '');

    const list = sessionsOf(floor);

    return (
        <div className="min-h-screen pt-20 pb-20">
            <header className="border-b border-theme-border-secondary">
                <img src={GENESIS_BANNER} alt={t('genesis.bannerAlt')} fetchPriority="high" decoding="async" className="block h-auto w-full" />
                <div className="container mx-auto max-w-5xl px-6 pt-7 pb-8">
                    <Link to="/events" className="mb-5 inline-flex items-center gap-1.5 text-sm text-theme-text-muted hover:text-theme-text">
                        <ArrowLeft size={14} /> {T('행사', 'Events')}
                    </Link>
                    <div className="text-xs font-semibold uppercase tracking-widest text-brand-accent">Ethereum Korea One</div>
                    <h1 className="mt-2 text-4xl font-bold tracking-tight text-theme-text sm:text-6xl">Genesis</h1>
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm tabular-nums text-theme-text-secondary">
                        <span>2026.09.29</span>
                        <span>{t('genesis.day2Venue')}</span>
                    </div>
                </div>
            </header>

            <div className="container mx-auto max-w-5xl px-6">
                <section className="grid gap-8 py-11 md:grid-cols-[1.3fr_1fr] md:gap-10">
                    <p className="text-base leading-relaxed text-theme-text-secondary">{t('genesis.intro')}</p>
                    <div className="grid grid-cols-2 self-start overflow-hidden rounded-2xl border border-theme-border-secondary bg-theme-border-secondary gap-px">
                        <div className="bg-brand-surface px-4 py-4">
                            <b className="block text-3xl font-bold tabular-nums text-theme-text">16</b>
                            <span className="text-xs text-theme-text-muted">{t('genesis.statSessions')}</span>
                        </div>
                        <div className="bg-brand-surface px-4 py-4">
                            <b className="block text-3xl font-bold tabular-nums text-theme-text">4</b>
                            <span className="text-xs text-theme-text-muted">{t('genesis.statRoundtables')}</span>
                        </div>
                    </div>
                </section>

                <section className="pt-6" aria-labelledby="genesis-program">
                    <div className="mb-5 flex items-center gap-4">
                        <h2 id="genesis-program" className="whitespace-nowrap text-[22px] font-bold text-theme-text">
                            {t('genesis.program')}
                        </h2>
                        <div className="h-px flex-1 bg-white/10" />
                    </div>
                    <p className="mb-4 text-sm text-theme-text-muted">{t('genesis.day2Note')}</p>
                    <div className="mb-4 flex flex-wrap gap-1.5">
                        {FLOORS.map((f) => (
                            <button
                                key={f}
                                type="button"
                                aria-pressed={floor === f}
                                onClick={() => setFloor(f)}
                                className={`rounded-full border px-3 py-1.5 text-[13px] ${floor === f ? 'border-white bg-white font-semibold text-black' : 'border-theme-border-secondary bg-brand-surface text-theme-text-secondary'}`}
                            >
                                {t(`genesis.floor.${f}`)}
                            </button>
                        ))}
                    </div>
                    <ol className="border-t border-theme-border-secondary">
                        {list.map((s) => (
                            <SessionRow key={s.id} s={s} onPhoto={openPhoto} />
                        ))}
                    </ol>
                </section>

                <section className="pt-16" aria-labelledby="genesis-gallery">
                    <div className="mb-5 flex items-center gap-4">
                        <h2 id="genesis-gallery" className="whitespace-nowrap text-[22px] font-bold text-theme-text">
                            {t('genesis.gallery')}
                        </h2>
                        <div className="h-px flex-1 bg-white/10" />
                    </div>
                    <div className="grid gap-6">
                        {NETWORKING_SETS.map((set) => (
                            <div key={set}>
                                <h3 className="mb-2 text-sm font-semibold text-theme-text-secondary">{t(`genesis.net.${set}`)}</h3>
                                <JustifiedGallery set={set} photos={GENESIS_PHOTOS[set] ?? []} rows={2} onOpen={openPhoto} />
                            </div>
                        ))}
                    </div>
                </section>

                <div className="mt-12 flex flex-wrap gap-2.5">
                    <a
                        href="https://one.ethereumkorea.io/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-theme-border px-5 py-2.5 text-sm font-semibold text-theme-text hover:bg-white/5"
                    >
                        <ExternalLink size={14} /> {t('genesis.officialSite')}
                    </a>
                    <Link
                        to="/contents?category=Video"
                        className="inline-flex items-center gap-1.5 rounded-full border border-theme-border px-5 py-2.5 text-sm font-semibold text-theme-text hover:bg-white/5"
                    >
                        <PlayCircle size={14} /> {t('genesis.watchVideos')}
                    </Link>
                    <Link to="/events" className="inline-flex items-center rounded-full border border-theme-border px-5 py-2.5 text-sm font-semibold text-theme-text hover:bg-white/5">
                        {t('genesis.otherEvents')}
                    </Link>
                </div>
            </div>

            {lightbox && (
                <Lightbox
                    title={titleOf(lightbox.set)}
                    set={lightbox.set}
                    photos={GENESIS_PHOTOS[lightbox.set] ?? []}
                    index={lightbox.index}
                    onIndex={(index) => setLightbox({ set: lightbox.set, index })}
                    onClose={closeLightbox}
                />
            )}
        </div>
    );
};

export default EventGenesis;
