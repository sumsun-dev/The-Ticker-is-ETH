import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Loader2, X } from 'lucide-react';
import { teamAvatars } from '../data/teamAvatars';
import usePageMeta from '../hooks/usePageMeta';
import AdminShell, { AdminLogin } from '../components/admin/AdminShell';
import { btnCls, btnOnCls, inputCls, LoadError, PageHeader, Toast, type ToastMsg } from '../components/admin/ui';
import { NAVY_CLS } from '../components/admin/theme';
import { adminFetch, AuthError, loginCheck } from '../components/admin/adminApi';

type Status = 'new' | 'reviewing' | 'accepted' | 'declined';
interface Application {
    id: string;
    status: Status;
    createdAt: string;
    decidedAt?: string;
    name: string;
    email?: string;
    bio: string;
    role: string;
    sns: Record<string, string | undefined>;
    interests: string;
    referrer?: string;
    tracks: string[];
    conflicts: { types: string[]; detail: string };
    hasImage: boolean;
}

const STATUS_CLS: Record<Status, string> = {
    new: NAVY_CLS.badge,
    reviewing: 'bg-amber-100 text-amber-900',
    accepted: 'bg-green-100 text-green-800',
    declined: 'bg-zinc-200 text-zinc-700',
};
/** 결과를 알리는 DM 이 나가는 상태는 누르면 한 번 더 묻는다 */
const NEEDS_CONFIRM: Status[] = ['accepted', 'declined'];

const STATUS_KO: Record<Status, string> = { new: '새 지원', reviewing: '검토 중', accepted: '수락', declined: '거절' };
const TRACK_KO: Record<string, string> = { telegram: '텔레그램 콘텐츠 작성', research: '리서치 작성', dev: '개발', events: '이벤트 개최', other: '기타' };
const CONFLICT_KO: Record<string, string> = { none: '없음', project: '프로젝트', token: '토큰', investment: '투자', paid: '유상 활동', other: '기타' };

/** 지원서 전용 비밀번호(APPLICATIONS_PASSWORD)가 따로 있을 수 있어 다른 관리자 화면과 키를 나눈다 */
const KEY = 'applicationsKey';

const StatusBadge: React.FC<{ status: Status }> = ({ status }) => (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLS[status] ?? STATUS_CLS.declined}`}>
        {status === 'new' && <span className={`h-1.5 w-1.5 rounded-full ${NAVY_CLS.bg}`} aria-hidden="true" />}
        {STATUS_KO[status] ?? status}
    </span>
);

const HANDLE_RE = /^[A-Za-z0-9_]+$/;
const fmtTime = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** 핸들 정규식을 통과한 값으로만 링크를 만든다 */
const HandleLink: React.FC<{ label: string; base: string; handle: string }> = ({ label, base, handle }) =>
    HANDLE_RE.test(handle) ? (
        <a href={`${base}${handle}`} target="_blank" rel="noopener noreferrer" className="inline-block py-2.5 underline md:py-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700">
            {label} @{handle}
        </a>
    ) : (
        <>{label} @{handle}</>
    );

const api = (pw: string, path: string, body?: unknown) => adminFetch(KEY, pw, path, body);

const fetchList = async (pw: string) => ((await (await api(pw, '/api/admin/applications')).json()) as { items: Application[] }).items;

/** 이미지는 인증 헤더가 필요해 fetch 로 받아 blob URL 로 보여 준다. 실패하면 다시 시도 버튼, 클릭하면 큰 화면 */
const Photo: React.FC<{ id: string; pw: string; name: string; onAuthError: (e: unknown) => void }> = ({ id, pw, name, onAuthError }) => {
    const [url, setUrl] = useState('');
    const [failed, setFailed] = useState(false);
    const [tries, setTries] = useState(0);
    const dlg = useRef<HTMLDialogElement>(null);
    const thumb = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        let made = '';
        let alive = true;
        api(pw, `/api/admin/applications/image?id=${id}`)
            .then((r) => r.blob())
            .then((b) => {
                made = URL.createObjectURL(b);
                if (alive) {
                    setUrl(made);
                    setFailed(false);
                }
            })
            .catch((e: unknown) => {
                if (!alive) return;
                if (e instanceof AuthError) onAuthError(e);
                else setFailed(true);
            });
        return () => {
            alive = false;
            if (made) URL.revokeObjectURL(made);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- onAuthError 는 매 렌더 새로 만들어진다
    }, [id, pw, tries]);
    if (failed)
        return (
            <div className="flex flex-wrap items-center gap-2 text-sm text-red-600">
                <span role="alert">사진을 불러오지 못했습니다</span>
                <button
                    type="button"
                    onClick={() => {
                        setFailed(false);
                        setTries((n) => n + 1);
                    }}
                    className={btnCls()}
                >
                    다시 시도
                </button>
            </div>
        );
    if (!url) return <div className="h-28 w-28 rounded-md bg-zinc-200" />;
    return (
        <>
            <button ref={thumb} type="button" onClick={() => dlg.current?.showModal()} aria-label={`${name} 사진 크게 보기`} className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700">
                <img src={url} alt={`${name} 사진`} className="h-28 w-28 rounded-md object-cover" />
            </button>
            {/* 네이티브 dialog: Esc 로 닫히고 포커스는 열었던 버튼으로 돌아온다 */}
            <dialog ref={dlg} onClose={() => thumb.current?.focus()} aria-label={`${name} 사진`} className="max-h-[90vh] max-w-[92vw] rounded-md p-2 backdrop:bg-black/60">
                <img src={url} alt={`${name} 사진`} className="max-h-[80vh] max-w-full object-contain" />
                <button type="button" onClick={() => dlg.current?.close()} className={`${btnCls()} mt-2 w-full`}>
                    닫기
                </button>
            </dialog>
        </>
    );
};

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) =>
    !children ? null : (
    <div className="grid gap-1 py-1.5 md:grid-cols-[110px_minmax(0,1fr)]">
        <dt className="text-xs text-theme-text-muted">{label}</dt>
        <dd className="min-w-0 whitespace-pre-wrap break-words text-theme-text [overflow-wrap:anywhere]">{children}</dd>
    </div>
);

const HTTP_RE = /^https?:\/\//i;

/** 연락처 값 + 복사 버튼. href 가 있으면 링크(바깥 http(s) 만 호출하는 쪽에서 넘긴다) */
const Contact: React.FC<{ value: string; href?: string; copyText?: string; onToast: (t: ToastMsg) => void }> = ({ value, href, copyText = value, onToast }) => (
    <span className="flex min-w-0 items-center gap-1">
        {href ? (
            <a href={href} target="_blank" rel="noreferrer" className="min-w-0 py-2.5 text-brand-accent hover:underline md:py-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700">
                {value}
            </a>
        ) : (
            <span className="min-w-0">{value}</span>
        )}
        <button
            type="button"
            aria-label={`${value} 복사`}
            onClick={() =>
                navigator.clipboard.writeText(copyText).then(
                    () => onToast({ text: '복사했습니다.' }),
                    () => onToast({ text: '복사하지 못했습니다. 직접 선택해 복사해 주세요.', tone: 'error' }),
                )
            }
            className={`${btnCls()} shrink-0 px-2`}
        >
            <Copy size={14} aria-hidden="true" />
        </button>
    </span>
);

const Item: React.FC<{ a: Application; pw: string; open: boolean; onToggle: () => void; onChanged: () => void; onToast: (t: ToastMsg) => void; onError: (e: unknown) => void; onStart: () => void }> = ({ a, pw, open, onToggle, onChanged, onToast, onError, onStart }) => {
    const [dmFailed, setDmFailed] = useState(false);
    const [ask, setAsk] = useState<Status | 'delete' | null>(null);
    const headRef = useRef<HTMLButtonElement>(null);
    const okRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (ask) okRef.current?.focus();
    }, [ask]);
    /** 확인 바를 닫고 포커스를 이 행의 머리 버튼으로 돌린다 */
    const closeAsk = () => {
        setAsk(null);
        headRef.current?.focus();
    };
    const act = (path: string, body: unknown, doneMsg?: string) => {
        onStart();
        return api(pw, path, body)
            .then(async (r) => {
                setDmFailed(((await r.json().catch(() => ({}))) as { notified?: boolean }).notified === false);
                if (doneMsg) onToast({ text: doneMsg });
                onChanged();
            })
            .catch(onError);
    };
    return (
        <li className="rounded-md border border-theme-border bg-theme-bg">
            <button ref={headRef} onClick={onToggle} aria-expanded={open} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700 grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left lg:grid-cols-[110px_1fr_1fr_120px_90px_110px]">
                <span className="order-1 min-w-0 truncate font-semibold text-theme-text lg:order-none">{a.name}</span>
                <span title={[a.sns.telegram ? `@${a.sns.telegram}` : '', a.email ?? ''].filter(Boolean).join(' · ')} className="order-5 col-span-2 min-w-0 truncate text-xs text-theme-text-secondary lg:order-none lg:col-span-1 lg:text-sm">{[a.sns.telegram ? `@${a.sns.telegram}` : '', a.email ?? ''].filter(Boolean).join(' · ')}</span>
                <span className="order-3 min-w-0 truncate text-theme-text-secondary lg:order-none">{a.tracks.map((t) => TRACK_KO[t] ?? t).join(', ')}</span>
                <span className="order-6 col-span-2 text-xs lg:order-none lg:col-span-1">
                    {a.conflicts.types.includes('none') ? (
                        <span className="text-theme-text-muted">이해관계 없음</span>
                    ) : (
                        <span className="inline-flex items-center rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-medium text-red-700">이해관계 {a.conflicts.types.map((t) => CONFLICT_KO[t] ?? t).join(', ')}</span>
                    )}
                </span>
                <span className="order-2 justify-self-end lg:order-none lg:justify-self-start">
                    <StatusBadge status={a.status} />
                </span>
                <span className="order-4 text-theme-text-muted lg:order-none">{new Date(a.createdAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
            </button>
            {open && (
                <div className="space-y-3 border-t border-theme-border px-4 py-3">
                    {a.hasImage && <Photo id={a.id} pw={pw} name={a.name} onAuthError={onError} />}
                    {a.status !== 'accepted' && teamAvatars.some((m) => m.name.toLowerCase() === a.name.trim().toLowerCase()) && (
                        <p role="alert" className="text-xs font-medium text-red-600">팀 페이지의 기존 기여자 '{a.name}' 과 합쳐집니다. 같은 사람이 아니면 수락 전에 확인하세요.</p>
                    )}
                    <dl>
                        <Row label="소개">{a.bio}</Row>
                        <Row label="역할">{a.role}</Row>
                        <Row label="관심 분야">{a.interests}</Row>
                        {a.sns.telegram && (
                            <Row label="텔레그램">
                                <Contact value={`@${a.sns.telegram}`} href={HANDLE_RE.test(a.sns.telegram) ? `https://t.me/${a.sns.telegram}` : undefined} onToast={onToast} />
                            </Row>
                        )}
                        {a.sns.x && (
                            <Row label="X">
                                <HandleLink label="X" base="https://x.com/" handle={a.sns.x} />
                            </Row>
                        )}
                        {(['github', 'website', 'linkedin'] as const).map((k) => {
                            const v = a.sns[k];
                            return v ? (
                                <Row key={k} label={{ github: 'GitHub', website: '웹사이트', linkedin: 'LinkedIn' }[k]}>
                                    <Contact value={v} href={HTTP_RE.test(v) ? v : undefined} onToast={onToast} />
                                </Row>
                            ) : null;
                        })}
                        {a.referrer && <Row label="추천인">{a.referrer}</Row>}
                        {a.email && (
                            <Row label="이메일">
                                <Contact value={a.email} onToast={onToast} />
                            </Row>
                        )}
                        <Row label="이해관계 설명">{a.conflicts.detail}</Row>
                        <Row label="접수 시각">{fmtTime(a.createdAt)}</Row>
                        {a.decidedAt && <Row label="결과 처리">{fmtTime(a.decidedAt)}</Row>}
                    </dl>
                    <div className="flex flex-wrap items-center gap-2">
                        {(Object.keys(STATUS_KO) as Status[]).map((s) => (
                            <button
                                key={s}
                                disabled={s === a.status}
                                onClick={() => {
                                                    if (NEEDS_CONFIRM.includes(s)) setAsk(s);
                                    else void act('/api/admin/applications/status', { id: a.id, status: s }, `상태를 '${STATUS_KO[s]}'으로 바꿨습니다.`);
                                }}
                                className={`${btnCls()} disabled:bg-zinc-100 disabled:font-semibold`}
                            >
                                {STATUS_KO[s]}
                            </button>
                        ))}
                        <button
                            onClick={() => setAsk('delete')}
                            className={`${btnCls('danger')} ml-auto`}
                        >
                            삭제
                        </button>
                    </div>
                    {ask && (
                        <div
                            role="alertdialog"
                            aria-label={ask === 'delete' ? `${a.name} 지원서 삭제 확인` : `${a.name} 지원서 ${STATUS_KO[ask]} 확인`}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                    e.stopPropagation();
                                    closeAsk();
                                }
                            }}
                            className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] text-amber-900"
                        >
                            <span>
                                {ask === 'delete'
                                    ? `${a.name} 님의 지원서와 사진을 완전히 삭제할까요? 되돌릴 수 없습니다.`
                                    : `정말 ${ask === 'accepted' ? '수락' : '거절'}할까요? 지원자에게 텔레그램 알림이 갑니다.`}
                            </span>
                            <button
                                ref={okRef}
                                onClick={() => {
                                    const s = ask;
                                    closeAsk();
                                    if (s === 'delete') void act('/api/admin/applications/delete', { id: a.id });
                                    else void act('/api/admin/applications/status', { id: a.id, status: s }, `${STATUS_KO[s]} 처리했습니다.`);
                                }}
                                className={btnCls(ask === 'delete' ? 'danger' : 'primary')}
                            >
                                확인
                            </button>
                            <button onClick={closeAsk} className={btnCls()}>
                                취소
                            </button>
                        </div>
                    )}
                    {dmFailed && <p className="text-sm text-red-600">텔레그램 알림을 보내지 못했습니다. 지원자에게 직접 안내해 주세요.</p>}
                    {a.status === 'declined' && <p className="text-xs text-theme-text-muted">결과 처리 1년 뒤 자동 삭제</p>}
                </div>
            )}
        </li>
    );
};

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; items: Application[] };

const AdminApplications: React.FC = () => {
    usePageMeta({ title: '컨트리뷰터 지원', description: 'ECK 컨트리뷰터 지원 관리', noindex: true });
    const [pw, setPw] = useState(() => sessionStorage.getItem(KEY) ?? '');
    const [load, setLoad] = useState<Load>(() => (sessionStorage.getItem(KEY) ? { state: 'loading' } : { state: 'idle' }));
    const [openId, setOpenId] = useState('');
    const [notice, setNotice] = useState('');
    const [filter, setFilter] = useState<'all' | Status>('all');
    const [q, setQ] = useState('');
    const [expired, setExpired] = useState('');
    const [toast, setToast] = useState<ToastMsg | null>(null);
    const closeToast = useCallback(() => setToast(null), []);

    const open = (password: string) =>
        fetchList(password).then((items) => {
            sessionStorage.setItem(KEY, password);
            setPw(password);
            setNotice('');
            setLoad({ state: 'ok', items });
        });

    /** 401 이면 로그인 화면으로(안내 문구와 함께), 그 밖의 실패는 화면 위 안내로 */
    const fail = (e: unknown) => {
        if (e instanceof AuthError) {
            setPw('');
            setLoad({ state: 'idle' });
            setExpired(e.message);
        } else if (load.state === 'ok') setNotice(e instanceof Error ? e.message : '요청 실패');
        else setLoad({ state: 'error', message: e instanceof Error ? e.message : '불러오기 실패' });
    };

    useEffect(() => {
        const saved = sessionStorage.getItem(KEY);
        if (saved)
            open(saved).catch(fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
    }, []);

    const reload = () => open(pw).catch(fail);

    const needle = q.trim().toLowerCase();
    const shown = load.state === 'ok' ? load.items.filter((a) => (filter === 'all' || a.status === filter) && (!needle || `${a.name} ${a.email ?? ''}`.toLowerCase().includes(needle))) : [];

    return (
        <AdminShell active="applications" width="list">
            {load.state === 'ok' ? (
                <>
                    <PageHeader title="컨트리뷰터 지원" description={`총 ${load.items.length}건`} />
                    {notice && (
                        <div role="alert" className="mb-3 flex items-center gap-2 text-sm text-red-600">
                            <span className="min-w-0 flex-1">{notice}</span>
                            <button type="button" onClick={() => setNotice('')} aria-label="오류 안내 닫기" className={`${btnCls()} shrink-0 px-2`}>
                                <X size={14} aria-hidden="true" />
                            </button>
                        </div>
                    )}
                    {load.items.length > 0 && (
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                            {(['all', ...(Object.keys(STATUS_KO) as Status[])] as const).map((k) => (
                                <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`${btnCls()} ${filter === k ? `bg-zinc-100 ${btnOnCls}` : ''}`}>
                                    {k === 'all' ? '전체' : STATUS_KO[k]} {k === 'all' ? load.items.length : load.items.filter((a) => a.status === k).length}
                                </button>
                            ))}
                            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름·이메일 검색" aria-label="이름·이메일 검색" className={`${inputCls} max-w-xs md:ml-auto`} />
                        </div>
                    )}
                    {load.items.length === 0 ? (
                        <p className="text-theme-text-muted">아직 접수된 지원서가 없습니다.</p>
                    ) : shown.length === 0 ? (
                        <p className="text-theme-text-muted">조건에 맞는 지원서가 없습니다.</p>
                    ) : (
                        <ul className="space-y-2">
                            {shown.map((a) => (
                                <Item key={a.id} a={a} pw={pw} open={openId === a.id} onToggle={() => setOpenId(openId === a.id ? '' : a.id)} onChanged={() => void reload()} onToast={setToast} onError={fail} onStart={() => setNotice('')} />
                            ))}
                        </ul>
                    )}
                </>
            ) : load.state === 'error' ? (
                <LoadError
                    message={load.message}
                    onRetry={() => {
                        setLoad({ state: 'loading' });
                        open(sessionStorage.getItem(KEY) ?? '').catch(fail);
                    }}
                />
            ) : load.state === 'loading' ? (
                <p className="mt-[14vh] flex items-center justify-center gap-2 text-theme-text-muted">
                    <Loader2 className="animate-spin" size={16} /> 불러오는 중
                </p>
            ) : (
                <AdminLogin title="컨트리뷰터 지원" notice={expired} check={loginCheck(open)} />
            )}
            <Toast toast={toast} onClose={closeToast} />
        </AdminShell>
    );
};

export default AdminApplications;
