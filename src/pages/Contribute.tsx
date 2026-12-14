import React, { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, Code2, Landmark, Linkedin, MessagesSquare, Monitor, Network, PenLine, Send, Sparkles, Globe, Twitter } from 'lucide-react';
import { Link } from 'react-router-dom';
import usePageMeta from '../hooks/usePageMeta';
import { T } from '../utils/lang';
import {
    TRACKS, CONFLICT_TYPES, toggleConflict, validateContributorForm, buildPayload,
    type ContributorFormState, type FormErrors, type Track, type ConflictType,
} from '../utils/contributorForm';

const trackInfo: Record<Track, { name: string }> = {
    telegram: { name: T('텔레그램 콘텐츠 작성', 'Telegram content') },
    research: { name: T('리서치 작성', 'Research writing') },
    dev: { name: T('개발', 'Development') },
    events: { name: T('이벤트 개최', 'Hosting events') },
    other: { name: T('기타', 'Other') },
};

const roles = [
    { icon: PenLine, t: T('콘텐츠 작성', 'Writing content'), d: T('리서치, 해설, 뉴스, 번역', 'Research, explainers, news, translation') },
    { icon: CalendarDays, t: T('이벤트 기획', 'Planning events'), d: T('밋업, 컨퍼런스, 스터디', 'Meetups, conferences, study groups') },
    { icon: Code2, t: T('개발', 'Development'), d: T('사이트와 커뮤니티 도구', 'The site and community tools') },
    { icon: Sparkles, t: T('그 밖의 기여', 'Other contributions'), d: T('디자인, 영상, 운영 등 무엇이든 제안', 'Design, video, operations, or any idea you propose') },
];

const conflictLabel: Record<ConflictType, string> = {
    none: T('해당 없음', 'None'),
    project: T('프로젝트, 재단, 회사에 소속되어 있음', 'I work for or belong to a project, foundation or company'),
    token: T('토큰이나 지분을 보유하고 있음', 'I hold tokens or equity'),
    investment: T('투자나 자문 관계가 있음', 'I have an investment or advisory relationship'),
    paid: T('유료 홍보나 KOL 계약이 있음', 'I have a paid promotion or KOL contract'),
    other: T('기타', 'Other'),
};

const benefits = [
    { icon: Landmark, c: 'text-eth-purple bg-eth-purple/15', t: T('ECK 트레저리 활용', 'Use of the ECK treasury'), d: T('하고 싶은 이니셔티브가 있으면 트레저리 지원을 제안할 수 있습니다. 지원 여부는 코어 팀 협의로 정합니다.', 'Propose treasury support for an initiative you want to run. The core team decides together with you.') },
    { icon: Network, c: 'text-social-telegram bg-social-telegram/15', t: T('이더리움 네트워크 연결', 'Ethereum network connections'), d: T('ECK가 함께해 온 재단, 프로젝트, 연구자, 커뮤니티와 연결됩니다.', 'Get connected with the foundations, projects, researchers and communities ECK works with.') },
    { icon: Globe, c: 'text-brand-accent bg-brand-accent/15', t: T('이더리움 코리아 기여', 'Contribute to Ethereum Korea'), d: T('그랜트 운영에 참여하고, 코어 팀과 협의해 다른 활동으로 넓힐 수 있습니다.', 'Help run grants and, with the core team, widen your role to other activities.') },
];

const channels = [
    { icon: Monitor, name: 'ethcollective.xyz', d: T('리서치, EIP 해설, 데일리 다이제스트', 'Research, EIP explainers, daily digests'), to: '/' },
    { icon: Send, name: T('텔레그램 채널 The Ticker is ETH', 'Telegram channel The Ticker is ETH'), d: T('매일 전하는 이더리움 소식', 'Ethereum news, every day'), href: 'https://t.me/thetickeriseth' },
    { icon: MessagesSquare, name: T('텔레그램 채팅방', 'Telegram chat'), d: T('커뮤니티 대화와 질문', 'Community talk and questions'), href: 'https://t.me/thetickerisethchat' },
    { icon: Twitter, name: 'X @TickerisETH_kr', d: T('소식과 스레드', 'News and threads'), href: 'https://x.com/TickerisETH_kr' },
    { icon: Linkedin, name: 'LinkedIn', d: 'The Ticker is ETH', href: 'https://linkedin.com/company/the-ticker-is-eth/' },
];

const principles = [
    { t: T('이해관계는 공개합니다', 'Disclose your interests'), d: T('소속, 토큰 보유, 투자와 자문, 유료 홍보는 지원서에 적고, 관련 주제를 쓸 때도 먼저 밝힙니다.', 'Put employment, token holdings, investments or advisory roles and paid promotion in your application, and state them first when writing on a related topic.') },
    { t: T('홍보성 글은 쓰지 않습니다', 'No promotional posts'), d: T('자기 프로젝트나 토큰을 알리기 위한 글은 받지 않습니다.', 'We do not accept posts meant to promote your own project or token.') },
    { t: T('콘텐츠는 수정되거나 삭제될 수 있습니다', 'Content may be edited or removed'), d: T('채널의 성격과 건전한 방향을 위해 코어 팀이 판단합니다.', 'The core team decides, to keep the channel true to its purpose and healthy.') },
];

const steps = [
    T('지원서를 제출합니다.', 'Submit your application.'),
    T('코어 팀이 검토합니다. 과제는 없습니다.', 'The core team reviews it. There is no assignment.'),
    T('과반수가 찬성하면 텔레그램으로 연락드립니다.', 'If a majority approves, we contact you on Telegram.'),
    T('텔레그램 채널에 자기소개를 올리고 시작합니다.', 'Post a self-introduction in the Telegram channel to start.'),
];

const MAX_IMG = 2 * 1024 * 1024;
type Img = 'image/jpeg' | 'image/png' | 'image/webp';

/** 브라우저에서 최대 512px 로 줄여 base64(접두사 없이)로 만든다 */
async function shrink(file: File): Promise<{ data: string; type: Img }> {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const type: Img = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    return { data: c.toDataURL(type, 0.85).split(',')[1], type };
}

const initial: ContributorFormState = {
    name: '', email: '', bio: '', role: '', sns: { x: '', telegram: '', github: '', website: '', linkedin: '' },
    interests: '', referrer: '', agreePublish: false, tracks: [], conflictTypes: [], conflictDetail: '', agreePolicy: false, agreePrivacy: false,
};

const input = 'w-full bg-theme-surface border border-theme-border rounded-xl px-4 py-3 text-theme-text placeholder:text-theme-text-muted focus:outline-none focus:border-brand-accent/60 focus-visible:ring-2 focus-visible:ring-brand-accent/40';
const h2 = 'text-2xl md:text-3xl font-bold text-theme-text mb-3';

const Field: React.FC<{ id: string; label: string; hint?: string; error?: string; children: React.ReactNode }> = ({ id, label, hint, error, children }) => (
    <div>
        <label htmlFor={id} className="block text-sm font-medium text-theme-text mb-2">{label}</label>
        {children}
        {hint && <p id={`${id}-hint`} className="text-xs text-theme-text-muted mt-1.5 break-keep">{hint}</p>}
        {error && <p id={`${id}-err`} role="alert" className="text-xs text-red-400 mt-1.5">{error}</p>}
    </div>
);

const emphasize = (text: string, key: string) => {
    const [a, ...rest] = text.split(key);
    return rest.length ? <>{a}<strong className="font-semibold text-theme-text">{key}</strong>{rest.join(key)}</> : text;
};

const Contribute: React.FC<{ apply?: boolean }> = ({ apply = false }) => {
    usePageMeta(apply ? {
        title: T('컨트리뷰터 지원서', 'Contributor application'),
        description: T('ECK 컨트리뷰터 지원서를 제출합니다.', 'Submit your ECK contributor application.'),
    } : {
        title: T('컨트리뷰터 지원하기', 'Become a contributor'),
        description: T('ECK와 함께 한국의 이더리움 커뮤니티를 만들어 갈 사람을 찾습니다.', 'We are looking for people to build Ethereum community in Korea together with ECK.'),
    });
    const [f, setF] = useState<ContributorFormState>(initial);
    const [errors, setErrors] = useState<FormErrors>({});
    const [file, setFile] = useState<File | null>(null);
    const [fileErr, setFileErr] = useState('');
    const [busy, setBusy] = useState(false);
    const [serverErr, setServerErr] = useState('');
    const [done, setDone] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);
    const hp = useRef<HTMLInputElement>(null);
    const set = <K extends keyof ContributorFormState>(k: K, v: ContributorFormState[K]) => setF((p) => ({ ...p, [k]: v }));
    const msg = (k: keyof FormErrors, text: string) => (errors[k] ? text : undefined);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setServerErr('');
        const errs = validateContributorForm(f);
        setErrors(errs);
        if (!file && !fileErr) setFileErr(T('프로필 이미지를 올려 주세요.', 'Please add a profile image.'));
        if (Object.keys(errs).length || fileErr || !file) {
            const first = Object.keys(errs)[0];
            document.getElementById(first ? `f-${first}` : 'f-image')?.focus();
            return;
        }
        setBusy(true);
        try {
            let image: Awaited<ReturnType<typeof shrink>> | undefined;
            if (file) {
                try {
                    image = await shrink(file);
                } catch {
                    setFileErr(T('이미지를 읽을 수 없습니다. 다른 파일을 골라 주세요.', 'Could not read this image. Please choose another file.'));
                    return;
                }
            }
            const payload = buildPayload(f, image);
            payload.website_hp = hp.current?.value ?? '';
            const res = await fetch('/api/contributors/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            const body = await res.json().catch(() => ({}));
            if (res.ok && body.success) setDone(true);
            else setServerErr(body.error || (res.status === 429 ? T('요청이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.', 'Too many requests. Please try again later.') : T('제출하지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'Could not submit. Please try again later.')));
        } catch {
            setServerErr(T('제출하지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.', 'Could not submit. Check your connection and try again.'));
        } finally {
            setBusy(false);
        }
    };

    const onFile = (file: File | undefined) => {
        setFile(null); setFileErr('');
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setFileErr(T('JPG, PNG, WebP 이미지만 올릴 수 있습니다.', 'Only JPG, PNG or WebP images are accepted.'));
        if (file.size > MAX_IMG) return setFileErr(T('이미지는 2MB 이하여야 합니다.', 'The image must be 2MB or smaller.'));
        setFile(file);
    };

    const hasErr = Object.keys(errors).length > 0;
    const check = 'h-4 w-4 mt-1 shrink-0 accent-[#8C9CF0]';

    const principlesSection = (
            <section className="mb-16" aria-labelledby="principles">
                <div className="rounded-3xl border border-brand-accent/40 bg-theme-surface p-6 md:p-8">
                    <h2 id="principles" className={h2}>{T('운영 원칙', 'Operating principles')}</h2>
                    <ol className="space-y-5 mt-5">
                        {principles.map((p, i) => (
                            <li key={p.t} className="flex gap-4">
                                <span className="shrink-0 w-7 h-7 rounded-full bg-brand-primary/30 text-brand-accent text-sm font-bold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
                                <div>
                                    <h3 className="font-semibold text-theme-text mb-1">{p.t}</h3>
                                    <p className="text-sm text-theme-text-secondary leading-relaxed">{p.d}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </div>
            </section>
    );

    return (
        <div className="min-h-screen bg-theme-bg overflow-x-clip">
            <div className="container mx-auto px-6 py-16 max-w-3xl break-keep">
                {apply ? (
                    <>
                        <Link to="/contribute" className="inline-flex items-center gap-1.5 text-sm text-brand-accent hover:underline mb-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded">
                            <ArrowLeft size={16} aria-hidden="true" />{T('컨트리뷰터 안내로 돌아가기', 'Back to the contributor guide')}
                        </Link>
                        <h1 className="text-3xl md:text-4xl font-bold mb-12 text-theme-text">{T('컨트리뷰터 지원서', 'Contributor application')}</h1>
                        {principlesSection}
                    </>
                ) : (
                    <>
                        <div className="relative">
                        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-16 h-80">
                            <div className="absolute top-0 left-1/4 w-64 h-64 bg-brand-primary/10 rounded-full blur-[100px]" />
                            <div className="absolute top-10 right-1/4 w-64 h-64 bg-eth-purple/10 rounded-full blur-[100px]" />
                        </div>
                        <header className="relative text-center mb-20">
                            <div className="inline-block px-4 py-1.5 rounded-full border border-theme-border bg-theme-surface text-sm font-medium text-brand-primary mb-4">ECK</div>
                            <h1 className="text-4xl md:text-5xl font-bold mb-6 bg-clip-text text-transparent bg-gradient-to-r from-white to-brand-accent">{T('컨트리뷰터 지원하기', 'Become a contributor')}</h1>
                            <p className="text-theme-text-muted text-lg leading-relaxed">{T('ECK와 함께 한국의 이더리움 커뮤니티를 만들어 갈 사람을 찾습니다.', 'We are looking for people to build Ethereum community in Korea together with ECK.')}</p>
                        </header>
                        </div>

                        <section className="mb-16" aria-labelledby="team">
                            <h2 id="team" className={h2}>{T('ECK는 어떤 팀인가요', 'What kind of team is ECK')}</h2>
                            <div className="space-y-4 text-theme-text-secondary leading-relaxed">
                                <p>{T('ECK는 비영리 팀입니다. 특정 회사나 프로젝트가 아니라 한국 이더리움 커뮤니티 전체를 위한 공공재를 만듭니다.', 'ECK is a nonprofit team. We build public goods for the whole Ethereum community in Korea, not for one company or project.')}</p>
                                <p>{emphasize(T('우리는 한국에도 지속가능한 공공재 형태의 이더리움 커뮤니티가 자리 잡기를 바랍니다. 여러 기여자가 할 수 있는 만큼 보태고, 결과물은 누구나 쓸 수 있게 쌓이며, 사람이 바뀌어도 이어지는 커뮤니티입니다.', 'We hope a sustainable, public-goods Ethereum community in Korea too takes root: many contributors add what they can, the results pile up for anyone to use, and it carries on as people change.'), T('한국에도 지속가능한 공공재 형태의 이더리움 커뮤니티', 'a sustainable, public-goods Ethereum community in Korea too'))}</p>
                                <p className="border-l-2 border-brand-accent pl-4">{T('그래서 한 팀의 목소리보다 많은 기여자가 함께 움직이는 채널을 지향합니다.', 'So we aim for a channel where many contributors move together, not the voice of one team.')}</p>
                            </div>
                        </section>

                        <section className="mb-16" aria-labelledby="who">
                            <h2 id="who" className={h2}>{T('컨트리뷰터는 누구이고 무엇을 하나요', 'Who contributors are and what they do')}</h2>
                            <p className="text-theme-text-secondary leading-relaxed mb-6">{T('정해진 분야의 담당자가 아니라, ECK 활동에 시간과 역량을 보태는 사람입니다.', 'Not the owner of a fixed area, but someone who adds their time and skills to ECK\'s work.')}</p>
                            <ul className="grid sm:grid-cols-2 gap-3">
                                {roles.map((r) => (
                                    <li key={r.t} className="bg-theme-surface border border-theme-border rounded-2xl p-5 hover:border-brand-primary/40 transition-colors">
                                        <span className="w-10 h-10 rounded-xl bg-brand-primary/15 text-brand-accent flex items-center justify-center mb-3" aria-hidden="true"><r.icon size={20} /></span>
                                        <h3 className="font-semibold text-theme-text mb-1">{r.t}</h3>
                                        <p className="text-sm text-theme-text-muted leading-relaxed">{r.d}</p>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        <section className="mb-16" aria-labelledby="channels">
                            <h2 id="channels" className={h2}>{T('ECK가 운영하는 채널', 'Channels ECK runs')}</h2>
                            <p className="text-theme-text-secondary leading-relaxed mb-6">{T('컨트리뷰터의 기여는 이 채널들을 통해 커뮤니티에 전해집니다.', 'Contributions reach the community through these channels.')}</p>
                            <ul className="grid sm:grid-cols-2 gap-3">
                                {channels.map((c) => {
                                    const inner = (
                                        <>
                                            <span className="w-9 h-9 shrink-0 rounded-xl bg-brand-primary/15 text-brand-accent flex items-center justify-center" aria-hidden="true"><c.icon size={18} /></span>
                                            <span><span className="block font-semibold text-theme-text text-sm">{c.name}</span><span className="block text-xs text-theme-text-muted mt-0.5">{c.d}</span></span>
                                        </>
                                    );
                                    return (
                                        <li key={c.name}>
                                            {c.to
                                                ? <Link to={c.to} className="flex items-start gap-3 h-full bg-theme-surface border border-theme-border rounded-2xl p-4 hover:border-brand-primary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">{inner}</Link>
                                                : <a href={c.href} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 h-full bg-theme-surface border border-theme-border rounded-2xl p-4 hover:border-brand-primary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">{inner}</a>}
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>

                        <section className="mb-16" aria-labelledby="benefits">
                            <h2 id="benefits" className={h2}>{T('ECK 컨트리뷰터로 얻을 수 있는 것', 'What you get as an ECK contributor')}</h2>
                            <ul className="space-y-3 mt-6">
                                {benefits.map((b) => (
                                    <li key={b.t} className="flex gap-4 bg-theme-surface border border-theme-border rounded-2xl p-5 hover:border-brand-primary/40 transition-colors">
                                        <span className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${b.c}`} aria-hidden="true"><b.icon size={20} /></span>
                                        <div>
                                            <h3 className="font-semibold text-theme-text mb-1">{b.t}</h3>
                                            <p className="text-sm text-theme-text-muted leading-relaxed">{b.d}</p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        {principlesSection}

                        <section className="mb-16" aria-labelledby="process">
                            <h2 id="process" className={h2}>{T('진행 절차', 'How it works')}</h2>
                            <ol className="mt-5">
                                {steps.map((s, i) => (
                                    <li key={s} className="relative flex items-start gap-4 pb-6 last:pb-0 text-theme-text-secondary">
                                        {i < steps.length - 1 && <span className="absolute left-3.5 top-7 bottom-0 w-px bg-brand-primary/40" aria-hidden="true" />}
                                        <span className="relative shrink-0 w-7 h-7 rounded-full bg-gradient-to-br from-brand-primary to-brand-accent text-white text-sm font-bold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
                                        <span className="pt-0.5">{s}</span>
                                    </li>
                                ))}
                            </ol>
                        </section>

                        <div className="rounded-3xl border border-theme-border-secondary bg-gradient-to-br from-brand-primary/10 to-transparent p-8 text-center">
                            <Link to="/contribute/apply" className="group inline-flex items-center gap-2 px-7 py-3 rounded-full bg-gradient-to-r from-brand-primary to-brand-accent text-white font-medium text-sm hover:shadow-lg hover:shadow-brand-primary/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">{T('지원하기', 'Apply')}<ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" aria-hidden="true" /></Link>
                        </div>
                    </>
                )}

                {apply && (
                <section aria-labelledby="apply">
                    <h2 id="apply" className={h2}>{T('지원서', 'Application')}</h2>
                    {done ? (
                        <div role="status" className="rounded-2xl border border-brand-accent/40 bg-theme-surface p-6 mt-4">
                            <h3 className="font-semibold text-theme-text mb-2">{T('지원서를 받았습니다', 'We received your application')}</h3>
                            <p className="text-theme-text-secondary leading-relaxed">{T('코어 팀이 검토한 뒤 과반수가 찬성하면 남겨 주신 텔레그램으로 연락드립니다. 지원해 주셔서 감사합니다.', 'After the core team reviews it, if a majority approves we will contact you on the Telegram you gave. Thank you for applying.')}</p>
                        </div>
                    ) : (
                        <form onSubmit={submit} noValidate className="space-y-6 mt-6">
                            <p className="text-sm text-theme-text-muted">{T('별표(*)는 필수 항목입니다.', 'Fields marked * are required.')}</p>
                            <Field id="f-name" label={T('이름 또는 활동명 *', 'Name or handle *')} error={msg('name', T('1자 이상 50자 이하로 적어 주세요.', 'Enter 1 to 50 characters.'))}>
                                <input id="f-name" className={input} maxLength={50} value={f.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!errors.name} aria-describedby={errors.name ? 'f-name-err' : undefined} autoComplete="name" />
                            </Field>
                            <Field id="f-telegram" label={T('텔레그램 핸들 *', 'Telegram handle *')} hint={T('선발 결과를 이 텔레그램으로 알려 드립니다.', 'We will tell you the result on this Telegram.')} error={msg('telegram', T('텔레그램 핸들을 5자 이상 32자 이하 영문, 숫자, 밑줄로 적어 주세요.', 'Enter a Telegram handle: 5 to 32 letters, digits or underscores.'))}>
                                <input id="f-telegram" className={input} maxLength={200} placeholder="@handle" value={f.sns.telegram} onChange={(e) => set('sns', { ...f.sns, telegram: e.target.value })} aria-invalid={!!errors.telegram} aria-describedby={`f-telegram-hint${errors.telegram ? ' f-telegram-err' : ''}`} autoComplete="off" />
                            </Field>
                            <Field id="f-x" label={T('X(트위터) 핸들 (선택)', 'X (Twitter) handle (optional)')} error={msg('x', T('X 핸들을 15자 이하 영문, 숫자, 밑줄로 적어 주세요.', 'Enter an X handle: up to 15 letters, digits or underscores.'))}>
                                <input id="f-x" className={input} maxLength={200} placeholder="@handle" value={f.sns.x} onChange={(e) => set('sns', { ...f.sns, x: e.target.value })} aria-invalid={!!errors.x} aria-describedby={errors.x ? 'f-x-err' : undefined} autoComplete="off" />
                            </Field>
                            <Field id="f-email" label={T('이메일 (선택)', 'Email (optional)')} error={msg('email', T('이메일 형식을 확인해 주세요.', 'Check the email format.'))}>
                                <input id="f-email" type="email" className={input} maxLength={254} value={f.email} onChange={(e) => set('email', e.target.value)} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'f-email-err' : undefined} autoComplete="email" />
                            </Field>
                            <Field id="f-image" label={T('프로필 이미지 *', 'Profile image *')} hint={T('JPG, PNG, WebP, 2MB 이하. 브라우저에서 최대 512px 로 줄여 보냅니다.', 'JPG, PNG or WebP, up to 2MB. Resized in your browser to at most 512px before sending.')} error={fileErr || undefined}>
                                <input id="f-image" type="file" aria-invalid={!!fileErr} aria-describedby={`f-image-hint${fileErr ? ' f-image-err' : ''}`} accept="image/jpeg,image/png,image/webp" onChange={(e) => onFile(e.target.files?.[0])} className="block w-full text-sm text-theme-text-secondary file:mr-4 file:rounded-full file:border-0 file:bg-theme-surface-hover file:px-4 file:py-2 file:text-theme-text" />
                            </Field>
                            <Field id="f-bio" label={T('소개 *', 'About you *')} hint={`${f.bio.trim().length}/1000 · ${T('20자 이상', 'at least 20 characters')}`} error={msg('bio', T('20자 이상 1000자 이하로 적어 주세요.', 'Enter 20 to 1000 characters.'))}>
                                <textarea id="f-bio" rows={5} className={input} maxLength={1000} value={f.bio} onChange={(e) => set('bio', e.target.value)} aria-invalid={!!errors.bio} aria-describedby={`f-bio-hint${errors.bio ? ' f-bio-err' : ''}`} />
                            </Field>
                            <Field id="f-role" label={T('현재 역할이나 소속 (선택)', 'Current role or affiliation (optional)')} error={msg('role', T('200자 이하로 적어 주세요.', 'Keep it within 200 characters.'))}>
                                <input id="f-role" className={input} maxLength={200} value={f.role} onChange={(e) => set('role', e.target.value)} />
                            </Field>
                            <fieldset>
                                <legend className="text-sm font-medium text-theme-text mb-2">{T('그 밖의 링크 (선택)', 'Other links (optional)')}</legend>
                                <div className="grid sm:grid-cols-2 gap-3">
                                    {(['github', 'website', 'linkedin'] as const).map((k) => {
                                        const label = k === 'github' ? 'GitHub' : k === 'linkedin' ? 'LinkedIn' : T('웹사이트', 'Website');
                                        return (
                                        <input key={k} id={k === 'linkedin' ? 'f-linkedin' : undefined} aria-label={label} placeholder={k === 'github' ? T('GitHub 핸들 (예: hong-dev)', 'GitHub handle (e.g. hong-dev)') : k === 'website' ? T('웹사이트 (https://...)', 'Website (https://...)') : label} aria-invalid={k === 'github' ? !!errors.github : undefined} className={input} maxLength={200} value={f.sns[k]} onChange={(e) => set('sns', { ...f.sns, [k]: e.target.value })} />
                                        );
                                    })}
                                </div>
                                {errors.github && <p role="alert" className="text-xs text-red-400 mt-1.5">{T('GitHub 는 핸들(예: hong-dev)이나 github.com/핸들 주소만 가능합니다.', 'GitHub must be a handle (e.g. hong-dev) or a github.com/handle address.')}</p>}
                            </fieldset>
                            <Field id="f-interests" label={T('관심사 *', 'Interests *')} error={msg('interests', T('1자 이상 500자 이하로 적어 주세요.', 'Enter 1 to 500 characters.'))}>
                                <textarea id="f-interests" rows={3} className={input} maxLength={500} value={f.interests} onChange={(e) => set('interests', e.target.value)} aria-invalid={!!errors.interests} />
                            </Field>
                            <Field id="f-referrer" label={T('추천인 (선택)', 'Referrer (optional)')} hint={T('ECK 코어 팀이나 컨트리뷰터 가운데 추천해 준 분이 있으면 이름이나 텔레그램 핸들을 적어 주세요.', 'If a core team member or contributor recommended you, enter their name or Telegram handle.')} error={msg('referrer', T('한 줄, 100자 이하로 적어 주세요.', 'Keep it to one line, within 100 characters.'))}>
                                <input id="f-referrer" className={input} maxLength={100} value={f.referrer} onChange={(e) => set('referrer', e.target.value)} aria-invalid={!!errors.referrer} aria-describedby={`f-referrer-hint${errors.referrer ? ' f-referrer-err' : ''}`} />
                            </Field>
                            <fieldset>
                                <legend className="text-sm font-medium text-theme-text mb-3">{T('하고 싶은 활동 * (하나 이상)', 'Tracks you want to join * (at least one)')}</legend>
                                <div className="grid sm:grid-cols-2 gap-2">
                                    {TRACKS.map((k, i) => (
                                        <label key={k} className="flex items-start gap-3 text-sm text-theme-text-secondary">
                                            <input id={i === 0 ? 'f-tracks' : undefined} type="checkbox" className={check} checked={f.tracks.includes(k)} onChange={() => set('tracks', f.tracks.includes(k) ? f.tracks.filter((x) => x !== k) : [...f.tracks, k])} />
                                            {trackInfo[k].name}
                                        </label>
                                    ))}
                                </div>
                                {errors.tracks && <p role="alert" className="text-xs text-red-400 mt-1.5">{T('하나 이상 골라 주세요.', 'Choose at least one.')}</p>}
                            </fieldset>
                            <fieldset>
                                <legend className="text-sm font-medium text-theme-text mb-1">{T('이해관계 *', 'Conflicts of interest *')}</legend>
                                <p className="text-xs text-theme-text-muted mb-3">{T('이더리움 관련 이해관계를 모두 골라 주세요. 「해당 없음」은 다른 항목과 함께 고를 수 없습니다.', 'Select every Ethereum-related interest you have. "None" cannot be combined with other options.')}</p>
                                <div className="space-y-2">
                                    {CONFLICT_TYPES.map((k, i) => (
                                        <label key={k} className="flex items-start gap-3 text-sm text-theme-text-secondary">
                                            <input id={i === 0 ? 'f-conflictTypes' : undefined} type="checkbox" className={check} checked={f.conflictTypes.includes(k)} onChange={() => set('conflictTypes', toggleConflict(f.conflictTypes, k))} />
                                            {conflictLabel[k]}
                                        </label>
                                    ))}
                                </div>
                                {errors.conflictTypes && <p role="alert" className="text-xs text-red-400 mt-1.5">{T('이해관계를 골라 주세요.', 'Select your conflicts of interest.')}</p>}
                                {f.conflictTypes.length > 0 && !f.conflictTypes.includes('none') && (
                                    <div className="mt-4">
                                        <Field id="f-conflictDetail" label={T('이해관계 내용 *', 'Details *')} hint={T('어떤 프로젝트, 토큰, 관계인지 구체적으로 적어 주세요.', 'Say which project, token or relationship.')} error={msg('conflictDetail', T('내용을 적어 주세요.', 'Please describe it.'))}>
                                            <textarea id="f-conflictDetail" rows={3} className={input} maxLength={1000} value={f.conflictDetail} onChange={(e) => set('conflictDetail', e.target.value)} aria-invalid={!!errors.conflictDetail} />
                                        </Field>
                                    </div>
                                )}
                            </fieldset>

                            {/* 허니팟: 사람에게는 보이지 않는다 */}
                            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                                <input ref={hp} type="text" name="website_hp" tabIndex={-1} autoComplete="off" />
                            </div>

                            <div className="space-y-4 pt-2">
                                <label className="flex items-start gap-3 text-sm text-theme-text-secondary">
                                    <input id="f-agreePolicy" type="checkbox" className={check} checked={f.agreePolicy} onChange={(e) => set('agreePolicy', e.target.checked)} aria-invalid={!!errors.agreePolicy} />
                                    <span>{T('위 운영 원칙(이해관계 공개, 홍보성 글 금지, 코어팀 판단에 따른 콘텐츠 수정과 삭제)에 동의합니다. *', 'I agree to the operating principles above (disclosure of interests, no promotional posts, edits and removal at the core team\'s discretion). *')}</span>
                                </label>
                                {errors.agreePolicy && <p role="alert" className="text-xs text-red-400">{T('운영 원칙에 동의해야 지원할 수 있습니다.', 'You must agree to the principles to apply.')}</p>}
                                <label className="flex items-start gap-3 text-sm text-theme-text-secondary">
                                    <input id="f-agreePublish" type="checkbox" className={check} checked={f.agreePublish} onChange={(e) => set('agreePublish', e.target.checked)} aria-invalid={!!errors.agreePublish} />
                                    <span>{T('선발되면 이름, 프로필 사진, 소개, 현재 역할, X, GitHub, LinkedIn, 웹사이트가 ECK 팀 페이지에 공개되는 데 동의합니다. 텔레그램 핸들과 이메일은 공개하지 않습니다. *', 'If selected, I agree that my name, profile photo, bio, current role, X, GitHub, LinkedIn and website will be shown on the ECK team page. My Telegram handle and email will not be made public. *')}</span>
                                </label>
                                {errors.agreePublish && <p role="alert" className="text-xs text-red-400">{T('팀 페이지 공개에 동의해야 지원할 수 있습니다.', 'You must agree to the team page listing to apply.')}</p>}
                                <div>
                                    <label className="flex items-start gap-3 text-sm text-theme-text-secondary">
                                        <input id="f-agreePrivacy" type="checkbox" className={check} checked={f.agreePrivacy} onChange={(e) => set('agreePrivacy', e.target.checked)} aria-invalid={!!errors.agreePrivacy} />
                                        <span>{T('개인정보 수집과 이용에 동의합니다. *', 'I agree to the collection and use of my personal information. *')}</span>
                                    </label>
                                    <button type="button" onClick={() => setShowPrivacy(!showPrivacy)} aria-expanded={showPrivacy} aria-controls="privacy-box" className="ml-7 mt-2 inline-flex items-center gap-1 text-xs text-brand-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent rounded">
                                        {T('개인정보 안내 보기', 'Privacy notice')}
                                        <ChevronDown size={12} aria-hidden="true" className={showPrivacy ? 'rotate-180' : ''} />
                                    </button>
                                    {showPrivacy && (
                                        <dl id="privacy-box" className="ml-7 mt-3 rounded-xl border border-theme-border bg-theme-surface p-4 text-xs text-theme-text-secondary leading-relaxed space-y-2">
                                            <div><dt className="font-semibold text-theme-text inline">{T('수집 항목: ', 'Collected: ')}</dt><dd className="inline">{T('이름, 텔레그램, X, 이메일, 프로필 사진, 소개, 역할과 소속, 링크, 관심사, 추천인, 이해관계', 'name, Telegram, X, email, profile photo, bio, role and affiliation, links, interests, referrer, conflicts of interest')}</dd></div>
                                            <div><dt className="font-semibold text-theme-text inline">{T('공개 항목: ', 'Made public: ')}</dt><dd className="inline">{T('선발된 경우 이름, 프로필 사진, 소개, 역할, X, GitHub, LinkedIn, 웹사이트를 팀 페이지에 공개합니다.', 'if you are selected, your name, profile photo, bio, role, X, GitHub, LinkedIn and website are shown on the team page.')}</dd></div>
                                            <div><dt className="font-semibold text-theme-text inline">{T('이용 목적: ', 'Purpose: ')}</dt><dd className="inline">{T('컨트리뷰터 선발과 연락', 'selecting contributors and contacting you')}</dd></div>
                                            <div><dt className="font-semibold text-theme-text inline">{T('보관 기간: ', 'Retention: ')}</dt><dd className="inline">{T('선발되지 않은 경우 결과를 안내한 뒤 1년간 보관하고, 선발된 경우 활동 기록으로 보관합니다. 요청하시면 언제든 삭제합니다.', 'if you are not selected, kept for one year after we tell you the result; if you are selected, kept as a record of your activity. Deleted any time on request.')}</dd></div>
                                            <div><dt className="font-semibold text-theme-text inline">{T('동의 거부 권리: ', 'Right to refuse: ')}</dt><dd className="inline">{T('동의하지 않을 수 있으며, 그 경우 지원할 수 없습니다.', 'you may decline, in which case you cannot apply.')}</dd></div>
                                        </dl>
                                    )}
                                    {errors.agreePrivacy && <p role="alert" className="text-xs text-red-400 mt-2">{T('개인정보 수집과 이용에 동의해야 지원할 수 있습니다.', 'You must agree to the collection of personal information to apply.')}</p>}
                                </div>
                            </div>

                            {(hasErr || serverErr) && <p role="alert" className="text-sm text-red-400">{serverErr || T('표시된 항목을 확인해 주세요.', 'Please check the highlighted fields.')}</p>}
                            <button type="submit" disabled={busy} className="inline-flex items-center justify-center px-8 py-3 rounded-full bg-gradient-to-r from-brand-primary to-brand-accent text-white font-medium text-sm disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent">
                                {busy ? T('제출 중...', 'Submitting...') : T('지원서 제출', 'Submit application')}
                            </button>
                        </form>
                    )}
                </section>
                )}
            </div>
        </div>
    );
};

export default Contribute;
