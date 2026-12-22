import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Trash2 } from 'lucide-react';
import { baseMembers, baseContributors } from '../data/mockData';
import { extraContributors } from '../data/extraContributors';
import rawAccepted from '../data/accepted-contributors.json';
import { overrideOf, type AddedMember, type Highlight, type MemberOverride, type Social, type TeamOverrides } from '../data/teamOverrides';
import usePageMeta from '../hooks/usePageMeta';
import AdminShell, { AdminLogin } from '../components/admin/AdminShell';
import { adminFetch, AuthError, loginCheck } from '../components/admin/adminApi';
import { btnCls, btnOnCls, inputCls, LoadError, PageHeader, Toast, type ToastMsg } from '../components/admin/ui';

// ponytail: 관리자에서 고친 문구는 영어 사전에 없어 /en 에서도 한국어 그대로 보인다
const KEY = 'applicationsKey'; // 지원서 화면과 같은 비밀번호·같은 저장 키
const KEY_RE = /^[a-z0-9가-힣][a-z0-9가-힣 ._-]{0,49}$/;
const SAVED = '저장했습니다. 사이트에는 10분 안팎으로 반영됩니다.';
const MAX_PHOTO = 2 * 1024 * 1024;

type Tab = 'core' | 'contributor' | 'hidden' | 'removed';
const TABS: [Tab, string][] = [['core', '코어팀'], ['contributor', '컨트리뷰터'], ['hidden', '가린 사람'], ['removed', '삭제됨']];
type Source = '코어' | '수동' | '지원서' | '텔레그램' | '관리자 추가';

interface Row {
  key: string;
  source: Source;
  memberType: 'core' | 'contributor';
  base: { name: string; role: string; bio: string; avatarUrl: string; social: Social; highlights: Highlight[] };
  added?: AddedMember;
  o: MemberOverride;
  hidden: boolean;
  removed: boolean;
}

const extraNames = new Set(extraContributors.map((m) => m.name.toLowerCase()));
const acceptedNames = new Set((rawAccepted as { name: string }[]).map((a) => a.name.toLowerCase()));

const pick = (m: { name: string; role: string; bio: string; avatarUrl: string; social: Social; highlights?: Highlight[] }) => ({ name: m.name, role: m.role, bio: m.bio, avatarUrl: m.avatarUrl, social: m.social as Social, highlights: m.highlights ?? [] });

function buildRows(ov: TeamOverrides): Row[] {
  const seen = new Set<string>();
  const rows: Row[] = [];
  for (const m of [...baseMembers, ...baseContributors]) {
    const key = m.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const o = overrideOf(ov, m.name) ?? {};
    const source: Source = m.memberType === 'core' ? '코어' : extraNames.has(key) ? '수동' : acceptedNames.has(key) ? '지원서' : '텔레그램';
    rows.push({ key, source, memberType: m.memberType, base: pick(m), o, hidden: !!o.hidden, removed: !!o.removed });
  }
  for (const a of ov.added) rows.push({ key: a.key, source: '관리자 추가', memberType: a.memberType, base: pick({ ...a, avatarUrl: a.avatarUrl ?? '' }), added: a, o: {}, hidden: !!a.hidden, removed: false });
  return rows;
}

const eff = (r: Row) => ({ ...r.base, ...(r.o.name !== undefined && { name: r.o.name }), ...(r.o.role !== undefined && { role: r.o.role }), ...(r.o.bio !== undefined && { bio: r.o.bio }), ...(r.o.avatarUrl !== undefined && { avatarUrl: r.o.avatarUrl }), ...(r.o.highlights && { highlights: r.o.highlights }), social: mergeS(r.base.social, r.o.social) });
function mergeS(a: Social, p: Social = {}): Social {
  const out = { ...a };
  for (const [k, v] of Object.entries(p) as [keyof Social, string][]) {
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}

/** @·주소를 떼고 핸들만 남긴다 */
const handleOf = (v: string) => v.trim().replace(/^https?:\/\/(www\.)?(x\.com|twitter\.com|github\.com)\//i, '').replace(/^@/, '').replace(/\/+$/, '');
/** 멤버 키(slug): 저장과 사진 업로드가 같은 규칙을 쓴다 */
const slugOf = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9가-힣 ._-]/g, '-').replace(/^[^a-z0-9가-힣]+/, '').slice(0, 50);
/** LinkedIn 주소는 한글이 %XX 로 저장돼 있어도 사람이 읽는 모양으로 보여 주고, 저장할 때 다시 인코딩한다 */
const decodeLi = (v: string) => {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};
const encodeLi = (v: string) => {
  try {
    return encodeURI(decodeURIComponent(v));
  } catch {
    return v;
  }
};
const api = (pw: string, path: string, body?: unknown) => adminFetch(KEY, pw, path, body);
const fetchTeam = async (pw: string) => (await (await api(pw, '/api/admin/team')).json()) as { sha: string; overrides: TeamOverrides };

const btn = btnCls();
const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="block">
    <span className="mb-1 block text-xs text-theme-text-muted">{label}</span>
    {children}
  </label>
);

interface FormState { name: string; role: string; bio: string; avatarUrl: string; x: string; github: string; website: string; linkedin: string; highlights: Highlight[]; memberType: 'core' | 'contributor' }

const Editor: React.FC<{ init: FormState; isNew: boolean; pw: string; busy: boolean; saveErr: string; onCancel: () => void; onSave: (f: FormState) => void; onAuthError: (e: unknown) => void }> = ({ init, isNew, pw, busy, saveErr, onCancel, onSave, onAuthError }) => {
  const [f, setF] = useState(init);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState('');
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));
  const setHl = (i: number, h: Highlight) => set('highlights', f.highlights.map((x, j) => (j === i ? h : x)));
  const move = (i: number, d: -1 | 1) => {
    const a = [...f.highlights];
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    set('highlights', a);
  };

  const upload = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_PHOTO) return setErr('사진은 2MB 이하여야 합니다.');
    setErr('');
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      const data = url.slice(url.indexOf(',') + 1);
      const slug = slugOf(f.name);
      if (!slug) return setErr('이름을 먼저 입력해 주세요.');
      api(pw, '/api/admin/team/avatar', { slug, image: { data, type: file.type } })
        .then((r) => r.json())
        .then((j: { avatarUrl: string }) => {
          set('avatarUrl', j.avatarUrl);
          setPreview(url);
        })
        .catch((e: unknown) => (e instanceof AuthError ? onAuthError(e) : setErr(e instanceof Error ? e.message : '업로드 실패')));
    };
    reader.readAsDataURL(file);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return setErr('이름을 입력해 주세요.');
        setErr('');
        onSave(f);
      }}
      className="space-y-3 border-t border-theme-border px-4 py-4"
    >
      {isNew && (
        <Field label="구분">
          <select value={f.memberType} onChange={(e) => set('memberType', e.target.value as FormState['memberType'])} className={inputCls}>
            <option value="contributor">컨트리뷰터</option>
            <option value="core">코어팀</option>
          </select>
        </Field>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="이름"><input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={50} className={inputCls} /></Field>
        <Field label="역할"><input value={f.role} onChange={(e) => set('role', e.target.value)} maxLength={200} className={inputCls} /></Field>
      </div>
      <Field label="소개"><textarea value={f.bio} onChange={(e) => set('bio', e.target.value)} maxLength={1000} rows={4} className={inputCls} /></Field>
      <div className="flex min-w-0 items-center gap-3">
        {(preview || f.avatarUrl) && <img src={preview || f.avatarUrl} alt="" className="h-16 w-16 shrink-0 rounded-md bg-zinc-200 object-cover" />}
        <div className="min-w-0 flex-1">
          <Field label="사진 (JPG, PNG, WEBP, 2MB 이하)"><input type="file" accept="image/jpeg,image/png,image/webp" disabled={!slugOf(f.name)} aria-describedby={slugOf(f.name) ? undefined : 'photo-hint'} onChange={(e) => upload(e.target.files?.[0])} className="block w-full min-w-0 text-sm disabled:opacity-50" /></Field>
          {!slugOf(f.name) && <p id="photo-hint" className="mt-1 text-xs text-theme-text-muted">이름을 먼저 입력해 주세요</p>}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="X (핸들 또는 주소)"><input value={f.x} onChange={(e) => set('x', e.target.value)} className={inputCls} /></Field>
        <Field label="GitHub (핸들 또는 주소)"><input value={f.github} onChange={(e) => set('github', e.target.value)} className={inputCls} /></Field>
        <Field label="웹사이트 (https)"><input value={f.website} onChange={(e) => set('website', e.target.value)} className={inputCls} /></Field>
        <div className="flex min-w-0 items-end gap-2">
          <div className="min-w-0 flex-1"><Field label="LinkedIn (https)"><input value={f.linkedin} onChange={(e) => set('linkedin', e.target.value)} className={inputCls} /></Field></div>
          {/^https?:\/\//i.test(f.linkedin.trim()) && <a href={encodeLi(f.linkedin.trim())} target="_blank" rel="noreferrer" className={`${btn} shrink-0`}>열기</a>}
        </div>
      </div>
      <div>
        <span className="mb-1 block text-xs text-theme-text-muted">주요 활동 (최대 20개)</span>
        <ul className="space-y-2">
          {f.highlights.map((h, i) => (
            <li key={i} className="flex flex-col gap-2 rounded-md border border-theme-border p-3 md:flex-row md:items-center md:border-0 md:p-0">
              <input aria-label={`활동 제목 ${i + 1}`} value={h.title} onChange={(e) => setHl(i, { ...h, title: e.target.value })} maxLength={100} placeholder="제목" className={`${inputCls} min-w-0 text-ellipsis md:flex-1`} />
              <input aria-label={`활동 링크 ${i + 1}`} value={h.url ?? ''} onChange={(e) => setHl(i, { title: h.title, ...(e.target.value ? { url: e.target.value } : {}) })} placeholder="링크 (선택, https)" className={`${inputCls} min-w-0 text-ellipsis md:flex-1`} />
              <div className="flex shrink-0 justify-end gap-1">
                <button type="button" onClick={() => move(i, -1)} className={`${btn} px-2`} aria-label={`활동 ${i + 1} 위로`}><ArrowUp size={14} aria-hidden="true" /></button>
                <button type="button" onClick={() => move(i, 1)} className={`${btn} px-2`} aria-label={`활동 ${i + 1} 아래로`}><ArrowDown size={14} aria-hidden="true" /></button>
                <button type="button" onClick={() => set('highlights', f.highlights.filter((_, j) => j !== i))} className={`${btn} px-2 text-red-600`} aria-label={`활동 ${i + 1} 삭제`}><Trash2 size={14} aria-hidden="true" /></button>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" disabled={f.highlights.length >= 20} onClick={() => set('highlights', [...f.highlights, { title: '' }])} className={`${btn} mt-2`}>활동 추가</button>
      </div>
      {(err || saveErr) && <p role="alert" className="text-sm text-red-600">{err || saveErr}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={btnCls('primary')}>{busy ? '저장 중' : '저장'}</button>
        <button type="button" onClick={onCancel} className={btn}>취소</button>
      </div>
    </form>
  );
};

const AdminTeam: React.FC = () => {
  usePageMeta({ title: '멤버 관리', description: 'ECK 멤버 관리', noindex: true });
  const [pw, setPw] = useState(() => sessionStorage.getItem(KEY) ?? '');
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>(() => (sessionStorage.getItem(KEY) ? 'loading' : 'idle'));
  const [loadErr, setLoadErr] = useState('');
  const [expired, setExpired] = useState('');
  const [data, setData] = useState<{ sha: string; overrides: TeamOverrides }>({ sha: '', overrides: { members: {}, added: [] } });
  const [tab, setTab] = useState<Tab>('core');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(''); // row key, '+new' 또는 ''
  const [confirmDel, setConfirmDel] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const [editErr, setEditErr] = useState(''); // 편집기 안 저장 버튼 위에 보이는 저장 오류
  const [notice, setNotice] = useState<{ ok: boolean; text: string; reload?: boolean } | null>(null);

  const open = (password: string) =>
    fetchTeam(password).then((d) => {
      sessionStorage.setItem(KEY, password);
      setPw(password);
      setData(d);
      setState('ok');
    });

  /** 401 이면 로그인 화면으로(만료 안내), 그 밖의 실패는 목록 위 안내로 */
  const fail = (e: unknown) => {
    if (e instanceof AuthError) {
      setPw('');
      setExpired(e.message);
      setState('idle');
    } else if (state === 'ok') setNotice({ ok: false, text: e instanceof Error ? e.message : '요청 실패' });
    else {
      setLoadErr(e instanceof Error ? e.message : '불러오기 실패');
      setState('error');
    }
  };

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved)
      open(saved).catch(fail);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, []);

  const rows = useMemo(() => buildRows(data.overrides), [data]);
  const shown = rows.filter((r) => {
    const e = eff(r);
    if (q && !`${e.name} ${e.role}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (tab === 'removed') return r.removed;
    if (tab === 'hidden') return r.hidden && !r.removed;
    return !r.hidden && !r.removed && r.memberType === tab;
  });

  const commit = async (next: TeamOverrides, doneEditing = true) => {
    setBusy(true);
    setNotice(null);
    setEditErr('');
    try {
      await api(pw, '/api/admin/team', { sha: data.sha, overrides: next });
      // 저장은 끝났다. 재조회가 실패해도 같은 내용을 다시 저장(409)하지 않게 안내만 한다
      if (doneEditing) setEditing('');
      setConfirmDel('');
      try {
        setData(await fetchTeam(pw));
        setToast({ text: SAVED });
      } catch (e2) {
        if (e2 instanceof AuthError) fail(e2);
        else setNotice({ ok: false, text: '저장했습니다. 목록을 새로 불러오지 못했습니다.', reload: true });
      }
    } catch (e) {
      if (e instanceof AuthError) fail(e);
      else if (doneEditing) setEditErr(e instanceof Error ? e.message : '저장 실패');
      else setNotice({ ok: false, text: e instanceof Error ? e.message : '저장 실패' });
    } finally {
      setBusy(false);
    }
  };

  /** 행 하나의 덮어쓰기를 바꾼다. 빈 덮어쓰기는 키째 지운다 */
  const setMember = (r: Row, o: MemberOverride) => {
    const members = { ...data.overrides.members };
    if (Object.keys(o).length) members[r.key] = o;
    else delete members[r.key];
    return commit({ ...data.overrides, members });
  };
  const toggleHidden = (r: Row) => {
    if (r.added) return commit({ ...data.overrides, added: data.overrides.added.map((a) => (a.key === r.key ? (({ hidden, ...rest }) => (hidden ? rest : { ...rest, hidden: true as const }))(a) : a)) }, false);
    const { hidden, ...rest } = r.o;
    return setMember(r, hidden ? rest : { ...rest, hidden: true });
  };
  const remove = (r: Row) => (r.added ? commit({ ...data.overrides, added: data.overrides.added.filter((a) => a.key !== r.key) }) : setMember(r, { ...r.o, removed: true }));
  const restore = (r: Row) => {
    const rest = { ...r.o };
    delete rest.removed;
    return setMember(r, rest);
  };

  const formOf = (r: Row): FormState => {
    const e = eff(r);
    return { name: e.name, role: e.role, bio: e.bio, avatarUrl: e.avatarUrl, x: handleOf(e.social.twitter ?? ''), github: handleOf(e.social.github ?? ''), website: e.social.website ?? '', linkedin: decodeLi(e.social.linkedin ?? ''), highlights: e.highlights, memberType: r.memberType };
  };

  const socialOf = (f: FormState, prior: Social): Social => {
    const out: Social = { ...prior };
    const set = (k: keyof Social, v: string) => (v ? (out[k] = v) : delete out[k]);
    const x = handleOf(f.x);
    const gh = handleOf(f.github);
    set('twitter', x ? `https://x.com/${x}` : '');
    set('github', gh ? `https://github.com/${gh}` : '');
    set('website', f.website.trim());
    const li = f.linkedin.trim();
    set('linkedin', li === decodeLi(prior.linkedin ?? '') ? (prior.linkedin ?? '') : encodeLi(li));
    return out;
  };

  const saveEdit = (r: Row, f: FormState) => {
    const hl = f.highlights.map((h) => ({ title: h.title.trim(), ...(h.url?.trim() ? { url: h.url.trim() } : {}) })).filter((h) => h.title);
    if (r.added) {
      const a: AddedMember = { ...r.added, name: f.name.trim(), role: f.role.trim(), bio: f.bio.trim(), social: socialOf(f, r.added.social), highlights: hl, ...(f.avatarUrl ? { avatarUrl: f.avatarUrl } : {}) };
      return commit({ ...data.overrides, added: data.overrides.added.map((x) => (x.key === r.key ? a : x)) });
    }
    // 원본과 같은 값은 덮어쓰기에 넣지 않는다(최소 덮어쓰기)
    const want = socialOf(f, eff(r).social);
    const patch: Social = {};
    for (const k of ['twitter', 'github', 'website', 'linkedin'] as const) if ((want[k] ?? '') !== (r.base.social[k] ?? '')) patch[k] = want[k] ?? '';
    const o: MemberOverride = {
      ...(r.o.hidden && { hidden: true as const }),
      ...(f.name.trim() !== r.base.name && { name: f.name.trim() }),
      ...(f.role.trim() !== r.base.role && { role: f.role.trim() }),
      ...(f.bio.trim() !== r.base.bio && { bio: f.bio.trim() }),
      ...(f.avatarUrl !== r.base.avatarUrl && { avatarUrl: f.avatarUrl }),
      ...(JSON.stringify(hl) !== JSON.stringify(r.base.highlights) && { highlights: hl }),
      ...(Object.keys(patch).length && { social: patch }),
    };
    return setMember(r, o);
  };

  const saveNew = (f: FormState) => {
    const name = f.name.trim();
    if (rows.some((r) => eff(r).name.toLowerCase() === name.toLowerCase())) return setEditErr('같은 이름의 멤버가 이미 있습니다.');
    const slug = slugOf(name) || 'member';
    let key = slug;
    for (let i = 2; rows.some((r) => r.key === key); i++) key = `${slug.slice(0, 45)}-${i}`;
    if (!KEY_RE.test(key)) return setEditErr('이름에 쓸 수 없는 글자가 있습니다.');
    const hl = f.highlights.map((h) => ({ title: h.title.trim(), ...(h.url?.trim() ? { url: h.url.trim() } : {}) })).filter((h) => h.title);
    const a: AddedMember = { key, memberType: f.memberType, name, role: f.role.trim(), bio: f.bio.trim(), social: socialOf(f, {}), highlights: hl, ...(f.avatarUrl ? { avatarUrl: f.avatarUrl } : {}) };
    return commit({ ...data.overrides, added: [...data.overrides.added, a] });
  };

  if (state !== 'ok')
    return (
      <AdminShell active="team" width="list">
        {state === 'loading' ? (
          <p className="mt-[14vh] flex items-center justify-center gap-2 text-theme-text-muted"><Loader2 className="animate-spin" size={16} /> 불러오는 중</p>
        ) : state === 'error' ? (
          <LoadError
            message={loadErr}
            onRetry={() => {
              setState('loading');
              open(sessionStorage.getItem(KEY) ?? '').catch(fail);
            }}
          />
        ) : (
          <AdminLogin title="멤버 관리" notice={expired} check={loginCheck(open)} />
        )}
      </AdminShell>
    );

  const count = (t: Tab) => rows.filter((r) => (t === 'removed' ? r.removed : t === 'hidden' ? r.hidden && !r.removed : !r.hidden && !r.removed && r.memberType === t)).length;

  return (
    <AdminShell active="team" width="list">
      <PageHeader
        title="멤버 관리"
        description="가리기와 삭제는 화면에서만 빠지며, 언제든 되돌릴 수 있습니다."
      />
      <details className="-mt-3 mb-4 text-xs text-theme-text-secondary">
        <summary className="inline-block cursor-pointer rounded py-1 text-theme-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700">자세한 도움말</summary>
        <p className="mt-1 max-w-prose leading-relaxed">
          가리기는 언제든 되돌릴 수 있습니다. 삭제는 팀 페이지·홈·검색에서 빠지고, 「삭제됨」에서 복구할 수 있습니다. 둘 다 화면에서만 빠지며 원본 기록과 사진 파일은 저장소에 남습니다. 멤버는 이름으로 구분하므로 텔레그램 표시 이름이 바뀌면 설정이 풀립니다.
        </p>
      </details>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름·역할 검색" aria-label="검색" className={`${inputCls} max-w-xs`} />
        {TABS.map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`${btn} ${tab === t ? `bg-zinc-100 ${btnOnCls}` : ''}`}>{label} {count(t)}</button>
        ))}
        <button onClick={() => { setEditErr(''); setEditing('+new'); }} className={`${btnCls('primary')} ml-auto`}>멤버 추가</button>
      </div>
      {notice && (
        <div role="status" className={`mb-3 flex flex-wrap items-center gap-2 text-sm ${notice.ok ? 'text-green-700' : 'text-red-600'}`}>
          <span>{notice.text}</span>
          {notice.reload && (
            <button
              type="button"
              onClick={() =>
                fetchTeam(pw).then(
                  (d) => {
                    setData(d);
                    setNotice(null);
                  },
                  (e: unknown) => (e instanceof AuthError ? fail(e) : setNotice({ ok: false, text: '저장했습니다. 목록을 새로 불러오지 못했습니다.', reload: true })),
                )
              }
              className={btn}
            >
              다시 불러오기
            </button>
          )}
        </div>
      )}
      {editing === '+new' && (
        <div className="mb-3 rounded-md border border-theme-border bg-theme-bg">
          <p className="px-4 pt-3 font-semibold text-theme-text">멤버 추가</p>
          <Editor init={{ name: '', role: '', bio: '', avatarUrl: '', x: '', github: '', website: '', linkedin: '', highlights: [], memberType: 'contributor' }} isNew pw={pw} busy={busy} saveErr={editErr} onCancel={() => { setEditing(''); setEditErr(''); }} onSave={(f) => void saveNew(f)} onAuthError={fail} />
        </div>
      )}
      {shown.length === 0 ? (
        <p className="text-theme-text-muted">해당하는 멤버가 없습니다.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((r) => {
            const e = eff(r);
            return (
              <li key={r.key} className="rounded-md border border-theme-border bg-theme-bg">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  {e.avatarUrl ? <img src={e.avatarUrl} alt="" loading="lazy" className="h-9 w-9 rounded-full bg-zinc-200 object-cover" /> : <div className="h-9 w-9 rounded-full bg-zinc-200" />}
                  <div className="min-w-0 grow basis-[calc(100%-3.75rem)] sm:basis-0">
                    <p className="truncate font-semibold text-theme-text">{e.name}{r.hidden && !r.removed && <span className="ml-2 text-xs font-normal text-theme-text-muted">가림</span>}</p>
                    <p className="truncate text-xs text-theme-text-muted">{e.role}</p>
                  </div>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs text-theme-text-secondary">{r.source}</span>
                  {r.removed ? (
                    <button disabled={busy} onClick={() => void restore(r)} className={btn}>복구</button>
                  ) : confirmDel === r.key ? (
                    <>
                      <span className="text-xs text-red-600">{r.added ? '완전히 지울까요?' : '팀 페이지에서 영구히 가릴까요?'}</span>
                      <button disabled={busy} onClick={() => void remove(r)} className={btnCls('danger')}>삭제 확인</button>
                      <button onClick={() => setConfirmDel('')} className={btn}>취소</button>
                    </>
                  ) : (
                    <>
                      <button disabled={!KEY_RE.test(r.key)} onClick={() => { setEditErr(''); setEditing(editing === r.key ? '' : r.key); }} className={btn}>수정</button>
                      <button disabled={busy || !KEY_RE.test(r.key)} onClick={() => void toggleHidden(r)} className={btn}>{r.hidden ? '보이기' : '가리기'}</button>
                      <button disabled={!KEY_RE.test(r.key)} onClick={() => setConfirmDel(r.key)} className={btnCls('danger')}>삭제</button>
                    </>
                  )}
                </div>
                {editing === r.key && <Editor init={formOf(r)} isNew={false} pw={pw} busy={busy} saveErr={editErr} onCancel={() => { setEditing(''); setEditErr(''); }} onSave={(f) => void saveEdit(r, f)} onAuthError={fail} />}
              </li>
            );
          })}
        </ul>
      )}
      <Toast toast={toast} onClose={closeToast} />
    </AdminShell>
  );
};

export default AdminTeam;
