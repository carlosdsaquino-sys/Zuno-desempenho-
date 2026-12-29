import { memo, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader } from '@/components/ui';
import { cn } from '@/lib/utils';
import { SETTINGS_CATEGORIES, type SettingsCategoryId } from '@/components/settings/categories';
import { ProfileSection } from '@/components/settings/ProfileSection';
import { SecuritySection } from '@/components/settings/SecuritySection';
import {
  AppearanceSection, NotificationsSection,
  OrganizationSection, SystemPreferencesSection,
} from '@/components/settings/PreferencesSections';
import { AboutSection } from '@/components/settings/AboutSection';
import { ActivitySection, UsersSection } from '@/components/settings/AdminSections';

const CategoryNav = memo(function CategoryNav({
  active,
  categories,
  onSelect,
}: {
  active: SettingsCategoryId;
  categories: typeof SETTINGS_CATEGORIES;
  onSelect: (id: SettingsCategoryId) => void;
}) {
  return (
    <nav aria-label="Categorias de configurações" className="sigep-panel p-2 lg:sticky lg:top-6">
      <ul className="sigep-scrollbar flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {categories.map((category) => {
          const Icon = category.icon;
          const selected = active === category.id;
          return (
            <li key={category.id} className="shrink-0 lg:shrink">
              <button
                type="button"
                onClick={() => onSelect(category.id)}
                aria-current={selected ? 'page' : undefined}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors',
                  selected
                    ? 'bg-brand-500/12 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-white'
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', selected ? 'text-brand-600 dark:text-brand-300' : 'text-slate-400 dark:text-slate-500')} />
                <span className="whitespace-nowrap lg:whitespace-normal">{category.label}</span>
                {selected && <ChevronRight className="ml-auto hidden h-3.5 w-3.5 shrink-0 text-brand-500 lg:block" />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
});

function ActiveSection({ id }: { id: SettingsCategoryId }) {
  switch (id) {
    case 'profile': return <ProfileSection />;
    case 'appearance': return <AppearanceSection />;
    case 'notifications': return <NotificationsSection />;
    case 'system': return <SystemPreferencesSection />;
    case 'users': return <UsersSection />;
    case 'organization': return <OrganizationSection />;
    case 'security': return <SecuritySection />;
    case 'activity': return <ActivitySection />;
    case 'about': return <AboutSection />;
  }
}

export function SettingsPage() {
  const { profile } = useApp();
  const [searchParams] = useSearchParams();
  const wantsAbout = searchParams.get('category') === 'about' || !!searchParams.get('highlight');
  const isAdmin = profile?.role === 'admin';
  const visibleCategories = useMemo(
    () => SETTINGS_CATEGORIES.filter((category) => !category.adminOnly || isAdmin),
    [isAdmin]
  );
  const [active, setActive] = useState<SettingsCategoryId>(wantsAbout ? 'about' : 'profile');
  useEffect(() => {
    if (wantsAbout) setActive('about');
  }, [wantsAbout]);
  const activeCategory = visibleCategories.find((c) => c.id === active) ?? visibleCategories[0];
  const activeId = activeCategory?.id ?? 'profile';

  return (
    <div className="animate-fade-in">
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start">
        <CategoryNav active={activeId} categories={visibleCategories} onSelect={setActive} />
        <div className="min-w-0 space-y-5" key={activeId}>
          <PageHeader eyebrow="Configurações" title={activeCategory?.label ?? 'Configurações'} description={activeCategory?.description} />
          <ActiveSection id={activeId} />
        </div>
      </div>
    </div>
  );
}
