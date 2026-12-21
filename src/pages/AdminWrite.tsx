/**
 * 관리자 콘텐츠 작성. 발행하면 /api/research/publish가 글(md)과 인덱스를 GitHub main에 커밋하고,
 * 서버가 10분마다 main을 배포하므로 사이트에는 그 뒤에 보인다.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CheckCircle2, Eye, ImagePlus, Loader2, PenLine, Send, Sparkles } from 'lucide-react';
import usePageMeta from '../hooks/usePageMeta';
import { mockContributors, mockMembers } from '../data/mockData';
import BlockNoteEditor from '../components/editor/BlockNoteEditor';
import AdminShell, { AdminLogin } from '../components/admin/AdminShell';
import { btnCls, inputCls, PageHeader } from '../components/admin/ui';
import { prepareThumbnail, type PreparedImage } from '../utils/thumbnailImage';

interface Author {
    name: string;
    avatarUrl: string;
}

const field = inputCls;
const Label: React.FC<{ htmlFor: string; children: React.ReactNode; hint?: string; required?: boolean }> = ({ htmlFor, children, hint, required }) => (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-theme-text">
        <span className={required ? "after:ml-0.5 after:text-red-600 after:content-['*']" : ''}>{children}</span>
        {hint && <span className="font-normal text-theme-text-muted">{hint}</span>}
    </label>
);

/** 기본 썸네일: ECK 로고 색 4종과 사이트 대표 이미지 */
const PRESETS = [
    { url: '/assets/thumbs/eck-navy.png', label: '남색' },
    { url: '/assets/thumbs/eck-blue.png', label: '파랑' },
    { url: '/assets/thumbs/eck-red.png', label: '빨강' },
    { url: '/assets/thumbs/eck-paper.png', label: '밝은 배경' },
    { url: '/assets/eck-og.png', label: '사이트 대표' },
];

/** 작성 중 초안 자동 저장. 업로드한 이미지 데이터는 크기 때문에 넣지 않는다 */
const DRAFT_KEY = 'adminWriteDraft';
interface Draft {
    title: string;
    summary: string;
    content: string;
    preset: string;
    author: string;
}
const readDraft = (): Draft | null => {
    try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Partial<Draft> | null;
        if (!d || !(d.title || d.summary || d.content)) return null;
        return { title: d.title ?? '', summary: d.summary ?? '', content: d.content ?? '', preset: d.preset ?? '', author: d.author ?? '' };
    } catch {
        return null;
    }
};

type Thumb = { kind: 'preset'; url: string } | { kind: 'upload'; image: PreparedImage; name: string };
const thumbSrc = (t: Thumb) => (t.kind === 'preset' ? t.url : t.image.dataUrl);

/** 서버에서 Claude가 HTML로 그리고 헤드리스 Chrome이 찍은 PNG를 받아 다른 업로드와 똑같이 줄인다 */
async function generateThumbnail(title: string, summary: string, variant: number): Promise<PreparedImage> {
    const res = await fetch('/api/research/thumbnail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: sessionStorage.getItem('publishKey'), title, summary, variant }),
    });
    const body = (await res.json().catch(() => ({}))) as { type?: string; data?: string; error?: string };
    if (!res.ok || !body.data) throw new Error(body.error ?? `썸네일 생성 실패 (${res.status})`);
    const bytes = Uint8Array.from(atob(body.data), (c) => c.charCodeAt(0));
    return prepareThumbnail(new Blob([bytes], { type: body.type ?? 'image/png' }));
}

const ThumbnailPicker: React.FC<{ value: Thumb; onChange: (t: Thumb) => void; title: string; summary: string }> = ({ value, onChange, title, summary }) => {
    const [busy, setBusy] = useState(false);
    const [making, setMaking] = useState(false);
    const [tries, setTries] = useState(0);
    const [error, setError] = useState('');
    const make = async () => {
        setError('');
        setMaking(true);
        try {
            onChange({ kind: 'upload', image: await generateThumbnail(title.trim(), summary.trim(), tries), name: `Claude 시안 ${tries + 1}` });
            setTries((t) => t + 1);
        } catch (err) {
            setError(err instanceof Error ? err.message : '썸네일을 만들지 못했습니다');
        } finally {
            setMaking(false);
        }
    };
    const upload = async (file: File | undefined) => {
        if (!file) return;
        setError('');
        if (!file.type.startsWith('image/')) return setError('이미지 파일만 올릴 수 있습니다');
        setBusy(true);
        try {
            onChange({ kind: 'upload', image: await prepareThumbnail(file), name: file.name });
        } catch (err) {
            setError(err instanceof Error ? err.message : '이미지를 읽지 못했습니다');
        } finally {
            setBusy(false);
        }
    };
    return (
        <div>
            <span className="mb-1.5 flex items-baseline justify-between text-xs font-semibold text-theme-text">
                썸네일
                <span className="font-normal text-theme-text-muted">16:9로 맞춰 잘립니다</span>
            </span>
            <img src={thumbSrc(value)} alt="선택한 썸네일" className="aspect-video w-full rounded-md border border-theme-border object-cover" />
            <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="기본 썸네일">
                {PRESETS.map((p) => {
                    const on = value.kind === 'preset' && value.url === p.url;
                    return (
                        <button
                            key={p.url}
                            type="button"
                            aria-pressed={on}
                            title={p.label}
                            onClick={() => onChange({ kind: 'preset', url: p.url })}
                            className={`min-h-[44px] overflow-hidden rounded border-2 md:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700 ${on ? 'border-[#E45C59]' : 'border-transparent hover:border-theme-border'}`}
                        >
                            <img src={p.url} alt={p.label} className="aspect-video w-full object-cover" />
                        </button>
                    );
                })}
            </div>
            <label
                className={`mt-2 flex cursor-pointer focus-within:ring-2 focus-within:ring-zinc-700 items-center justify-center gap-1.5 rounded-md border border-dashed px-3 py-2 text-[13px] ${value.kind === 'upload' ? 'border-[#E45C59] text-theme-text' : 'border-theme-border text-theme-text-secondary hover:text-theme-text'}`}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                    e.preventDefault();
                    void upload(e.dataTransfer.files[0]);
                }}
            >
                {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={14} aria-hidden="true" />}
                {value.kind === 'upload' ? `사용 중: ${value.name}` : '이미지 파일 올리기 (끌어다 놓아도 됨)'}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void upload(e.target.files?.[0])} />
            </label>
            <button
                type="button"
                onClick={make}
                disabled={making || !title.trim()}
                title={title.trim() ? undefined : '제목을 먼저 쓰세요'}
                className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-md border border-theme-border px-3 py-2 text-[13px] text-theme-text-secondary hover:text-theme-text disabled:opacity-50 md:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700"
            >
                {making ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
                {making ? 'Claude가 만드는 중 (20초쯤)' : tries ? '다른 시안 만들기' : '제목으로 Claude가 만들기'}
            </button>
            {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
        </div>
    );
};

const FieldError: React.FC<{ id: string; children: React.ReactNode }> = ({ id, children }) => (
    <p id={id} className="mt-1.5 text-xs text-red-600">
        {children}
    </p>
);

async function verify(password: string) {
    const res = await fetch('/api/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (res.status === 401) throw new Error('비밀번호가 맞지 않습니다');
    if (!res.ok) throw new Error(`확인 실패 (${res.status})`);
    sessionStorage.setItem('publishKey', password);
    // 사이트 콘텐츠 화면의 관리자 버튼(수정·삭제)도 같이 열리게
    localStorage.setItem('isAdmin', 'true');
}

const Editor: React.FC = () => {
    const authors = useMemo<Author[]>(() => {
        const seen = new Set<string>();
        return [...mockMembers, ...mockContributors]
            .filter((p) => !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase()))
            .map((p) => ({ name: p.name, avatarUrl: p.avatarUrl }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, []);
    const [draft] = useState(readDraft);
    const [restored, setRestored] = useState(!!draft);
    const [editorKey, setEditorKey] = useState(0);
    const [author, setAuthor] = useState<Author>(() => authors.find((a) => a.name === draft?.author) ?? authors[0] ?? { name: '', avatarUrl: '' });
    const [form, setForm] = useState({ title: draft?.title ?? '', summary: draft?.summary ?? '', content: draft?.content ?? '' });
    const [thumb, setThumb] = useState<Thumb>({ kind: 'preset', url: PRESETS.find((p) => p.url === draft?.preset)?.url ?? PRESETS[0].url });
    const [needAuth, setNeedAuth] = useState(false);
    const [authPw, setAuthPw] = useState('');
    const [authErr, setAuthErr] = useState('');
    const [authBusy, setAuthBusy] = useState(false);
    const [preview, setPreview] = useState(false);
    const [state, setState] = useState<{ kind: 'idle' } | { kind: 'publishing' } | { kind: 'error'; message: string } | { kind: 'done'; id: string; title: string }>({ kind: 'idle' });
    const onContent = useCallback((content: string) => setForm((f) => ({ ...f, content })), []);

    const [submitted, setSubmitted] = useState(false);
    // 제목·요약·본문 중 하나라도 쓰기 시작했으면 이탈 전에 브라우저가 묻게 한다. 발행에 성공하면 풀린다
    const dirty = state.kind !== 'done' && !!(form.title || form.summary || form.content);
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);
    // 1초 쉬면 초안을 저장한다. 발행에 성공하면(done) 저장하지 않고 지운다
    const firstRun = useRef(true);
    useEffect(() => {
        if (state.kind === 'done') return;
        if (firstRun.current) {
            firstRun.current = false;
            return;
        }
        const t = setTimeout(() => {
            if (form.title || form.summary || form.content) localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...form, preset: thumb.kind === 'preset' ? thumb.url : '', author: author.name }));
            else localStorage.removeItem(DRAFT_KEY);
        }, 1000);
        return () => clearTimeout(t);
    }, [form, thumb, author, state.kind]);
    const errTitle = submitted && !form.title.trim() ? '제목을 입력해 주세요.' : '';
    const errSummary = submitted && !form.summary.trim() ? '요약을 입력해 주세요.' : '';
    const errContent = submitted && !form.content.trim() ? '본문을 입력해 주세요.' : '';

    const missing = [!form.title.trim() && '제목', !form.summary.trim() && '요약', !form.content.trim() && '본문'].filter(Boolean) as string[];

    // 발행 버튼은 확인 창만 연다. 실제 발행은 「올리기」에서
    const confirmRef = useRef<HTMLDialogElement>(null);
    const requestPublish = () => {
        if (state.kind === 'publishing') return;
        if (missing.length) {
            setSubmitted(true);
            setState({ kind: 'error', message: `${missing.join(', ')}을(를) 채워 주세요` });
            return;
        }
        const d = confirmRef.current;
        if (d && typeof d.showModal === 'function') d.showModal();
        else d?.setAttribute('open', '');
    };
    const closeConfirm = () => {
        const d = confirmRef.current;
        if (d && typeof d.close === 'function') d.close();
        else d?.removeAttribute('open');
    };

    const publish = async () => {
        if (state.kind === 'publishing') return;
        const password = sessionStorage.getItem('publishKey');
        if (!password) return setNeedAuth(true);
        setState({ kind: 'publishing' });
        try {
            const res = await fetch('/api/research/publish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password, title: form.title.trim(), author: author.name, authorAvatar: author.avatarUrl, category: 'Research', summary: form.summary.trim(), content: form.content, thumbnailUrl: thumb.kind === 'preset' ? thumb.url : '', ...(thumb.kind === 'upload' ? { thumbnailImage: { type: thumb.image.type, data: thumb.image.data } } : {}) }),
            });
            if (res.status === 401) {
                // 편집기는 그대로 두고 비밀번호만 다시 받는다
                sessionStorage.removeItem('publishKey');
                setState({ kind: 'idle' });
                setNeedAuth(true);
                return;
            }
            const body = (await res.json().catch(() => ({}))) as { id?: string; error?: string; detail?: string; hint?: string };
            if (!res.ok || !body.id) throw new Error([body.error ?? `발행 실패 (${res.status})`, body.detail, body.hint].filter(Boolean).join(' · '));
            localStorage.removeItem(DRAFT_KEY);
            setState({ kind: 'done', id: body.id, title: form.title.trim() });
        } catch (err) {
            setState({ kind: 'error', message: err instanceof Error ? err.message : '발행 실패' });
        }
    };

    if (state.kind === 'done')
        return (
            <div className="mx-auto mt-[10vh] max-w-md text-center">
                <CheckCircle2 className="mx-auto mb-3 text-green-600" size={32} aria-hidden="true" />
                <h1 className="text-xl font-bold text-theme-text">발행했습니다</h1>
                <p className="mt-2 text-sm text-theme-text-secondary">「{state.title}」를 GitHub에 올렸습니다. 서버가 10분마다 배포하므로 사이트에는 10분 안에 보입니다.</p>
                <div className="mt-6 flex justify-center gap-2">
                    <a href={`/contents/${state.id}`} target="_blank" rel="noreferrer" className={btnCls()}>
                        글 주소 열기
                    </a>
                    <button
                        onClick={() => {
                            setForm({ title: '', summary: '', content: '' });
                            setThumb({ kind: 'preset', url: PRESETS[0].url });
                            setEditorKey((k) => k + 1);
                            setState({ kind: 'idle' });
                        }}
                        className={btnCls('primary')}
                    >
                        새 글 쓰기
                    </button>
                </div>
            </div>
        );

    return (
        <>
            <PageHeader
                title="콘텐츠 작성"
                description="사이트 콘텐츠(Research)에 올라갑니다. 발행 후 10분 안에 사이트에 반영됩니다."
                actions={
                    <>
                        <button onClick={() => setPreview((p) => !p)} className={btnCls()}>
                            {preview ? <PenLine size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                            {preview ? '편집' : '미리보기'}
                        </button>
                        <button onClick={requestPublish} disabled={state.kind === 'publishing'} className={btnCls('primary')}>
                            {state.kind === 'publishing' ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
                            {state.kind === 'publishing' ? '발행 중' : '발행'}
                        </button>
                    </>
                }
            />

            <dialog ref={confirmRef} aria-labelledby="w-confirm-title" className="w-[min(92vw,26rem)] rounded-lg border border-theme-border bg-theme-bg p-5 text-theme-text backdrop:bg-black/40">
                <h2 id="w-confirm-title" className="text-base font-bold">
                    이 글을 올릴까요?
                </h2>
                <div className="mt-3 flex items-start gap-3">
                    <img src={thumbSrc(thumb)} alt="" className="aspect-video w-24 shrink-0 rounded border border-theme-border object-cover" />
                    <dl className="min-w-0 text-sm">
                        <dt className="sr-only">제목</dt>
                        <dd className="break-words font-semibold">{form.title.trim()}</dd>
                        <dt className="sr-only">작성자</dt>
                        <dd className="mt-0.5 text-xs text-theme-text-secondary">작성자 {author.name}</dd>
                    </dl>
                </div>
                <p className="mt-3 text-sm text-theme-text-secondary">GitHub에 바로 올라가고 사이트에는 10분 안에 반영됩니다.</p>
                <div className="mt-4 flex justify-end gap-2">
                    <button type="button" onClick={closeConfirm} className={btnCls()}>
                        취소
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            closeConfirm();
                            void publish();
                        }}
                        className={btnCls('primary')}
                    >
                        올리기
                    </button>
                </div>
            </dialog>

            {restored && (
                <p role="status" className="mb-5 flex flex-wrap items-center gap-x-3 rounded-md border border-theme-border bg-theme-bg-secondary px-3 py-1 text-sm text-theme-text-secondary">
                    저장된 초안을 불러왔습니다
                    <button
                        type="button"
                        onClick={() => {
                            localStorage.removeItem(DRAFT_KEY);
                            setForm({ title: '', summary: '', content: '' });
                            setThumb({ kind: 'preset', url: PRESETS[0].url });
                            setEditorKey((k) => k + 1);
                            setRestored(false);
                        }}
                        className={btnCls()}
                    >
                        지우기
                    </button>
                </p>
            )}

            {needAuth && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!authPw || authBusy) return;
                        setAuthBusy(true);
                        setAuthErr('');
                        verify(authPw)
                            .then(() => {
                                setNeedAuth(false);
                                setAuthPw('');
                                return publish();
                            })
                            .catch((err: unknown) => setAuthErr(err instanceof Error ? err.message : '확인 실패'))
                            .finally(() => setAuthBusy(false));
                    }}
                    className="mb-5 rounded-md border border-amber-300 bg-amber-50 p-3"
                >
                    <p role="alert" className="mb-2 text-sm text-amber-900">
                        로그인이 만료됐습니다. 비밀번호를 다시 넣어 주세요. 쓰던 내용은 그대로 있습니다.
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <input type="password" value={authPw} onChange={(e) => setAuthPw(e.target.value)} aria-label="관리자 비밀번호" placeholder="관리자 비밀번호" autoFocus className={`${field} max-w-xs flex-1`} />
                        <button type="submit" disabled={authBusy} className={btnCls('primary')}>
                            {authBusy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                            다시 인증하고 발행
                        </button>
                    </div>
                    {authErr && <p className="mt-2 text-sm text-red-600">{authErr}</p>}
                </form>
            )}

            {state.kind === 'error' && (
                <p role="alert" className="mb-5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {state.message}
                </p>
            )}

            {/* 미리보기 중에도 에디터를 지우지 않는다 (지우면 입력한 본문이 다시 그려지지 않는다) */}
            <div className={preview ? 'hidden' : 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]'}>
                <div className="min-w-0 space-y-5">
                    <div>
                        <Label htmlFor="w-title" required>
                            제목
                        </Label>
                        <input id="w-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-required="true" aria-invalid={!!errTitle} aria-describedby={errTitle ? 'w-title-err' : undefined} className={`${field} text-base font-semibold ${errTitle ? 'border-red-400' : ''}`} placeholder="글 제목" />
                        {errTitle && <FieldError id="w-title-err">{errTitle}</FieldError>}
                    </div>
                    <div>
                        <Label htmlFor="w-summary" hint="목록 카드와 검색 결과에 보입니다" required>
                            요약
                        </Label>
                        <textarea id="w-summary" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} aria-required="true" aria-invalid={!!errSummary} aria-describedby={errSummary ? 'w-summary-err' : undefined} className={`${field} min-h-[72px] ${errSummary ? 'border-red-400' : ''}`} placeholder="한두 문장" />
                        {errSummary && <FieldError id="w-summary-err">{errSummary}</FieldError>}
                    </div>
                    <div>
                        <span className="mb-1.5 block text-xs font-semibold text-theme-text after:ml-0.5 after:text-red-600 after:content-['*']">본문</span>
                        <div className={`rounded-md border px-2 py-3 ${errContent ? 'border-red-400' : 'border-theme-border'}`} aria-describedby={errContent ? 'w-content-err' : undefined}>
                            <BlockNoteEditor key={editorKey} theme="light" initialMarkdown={form.content} onChange={onContent} />
                        </div>
                        {errContent && <FieldError id="w-content-err">{errContent}</FieldError>}
                    </div>
                </div>
                <aside className="space-y-5">
                    <div>
                        <Label htmlFor="w-author">작성자</Label>
                        <select id="w-author" value={author.name} onChange={(e) => setAuthor(authors.find((a) => a.name === e.target.value) ?? author)} className={field}>
                            {authors.map((a) => (
                                <option key={a.name} value={a.name}>
                                    {a.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <ThumbnailPicker value={thumb} onChange={setThumb} title={form.title} summary={form.summary} />
                    <p className="text-xs leading-relaxed text-theme-text-muted">카테고리는 Research로 올라갑니다. 발행한 글은 사이트 콘텐츠 화면에서 수정·삭제할 수 있습니다.</p>
                </aside>
            </div>

            {preview && (
                <article className="mx-auto max-w-3xl">
                    <p className="text-xs font-semibold text-theme-text-muted">Research · {author.name}</p>
                    <h1 className="mt-2 text-3xl font-bold text-theme-text">{form.title || '제목 없음'}</h1>
                    <p className="mt-3 text-theme-text-secondary">{form.summary || '요약 없음'}</p>
                    <img src={thumbSrc(thumb)} alt="" className="mt-6 aspect-video w-full rounded-md object-cover" />
                    <div className="prose prose-zinc mt-8 max-w-none">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.content || '_본문이 비어 있습니다_'}</ReactMarkdown>
                    </div>
                </article>
            )}
        </>
    );
};

const AdminWrite: React.FC = () => {
    usePageMeta({ title: '콘텐츠 작성', description: 'ECK 콘텐츠 작성', noindex: true });
    const [authed, setAuthed] = useState(() => !!sessionStorage.getItem('publishKey'));
    return (
        <AdminShell active="write">
            {authed ? (
                <Editor />
            ) : (
                <AdminLogin
                    title="콘텐츠 작성"
                    check={async (pw) => {
                        await verify(pw);
                        setAuthed(true);
                    }}
                />
            )}
        </AdminShell>
    );
};

export default AdminWrite;
