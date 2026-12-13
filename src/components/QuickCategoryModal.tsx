import React, { useMemo, useState } from 'react';
import { X, Check, Loader2, Search } from 'lucide-react';
import { Category, CategoryType } from '../types/finance';
import { CategoryIcon, ICON_CATALOG } from '../utils/icons';

interface QuickCategoryModalProps {
  isOpen: boolean;
  categoryType: CategoryType;
  existingCategories: Category[];
  onClose: () => void;
  onCreateCategory: (params: {
    name: string;
    icon: string;
    type: CategoryType;
  }) => Promise<Category>;
}

export const QuickCategoryModal: React.FC<QuickCategoryModalProps> = ({
  isOpen,
  categoryType,
  existingCategories,
  onClose,
  onCreateCategory,
}) => {
  const [name, setName] = useState('');
  const [selectedIcon, setSelectedIcon] = useState('Zap');
  const [iconQuery, setIconQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    if (!q) return ICON_CATALOG;
    return ICON_CATALOG.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q)
    );
  }, [iconQuery]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a category name.');
      return;
    }
    const duplicate = existingCategories.some(
      (c) =>
        c.type === categoryType &&
        c.isActive &&
        c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setError(`"${trimmed}" already exists in ${categoryType.toLowerCase()} categories.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onCreateCategory({
        name: trimmed,
        icon: selectedIcon,
        type: categoryType,
      });
      setName('');
      setIconQuery('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create category.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-cat-title"
    >
      <div className="w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3
              id="quick-cat-title"
              className="font-display text-sm font-bold text-slate-900 dark:text-white"
            >
              New {categoryType} Category
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Saved directly to your Google Sheet
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSave(e)}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {/* Category Name + Live Icon Preview */}
          <div className="space-y-1.5">
            <label
              htmlFor="quick-cat-name"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Category Name
            </label>
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-xl bg-slate-900 dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                <CategoryIcon name={selectedIcon} className="w-5 h-5" />
              </div>
              <input
                id="quick-cat-name"
                type="text"
                autoFocus
                maxLength={40}
                placeholder="e.g., Electricity Bill, Gym, Coffee"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>

          {/* Icon Search + Visual Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Choose Icon
              </span>
              <span className="text-[11px] text-slate-400">
                {ICON_CATALOG.find((i) => i.name === selectedIcon)?.label ||
                  selectedIcon}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={iconQuery}
                onChange={(e) => setIconQuery(e.target.value)}
                placeholder="Search icons (electricity, fuel, pharmacy…)"
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-8 pr-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
              />
            </div>

            <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-52 overflow-y-auto p-0.5">
              {filteredIcons.map((item) => {
                const active = selectedIcon === item.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    title={item.label}
                    onClick={() => setSelectedIcon(item.name)}
                    className={`min-h-[48px] rounded-xl border flex flex-col items-center justify-center gap-1 p-1.5 transition-all ${
                      active
                        ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600/20 text-white dark:text-teal-200'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <CategoryIcon name={item.name} className="w-4 h-4 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Category</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
