import { useEffect } from 'react';
import { EN_PREFIX, IS_EN } from '../utils/lang';
import { seoDescription, seoTitle } from '../utils/seoText';

interface PageMeta {
    title: string;
    description?: string;
    /** 설명이 80자 미만일 때 덧붙일 페이지 종류별 한 줄 */
    descriptionHint?: string;
    /** 절대 URL 또는 사이트 루트 기준 경로(/assets/...). 생략 시 기본 OG 이미지 사용 */
    image?: string;
    /** canonical/og:url. 절대 URL 또는 경로(/contents/x). 생략 시 현재 location 사용 */
    canonical?: string;
    type?: 'website' | 'article' | 'profile' | 'video.other';
    /** article 전용. "2026.05.31" 또는 ISO 문자열 허용 */
    publishedTime?: string;
    author?: string;
    /** 검색엔진 색인 제외 (404 등) */
    noindex?: boolean;
}

const SITE_NAME = 'ECK — Ethereum Collective Korea';
/** 홈 제목. 영어판은 한국어 홈과 구분되게 (scripts/generate-seo.ts 와 같은 값) */
const HOME_TITLE = IS_EN ? `${SITE_NAME} | Korea's Ethereum research, news & community` : SITE_NAME;
export const SITE_URL = 'https://ethcollective.xyz';
const DEFAULT_IMAGE = `${SITE_URL}/assets/eck-og.png`;

/** 경로/부분 URL을 절대 URL로 정규화 */
function toAbsolute(url: string): string {
    if (!url) return DEFAULT_IMAGE;
    if (/^https?:\/\//.test(url)) return url;
    return `${SITE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

/** "2026.05.31" → "2026-05-31". 이미 ISO/하이픈 형식이면 그대로 */
function toIsoDate(date: string): string {
    if (!date) return date;
    if (date.includes('T') || date.includes('-')) return date;
    return date.replace(/\./g, '-');
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string) {
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
    }
    el.setAttribute('content', content);
}

function setLink(rel: string, href: string) {
    let el = document.head.querySelector(`link[rel="${rel}"]`);
    if (!el) {
        el = document.createElement('link');
        el.setAttribute('rel', rel);
        document.head.appendChild(el);
    }
    el.setAttribute('href', href);
}

export default function usePageMeta({
    title,
    description: rawDescription,
    descriptionHint,
    image,
    canonical,
    type = 'website',
    publishedTime,
    author,
    noindex,
}: PageMeta) {
    const description = rawDescription === undefined ? undefined : seoDescription(rawDescription, descriptionHint);
    useEffect(() => {
        const fullTitle = title ? `${seoTitle(title)} | ${SITE_NAME}` : HOME_TITLE;
        document.title = fullTitle;

        setMetaTag('property', 'og:title', fullTitle);
        setMetaTag('name', 'twitter:title', fullTitle);
        setMetaTag('property', 'og:type', type);

        const img = toAbsolute(image || DEFAULT_IMAGE);
        setMetaTag('property', 'og:image', img);
        setMetaTag('name', 'twitter:image', img);

        // 영어판 주소는 /en 이 붙는다. 사이트 경로(/roadmap)로 받은 canonical 에도 붙인다
        const url = canonical
            ? toAbsolute(IS_EN && canonical.startsWith('/') ? `${EN_PREFIX}${canonical === '/' ? '' : canonical}` : canonical)
            : `${window.location.origin}${window.location.pathname}`;
        setMetaTag('property', 'og:url', url);
        setLink('canonical', url);
        // 화면 안에서 페이지를 옮겨도 언어 짝(hreflang)이 지금 페이지를 가리키게 한다
        if (url.startsWith(SITE_URL)) {
            const path = url.slice(SITE_URL.length).replace(/^\/en(?=\/|$)/, '');
            const ko = `${SITE_URL}${path || '/'}`;
            const alternates: Record<string, string> = { ko, en: `${SITE_URL}${EN_PREFIX}${path === '/' ? '' : path}`, 'x-default': ko };
            for (const [lang, href] of Object.entries(alternates)) {
                let el = document.head.querySelector(`link[rel="alternate"][hreflang="${lang}"]`);
                // 껍데기에 없던 줄(상세 페이지 등)은 만든다
                if (!el) {
                    el = document.createElement('link');
                    el.setAttribute('rel', 'alternate');
                    el.setAttribute('hreflang', lang);
                    document.head.appendChild(el);
                }
                el.setAttribute('href', href);
            }
        }

        if (description) {
            setMetaTag('name', 'description', description);
            setMetaTag('property', 'og:description', description);
            setMetaTag('name', 'twitter:description', description);
        }

        if (type === 'article') {
            if (publishedTime) setMetaTag('property', 'article:published_time', toIsoDate(publishedTime));
            if (author) setMetaTag('property', 'article:author', author);
        }

        const robots = document.head.querySelector('meta[name="robots"]');
        if (noindex) {
            setMetaTag('name', 'robots', 'noindex, follow');
        } else if (robots) {
            robots.remove();
        }

        return () => {
            document.title = SITE_NAME;
            document.head.querySelector('meta[name="robots"]')?.remove();
        };
    }, [title, description, image, canonical, type, publishedTime, author, noindex]);
}
