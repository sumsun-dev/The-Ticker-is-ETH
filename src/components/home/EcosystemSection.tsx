import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ExternalLink,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { useTranslation, Trans } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { EcosystemCategory, EcosystemCategoryInfo, EcosystemTool } from '../../types/ecosystem';
import ecosystemData from '../../data/ecosystem-tools.json';
import { ecosystemIconMap } from '../../data/ecosystemIcons';


// ponytail: 홈은 미리보기라 분야마다 HOME_LIMIT개만. 전체 목록은 /ecosystem
const HOME_LIMIT = 8;
const FEATURED_ON_HOME = new Set(['arbitrum', 'base', 'aave', 'uniswap', 'lido', 'etherscan', 'l2beat']);

const categories = ecosystemData.categories as EcosystemCategoryInfo[];
const tools = ecosystemData.tools as EcosystemTool[];

function getFaviconUrl(toolUrl: string): string {
  try {
    const { hostname } = new URL(toolUrl);
    if (!hostname) return '';
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=32`;
  } catch {
    return '';
  }
}

function handleImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  e.currentTarget.style.display = 'none';
}

const EcosystemSection: React.FC = () => {
  const { t } = useTranslation('home');
  const [activeCategory, setActiveCategory] = useState<EcosystemCategory | 'all'>('all');

  const filteredTools = useMemo(
    () =>
      (activeCategory === 'all'
        ? tools.filter((tool) => tool.highlight || FEATURED_ON_HOME.has(tool.id))
        : tools.filter((tool) => tool.category === activeCategory)
      ).slice(0, HOME_LIMIT),
    [activeCategory],
  );

  return (
    <section className="py-24 relative overflow-hidden bg-theme-bg">
      <div className="container mx-auto px-6 relative z-10">
        {/* Section Header */}
        <div className="max-w-4xl mx-auto text-center mb-16">
          <motion.span
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            className="text-brand-primary font-bold tracking-widest uppercase text-sm mb-4 block"
          >
            {t('ecosystem.badge')}
          </motion.span>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="text-3xl md:text-5xl font-bold mb-6 leading-tight text-balance"
          >
            <Trans
              i18nKey="home:ecosystem.title"
              components={{
                accent: <span className="text-brand-accent" />,
              }}
            />
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="text-theme-text-muted text-lg md:text-xl leading-relaxed"
          >
            {t('ecosystem.description')}
          </motion.p>
        </div>

        {/* Category Tabs */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="flex flex-wrap justify-center gap-3 mb-12"
        >
          <button
            onClick={() => setActiveCategory('all')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all ${
              activeCategory === 'all'
                ? 'bg-brand-primary/20 text-brand-primary border border-brand-primary/40'
                : 'bg-theme-surface text-theme-text-muted border border-theme-border-secondary hover:border-theme-border hover:text-theme-text'
            }`}
          >
            <Layers size={16} />
            {t('ecosystem.all')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all ${
                activeCategory === cat.id
                  ? 'bg-brand-primary/20 text-brand-primary border border-brand-primary/40'
                  : 'bg-theme-surface text-theme-text-muted border border-theme-border-secondary hover:border-theme-border hover:text-theme-text'
              }`}
            >
              {ecosystemIconMap[cat.icon]}
              {t(cat.labelKey, { ns: 'ecosystem' })}
            </button>
          ))}
        </motion.div>

        {/* Tool Card Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
          <AnimatePresence mode="popLayout">
            {filteredTools.map((tool) => (
              <motion.a
                key={tool.id}
                href={tool.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${tool.name}: ${t(tool.descriptionKey, { ns: 'ecosystem' })}`}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.3 }}
                className="group p-5 md:p-6 rounded-2xl border border-theme-border-secondary bg-theme-surface backdrop-blur-md hover:border-brand-primary/30 hover:-translate-y-1 transition-all"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="w-10 h-10 bg-theme-surface rounded-xl flex items-center justify-center group-hover:scale-110 transition-transform">
                    <img
                      src={getFaviconUrl(tool.url)}
                      alt={`${tool.name} logo`}
                      width={20}
                      height={20}
                      loading="lazy"
                      decoding="async"
                      onError={handleImgError}
                      className="rounded-sm"
                    />
                  </div>
                  <ExternalLink
                    size={14}
                    className="text-theme-text-muted group-hover:text-brand-primary transition-colors mt-1"
                  />
                </div>
                <h3 className="text-theme-text font-semibold text-sm md:text-base mb-1.5 text-balance">
                  {tool.name}
                </h3>
                <p className="text-theme-text-muted text-xs md:text-sm leading-relaxed line-clamp-2 font-light text-pretty">
                  {t(tool.descriptionKey, { ns: 'ecosystem' })}
                </p>
              </motion.a>
            ))}
          </AnimatePresence>
        </div>

        <div className="text-center mt-12">
          <Link
            to="/ecosystem"
            className="group inline-flex items-center gap-2 px-7 py-3 rounded-full border border-theme-border text-theme-text-secondary font-medium text-sm hover:border-brand-primary/40 hover:text-theme-text transition-all"
          >
            {t('ecosystem.viewAll')}
            <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </div>

      {/* Background Decoration */}
      <div className="absolute top-1/3 right-0 translate-x-1/2 w-96 h-96 bg-brand-accent/5 rounded-full blur-[100px]" />
    </section>
  );
};

export default EcosystemSection;
