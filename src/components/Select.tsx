import {
  Children, Fragment, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState,
  type ChangeEvent, type CSSProperties, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Loader2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
  text: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children' | 'onChange' | 'value'> {
  value?: string | number;
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  children?: ReactNode;
  loading?: boolean;
  error?: boolean | string;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptySearchText?: string;
}

interface MenuPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

const CLOSE_DURATION = 160;
const MENU_MAX_HEIGHT = 320;
const MENU_MIN_WIDTH = 180;
const VIEWPORT_MARGIN = 8;

function textContent(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textContent).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textContent(node.props.children);
  return '';
}

function extractOptions(children: ReactNode): SelectOption[] {
  const options: SelectOption[] = [];

  const visit = (nodes: ReactNode) => {
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return;

      if (child.type === 'option') {
        const props = child.props as { value?: string | number; children?: ReactNode; disabled?: boolean; label?: string };
        const value = props.value === undefined ? textContent(props.children) : String(props.value ?? '');
        options.push({
          value,
          label: props.children ?? props.label ?? value,
          disabled: props.disabled,
          text: props.label ?? textContent(props.children) ?? value,
        });
      } else if (child.type === Fragment) {
        visit((child.props as { children?: ReactNode }).children);
      }
    });
  };

  visit(children);
  return options;
}

function emitChange(value: string, name?: string): ChangeEvent<HTMLSelectElement> {
  const target = { value, name: name ?? '', type: 'select-one' } as HTMLSelectElement;
  return { target, currentTarget: target } as ChangeEvent<HTMLSelectElement>;
}

function firstEnabledIndex(options: SelectOption[]): number {
  const index = options.findIndex((option) => !option.disabled);
  return index === -1 ? 0 : index;
}

function lastEnabledIndex(options: SelectOption[]): number {
  for (let i = options.length - 1; i >= 0; i -= 1) if (!options[i].disabled) return i;
  return 0;
}

function nextEnabledIndex(options: SelectOption[], current: number, direction: 1 | -1): number {
  if (options.length === 0) return 0;
  let next = current;
  for (let count = 0; count < options.length; count += 1) {
    next = (next + direction + options.length) % options.length;
    if (!options[next]?.disabled) return next;
  }
  return current;
}

export function Select({
  value,
  onChange,
  children,
  className,
  disabled = false,
  loading = false,
  error,
  searchable = false,
  searchPlaceholder = 'Pesquisar...',
  emptySearchText,
  placeholder,
  name,
  id,
  required,
  autoFocus,
  title,
  'aria-label': ariaLabel,
  'aria-busy': ariaBusy,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  onKeyDown,
  onFocus,
  onBlur,
  onClick,
}: SelectProps) {
  const generatedId = useId();
  const controlId = id ?? `select-${generatedId}`;
  const menuId = `${controlId}-menu`;
  const optionId = (index: number) => `${controlId}-option-${index}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [search, setSearch] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<MenuPosition>({ left: 0, top: 0, width: 0, maxHeight: MENU_MAX_HEIGHT });

  const options = useMemo(() => extractOptions(children), [children]);
  const currentValue = value === undefined || value === null ? '' : String(value);
  const selected = options.find((option) => option.value === currentValue);
  const inactive = disabled || loading;
  const filteredOptions = useMemo(() => {
    const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
    const query = normalize(search);
    if (!searchable || !query) return options;
    return options.filter((option) => normalize(`${option.text} ${option.value}`).includes(query));
  }, [options, search, searchable]);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const closeMenu = useCallback((focusTrigger = false) => {
    if (!open && !closing) return;
    setOpen(false);
    setClosing(true);
    setSearch('');
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setClosing(false);
      closeTimerRef.current = null;
    }, CLOSE_DURATION);
    if (focusTrigger) triggerRef.current?.focus();
  }, [clearCloseTimer, closing, open]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const margin = VIEWPORT_MARGIN;
    const availableWidth = Math.max(1, viewportWidth - margin * 2);
    const width = Math.min(Math.max(rect.width, MENU_MIN_WIDTH), availableWidth);
    const left = Math.max(margin, Math.min(rect.left, viewportWidth - width - margin));
    const spaceBelow = viewportHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const measuredHeight = menuRef.current?.scrollHeight ?? 0;
    const estimatedHeight = measuredHeight > 0 ? measuredHeight : 180;
    const placeAbove = spaceBelow < Math.min(estimatedHeight, MENU_MAX_HEIGHT) + 4 && spaceAbove > spaceBelow;
    const availableHeight = Math.max(1, (placeAbove ? spaceAbove : spaceBelow) - 4);
    const maxHeight = Math.max(1, Math.min(MENU_MAX_HEIGHT, availableHeight, viewportHeight - margin * 2));
    const menuHeight = Math.min(estimatedHeight, maxHeight);
    let top = placeAbove ? rect.top - menuHeight - 4 : rect.bottom + 4;
    top = Math.max(margin, Math.min(top, viewportHeight - menuHeight - margin));
    setMenuPosition((prev) =>
      prev && prev.left === left && prev.top === top && prev.width === width && prev.maxHeight === maxHeight
        ? prev
        : { left, top, width, maxHeight }
    );
  }, []);

  const openMenu = useCallback(() => {
    if (inactive) return;
    clearCloseTimer();
    setClosing(false);
    setSearch('');
    const selectedIndex = options.findIndex((option) => option.value === currentValue && !option.disabled);
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex(options));
    // Position before paint to avoid a flash at (0,0).
    updatePosition();
    setOpen(true);
  }, [clearCloseTimer, currentValue, inactive, options, updatePosition]);

  const choose = useCallback((option: SelectOption | undefined) => {
    if (!option || option.disabled || inactive) return;
    onChange?.(emitChange(option.value, name));
    setSearch('');
    closeMenu(true);
  }, [closeMenu, inactive, name, onChange]);

  const moveHighlight = useCallback((direction: 1 | -1) => {
    setHighlightedIndex((current) => nextEnabledIndex(filteredOptions, current, direction));
  }, [filteredOptions]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  useEffect(() => {
    if (!open && !closing) return;
    const handler = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [closeMenu, closing, open]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const animationFrame = window.requestAnimationFrame(() => updatePosition());
    let scrollFrame = 0;
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node) || scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        updatePosition();
      });
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [filteredOptions.length, open, search, updatePosition]);

  useEffect(() => {
    if (!open || !searchable) return;
    searchRef.current?.focus();
  }, [open, searchable]);

  useEffect(() => {
    setHighlightedIndex((current) => Math.min(current, Math.max(0, filteredOptions.length - 1)));
  }, [filteredOptions.length]);

  useEffect(() => {
    if (search) setHighlightedIndex(0);
  }, [search]);

  useEffect(() => {
    if (!open || filteredOptions.length === 0) return;
    const list = listRef.current;
    const highlighted = document.getElementById(optionId(highlightedIndex));
    if (!list || !highlighted) return;

    // Scroll only inside the menu; never move the page or shift the trigger.
    const listRect = list.getBoundingClientRect();
    const highlightedRect = highlighted.getBoundingClientRect();
    if (highlightedRect.top < listRect.top) list.scrollTop -= listRect.top - highlightedRect.top;
    else if (highlightedRect.bottom > listRect.bottom) list.scrollTop += highlightedRect.bottom - listRect.bottom;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightedIndex, open, filteredOptions.length]);

  useEffect(() => {
    if (inactive && open) closeMenu();
  }, [closeMenu, inactive, open]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>, inSearch = false) => {
    switch (event.key) {
      case 'Escape':
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        break;
      case 'Enter':
        event.preventDefault();
        event.stopPropagation();
        if (!open) openMenu();
        else choose(filteredOptions[highlightedIndex]);
        break;
      case ' ':
      case 'Spacebar':
        if (inSearch) return;
        event.preventDefault();
        event.stopPropagation();
        if (!open) openMenu();
        else choose(filteredOptions[highlightedIndex]);
        break;
      case 'ArrowDown':
        event.preventDefault();
        event.stopPropagation();
        if (!open) openMenu();
        else moveHighlight(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        event.stopPropagation();
        if (!open) openMenu();
        else moveHighlight(-1);
        break;
      case 'Home':
        if (inSearch || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setHighlightedIndex(firstEnabledIndex(filteredOptions));
        break;
      case 'End':
        if (inSearch || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setHighlightedIndex(lastEnabledIndex(filteredOptions));
        break;
      case 'Tab':
        if (open) closeMenu();
        break;
      default:
        break;
    }
  };

  const menuStyle: CSSProperties = {
    left: menuPosition.left,
    top: menuPosition.top,
    width: menuPosition.width,
    maxHeight: menuPosition.maxHeight,
  };

  const renderMenu = () => {
    if (!open && !closing) return null;
    if (typeof document === 'undefined') return null;
    return createPortal(
      <div
        ref={menuRef}
        id={menuId}
        role="listbox"
        aria-label={ariaLabel ? `${ariaLabel} opções` : 'Opções disponíveis'}
        className={cn(
          'fixed z-[80] flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 text-slate-700 shadow-2xl dark:border-white/10 dark:bg-[#101014]/95 dark:text-slate-200',
          open ? 'animate-scale-in' : 'animate-scale-out',
        )}
        style={menuStyle}
      >
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/60 to-transparent" />
        {searchable && (
          <div className="shrink-0 border-b border-slate-100 p-2 dark:border-white/[0.07]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => handleKeyDown(event, true)}
                placeholder={searchPlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:placeholder:text-slate-500"
                aria-label="Pesquisar opções"
              />
            </div>
          </div>
        )}
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-1" role="presentation">
          {filteredOptions.length === 0 ? (
            <p className="px-3 py-3 text-center text-xs text-slate-500 dark:text-slate-400">{search ? (emptySearchText ?? 'Nenhum resultado encontrado.') : 'Nenhuma opção disponível.'}</p>
          ) : filteredOptions.map((option, index) => {
            const isSelected = option.value === currentValue;
            const isHighlighted = index === highlightedIndex;
            return (
              <button
                key={`${option.value}-${index}`}
                id={optionId(index)}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={option.disabled}
                onMouseEnter={() => { if (!option.disabled) setHighlightedIndex(index); }}
                onClick={(event) => { event.stopPropagation(); choose(option); }}
                onKeyDown={(event) => handleKeyDown(event)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors',
                  isSelected
                    ? 'bg-brand-50 font-medium text-brand-700 ring-1 ring-inset ring-brand-200/70 dark:bg-brand-500/15 dark:text-white dark:ring-brand-500/25'
                    : 'text-slate-700 dark:text-slate-200',
                  isHighlighted && !isSelected && !option.disabled ? 'bg-brand-50/80 text-brand-700 dark:bg-brand-500/10 dark:text-brand-100' : '',
                  option.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer hover:bg-brand-50/80 hover:text-brand-700 dark:hover:bg-brand-500/10 dark:hover:text-brand-100',
                )}
              >
                <span className="min-w-0 flex-1 whitespace-normal break-words leading-snug">{option.label}</span>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-300" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>,
      document.body,
    );
  };

  return (
    <div ref={rootRef} className="w-full min-w-0">
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        role="combobox"
        disabled={inactive}
        autoFocus={autoFocus}
        title={title}
        name={name}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-activedescendant={open && filteredOptions.length > 0 ? optionId(highlightedIndex) : undefined}
        aria-autocomplete={searchable ? 'list' : 'none'}
        aria-required={required || undefined}
        aria-invalid={!!error || undefined}
        aria-busy={loading || ariaBusy || undefined}
        data-value={currentValue}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition-[background-color,border-color,color,box-shadow] dark:bg-white/[0.04] dark:text-white',
          'focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:focus:border-brand-400/60 dark:focus:ring-brand-500/25',
          'disabled:cursor-not-allowed disabled:opacity-60',
          error ? 'border-red-400 dark:border-red-500' : 'border-slate-200 dark:border-white/10',
          open ? 'border-brand-500 ring-2 ring-brand-500/20 dark:border-brand-400/60 dark:ring-brand-500/25' : '',
          className,
        )}
        onClick={(event) => {
          onClick?.(event as unknown as React.MouseEvent<HTMLSelectElement>);
          if (open) closeMenu();
          else openMenu();
        }}
        onKeyDown={(event) => { handleKeyDown(event); onKeyDown?.(event as unknown as KeyboardEvent<HTMLSelectElement>); }}
        onFocus={(event) => onFocus?.(event as unknown as React.FocusEvent<HTMLSelectElement>)}
        onBlur={(event) => onBlur?.(event as unknown as React.FocusEvent<HTMLSelectElement>)}
      >
        <span className={cn('min-w-0 flex-1 truncate text-left', !selected && 'text-slate-400 dark:text-slate-500')}>
          {selected?.label ?? placeholder ?? 'Selecione...'}
        </span>
        {loading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600 dark:text-brand-300" aria-hidden="true" /> : (
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform', open ? 'rotate-180' : '')} aria-hidden="true" />
        )}
      </button>
      {typeof error === 'string' && error && <span className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>}
      {renderMenu()}
    </div>
  );
}
