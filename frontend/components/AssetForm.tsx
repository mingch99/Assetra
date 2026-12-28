"use client";

import { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import type { AssetGroup, AssetType, NewAsset } from "@/types/asset";
import { searchSymbols } from "@/lib/api/symbols";
import type { SymbolSearchResult } from "@/lib/api/symbols";
import { useI18n } from "@/lib/i18n/LanguageProvider";

type AssetFormProps = {
  groups: AssetGroup[];
  onCreateGroup: (name: string) => Promise<AssetGroup>;
  onAddAsset: (asset: NewAsset) => Promise<void>;
  className?: string;
  /** When false, only the form panel is rendered (parent controls open state). */
  showTrigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Shows a back button in the panel header. */
  onBack?: () => void;
};

type FormSubmitEvent = Parameters<
  NonNullable<ComponentProps<"form">["onSubmit"]>
>[0];

// Select value for "create a group"; group ids are never this string.
const NEW_GROUP = "__new__";

export default function AssetForm({
  groups,
  onCreateGroup,
  onAddAsset,
  className = "",
  showTrigger = true,
  open,
  onOpenChange,
  onBack,
}: AssetFormProps) {
  const { t } = useI18n();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;

  function setIsOpen(next: boolean) {
    if (open === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  }

  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<SymbolSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const [formData, setFormData] = useState({
    name: "",
    symbol: "",
    type: "Stock" as AssetType,
    quantity: "",
    avgCost: "",
    groupId: "",
    newGroupName: "",
  });

  // 表單打開時自動聚焦搜尋框，會觸發 onFocus 把下拉選單展開。
  useEffect(() => {
    if (isOpen) {
      searchInputRef.current?.focus();
    }
  }, [isOpen]);

  // Click outside the panel to close (when using built-in trigger).
  useEffect(() => {
    if (!isOpen || !showTrigger) return;

    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isOpen, showTrigger]);

  // 依關鍵字向 API 查詢對應標的（debounce 300ms）。
  useEffect(() => {
    // 已選定標的時不再搜尋。
    if (formData.symbol) return;

    const query = searchQuery.trim();
    const handle = window.setTimeout(async () => {
      if (query.length < 1) {
        setSearchResults([]);
        return;
      }
      setIsSearching(true);
      try {
        const results = await searchSymbols(query);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => window.clearTimeout(handle);
  }, [searchQuery, formData.symbol]);

  const visibleResults = searchResults;

  function handleSelectAsset(asset: SymbolSearchResult) {
    setFormData({
      ...formData,
      name: asset.name,
      symbol: asset.symbol,
      type: asset.type,
    });
    setSearchQuery(`${asset.symbol} - ${asset.name}`);
    setSearchResults([]);
    setIsSearchOpen(false);
  }

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setIsSearchOpen(true);

    setFormData({
      ...formData,
      name: "",
      symbol: "",
    });
  }

  function handleSearchBlur() {
    setTimeout(() => {
      setIsSearchOpen(false);
    }, 120);
  }

  function resetForm() {
    setFormData({
      name: "",
      symbol: "",
      type: "Stock",
      quantity: "",
      avgCost: "",
      groupId: "",
      newGroupName: "",
    });
    setSearchQuery("");
    setIsSearchOpen(false);
  }

  /** Return the chosen group's id, creating the group first when the user typed a new name. */
  async function resolveGroupId(): Promise<string | null> {
    if (formData.groupId !== NEW_GROUP) return formData.groupId || null;

    const name = formData.newGroupName.trim();
    const existing = groups.find(
      (group) => group.name.toLowerCase() === name.toLowerCase()
    );
    const group = existing ?? (await onCreateGroup(name));
    // If adding the holding fails next, a retry must reuse this group, not create it again.
    setFormData((prev) => ({ ...prev, groupId: group.id, newGroupName: "" }));
    return group.id;
  }

  async function handleSubmit(e: FormSubmitEvent) {
    e.preventDefault();
    setError("");

    const quantity = Number(formData.quantity);
    const avgCost = Number(formData.avgCost);
    if (!formData.name.trim() || !formData.symbol.trim()) {
      setError(t("selectInstrument"));
      return;
    }

    if (Number.isNaN(quantity) || quantity <= 0) {
      setError(t("positionMustBePositive"));
      return;
    }

    if (Number.isNaN(avgCost) || avgCost < 0) {
      setError(t("avgPriceCannotBeNegative"));
      return;
    }

    if (formData.groupId === NEW_GROUP && !formData.newGroupName.trim()) {
      setError(t("enterGroupName"));
      return;
    }

    const normalizedSymbol = formData.symbol.trim().toUpperCase();

    try {
      await onAddAsset({
        name: formData.name.trim(),
        symbol: normalizedSymbol,
        type: formData.type,
        quantity,
        avgCost,
        currentPrice: 0,
        groupId: await resolveGroupId(),
      });
      resetForm();
      setIsOpen(false);
    } catch (submitError) {
      const message =
        submitError instanceof Error
          ? submitError.message
          : t("addAssetFailed");
      setError(message);
    }
  }

  return (
    <div ref={panelRef} className={`relative ${className}`}>
      {showTrigger && (
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="rounded-lg bg-[var(--accent)] px-5 py-3 font-semibold text-black transition hover:bg-[var(--accent-hover)]"
        >
          {isOpen ? t("closeForm") : t("addNewAsset")}
        </button>
      )}

      {isOpen && (
        <div
          className={`${
            showTrigger ? "absolute right-0 mt-3" : ""
          } z-20 w-[min(56rem,calc(100vw-3rem))] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-md`}
        >
          {!showTrigger && (
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-2xl font-semibold text-[var(--accent)]">
                {t("addNewAsset")}
              </h2>
              <div className="flex shrink-0 gap-2">
                {onBack && (
                  <button
                    type="button"
                    onClick={onBack}
                    className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted)] transition hover:text-[var(--foreground)]"
                  >
                    ← {t("back")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted)] transition hover:text-[var(--foreground)]"
                >
                  {t("close")}
                </button>
              </div>
            </div>
          )}
          {showTrigger && (
            <h2 className="mb-4 text-2xl font-semibold text-[var(--accent)]">
              {t("addNewAsset")}
            </h2>
          )}

          <form
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
            onSubmit={handleSubmit}
          >
            <div className="relative">
              <label className="mb-1 block text-sm font-medium text-[var(--muted)]">
                {t("instrument")}
              </label>
              <div className="relative">
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder={t("searchInstruments")}
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onFocus={() => setIsSearchOpen(true)}
                  onClick={() => setIsSearchOpen(true)}
                  onBlur={handleSearchBlur}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 pr-9 text-[var(--foreground)] placeholder:text-[var(--muted)]/70"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--muted)]">
                  ▾
                </span>
              </div>
              {isSearchOpen && (
                <div className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] shadow-lg">
                  {isSearching ? (
                    <div className="px-3 py-2 text-sm text-[var(--muted)]">
                      {t("searching")}
                    </div>
                  ) : visibleResults.length > 0 ? (
                    visibleResults.map((asset) => (
                      <button
                        key={`${asset.type}-${asset.symbol}`}
                        type="button"
                        // Keep focus on the input so its blur handler does not close the list.
                        onMouseDown={(e) => e.preventDefault()}
                        // Select on click, not mousedown: selecting unmounts this button, and the
                        // parent's outside-click listener (mousedown) would then treat the removed
                        // node as outside the form and close it.
                        onClick={() => handleSelectAsset(asset)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[var(--surface-2)]"
                      >
                        <span>
                          <span className="font-semibold text-[var(--foreground)]">
                            {asset.symbol}
                          </span>
                          <span className="ml-2 text-sm text-[var(--muted)]">
                            {asset.name}
                          </span>
                        </span>
                        <span className="shrink-0 rounded border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--muted)]">
                          {asset.type}
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-2 text-sm text-[var(--muted)]">
                      {searchQuery.trim()
                        ? t("searchNotFound")
                        : t("searchInstruments")}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--muted)]">
                {t("position")}
              </label>
              <input
                type="number"
                placeholder={t("enterPosition")}
                value={formData.quantity}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    quantity: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[var(--foreground)] placeholder:text-[var(--muted)]/70"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--muted)]">
                {t("avgPrice")}
              </label>
              <input
                type="number"
                placeholder={t("enterAvgPrice")}
                value={formData.avgCost}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    avgCost: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[var(--foreground)] placeholder:text-[var(--muted)]/70"
              />
            </div>

            <div>
              <label
                htmlFor="asset-form-group"
                className="mb-1 block text-sm font-medium text-[var(--muted)]"
              >
                {t("group")}
              </label>
              <select
                id="asset-form-group"
                value={formData.groupId}
                onChange={(e) =>
                  setFormData({ ...formData, groupId: e.target.value })
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[var(--foreground)]"
              >
                <option value="">{t("ungrouped")}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
                <option value={NEW_GROUP}>{t("newGroupOption")}</option>
              </select>
              {formData.groupId === NEW_GROUP && (
                <input
                  type="text"
                  autoFocus
                  aria-label={t("newGroupName")}
                  placeholder={t("newGroupName")}
                  value={formData.newGroupName}
                  onChange={(e) =>
                    setFormData({ ...formData, newGroupName: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[var(--foreground)] placeholder:text-[var(--muted)]/70"
                />
              )}
            </div>

            <button
              type="submit"
              className="rounded-lg bg-[var(--accent)] p-3 font-semibold text-black hover:bg-[var(--accent-hover)] transition md:col-span-2"
            >
              {t("addAsset")}
            </button>

            {error && (
              <p className="text-red-600 text-sm md:col-span-2">{error}</p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
