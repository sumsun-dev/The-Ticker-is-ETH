import React, { useState } from 'react';

interface Holder {
    handle?: string;
    name: string;
    role?: string;
    avatar?: string;
}

/** 아바타 폴백용 이니셜: 핸들이 있으면 핸들 앞 두 글자, 아니면 이름 앞 두 글자 */
function initialsOf(holder: Pick<Holder, 'name' | 'handle'>): string {
    const base = (holder.handle ?? holder.name).replace(/^@/, '').trim();
    if (!base) return '?';
    // 한글 이름은 첫 글자 하나로 충분하다
    return /^[가-힣]/.test(base) ? base.slice(0, 1) : base.slice(0, 2).toUpperCase();
}

const AVATAR_COLORS = ['bg-blue-600', 'bg-emerald-600', 'bg-orange-600', 'bg-violet-600', 'bg-pink-600', 'bg-cyan-600', 'bg-indigo-500'];

/** 같은 사람은 항상 같은 색이 나오도록 문자열 해시로 고른다 */
function avatarColorOf(key: string): string {
    let hash = 0;
    for (const ch of key.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

interface AvatarProps {
    holder: Pick<Holder, 'name' | 'handle' | 'avatar' | 'role'>;
    size?: 'xs' | 'sm' | 'md' | 'lg';
    className?: string;
}

const SIZE = { xs: 'w-5 h-5 text-[9px]', sm: 'w-6 h-6 text-[10px]', md: 'w-8 h-8 text-xs', lg: 'w-10 h-10 text-sm' };

/** X 프로필 사진. 링크가 죽으면(프로필 사진 교체 등) 이니셜 원으로 떨어진다. */
const Avatar: React.FC<AvatarProps> = ({ holder, size = 'md', className = '' }) => {
    const [broken, setBroken] = useState(false);
    const label = [holder.handle ? `@${holder.handle}` : holder.name, holder.role].filter(Boolean).join(' · ');
    const base = `${SIZE[size]} rounded-full flex-none ${className}`;

    if (holder.avatar && !broken) {
        return (
            <img
                src={holder.avatar}
                alt={label}
                title={label}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setBroken(true)}
                className={`${base} object-cover bg-theme-surface`}
            />
        );
    }
    return (
        <span
            role="img"
            aria-label={label}
            title={label}
            className={`${base} inline-flex items-center justify-center font-bold text-white ${avatarColorOf(holder.handle ?? holder.name)}`}
        >
            {initialsOf(holder)}
        </span>
    );
};

export default Avatar;
