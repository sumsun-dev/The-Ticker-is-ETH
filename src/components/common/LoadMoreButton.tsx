import React from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const LoadMoreButton: React.FC<{ remaining: number; onClick: () => void }> = ({ remaining, onClick }) => {
  const { t } = useTranslation('common')
  if (remaining <= 0) return null
  return (
    <div className="flex justify-center mt-10">
      <button
        type="button"
        onClick={onClick}
        className="flex items-center gap-2 px-8 py-3 rounded-2xl bg-theme-surface border border-theme-border text-theme-text-secondary hover:text-theme-text hover:border-brand-primary/30 transition-all font-medium"
      >
        <ChevronDown size={18} />
        {t('loadMore', { count: remaining })}
      </button>
    </div>
  )
}

export default LoadMoreButton
