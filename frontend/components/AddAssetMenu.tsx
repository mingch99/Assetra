"use client";

import { useEffect, useRef, useState } from "react";
import AssetForm from "@/components/AssetForm";
import ImportCsvPanel from "@/components/ImportCsvPanel";
import type { ImportResult } from "@/lib/api/assets";
import { useI18n } from "@/lib/i18n/LanguageProvider";
import type { AssetGroup, NewAsset } from "@/types/asset";

type AddAssetMenuProps = {
  groups: AssetGroup[];
  onCreateGroup: (name: string) => Promise<AssetGroup>;
  onAddAsset: (asset: NewAsset) => Promise<void>;
  onImportCsv: (csv: string) => Promise<ImportResult>;
};

// Under the "+" button. Below lg the button can wrap to the left edge, so panels are
// centered under the whole toolbar instead (AssetTable positions it) to stay on screen.
const PANEL_POSITION =
  "absolute left-1/2 top-full mt-3 -translate-x-1/2 lg:left-auto lg:right-0 lg:translate-x-0";

export default function AddAssetMenu({
  groups,
  onCreateGroup,
  onAddAsset,
  onImportCsv,
}: AddAssetMenuProps) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<"closed" | "menu" | "form" | "csv">("closed");

  useEffect(() => {
    if (view === "closed") return;

    function handleOutsideClick(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current && !rootRef.current.contains(target)) {
        setView("closed");
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [view]);

  return (
    <div ref={rootRef} className="flex flex-wrap items-start gap-3 lg:relative">
      <button
        type="button"
        aria-label={t("addAssetMenu")}
        aria-expanded={view === "menu"}
        onClick={() => setView(view === "closed" ? "menu" : "closed")}
        className="flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--accent)] text-2xl font-semibold leading-none text-black transition hover:bg-[var(--accent-hover)]"
      >
        {view === "closed" ? "+" : "×"}
      </button>

      {view === "menu" && (
        <div
          className={`${PANEL_POSITION} z-30 w-56 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-lg`}
        >
          <button
            type="button"
            onClick={() => setView("form")}
            className="block w-full px-4 py-3 text-left text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-2)] hover:text-[var(--accent)]"
          >
            {t("addNewAsset")}
          </button>
          <button
            type="button"
            onClick={() => setView("csv")}
            className="block w-full border-t border-[var(--border)] px-4 py-3 text-left text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-2)] hover:text-[var(--accent)]"
          >
            {t("importCsv")}
          </button>
        </div>
      )}

      {view === "form" && (
        <div className={`${PANEL_POSITION} z-20`}>
          <AssetForm
            groups={groups}
            onCreateGroup={onCreateGroup}
            onAddAsset={onAddAsset}
            showTrigger={false}
            open
            onOpenChange={(open) => setView(open ? "form" : "closed")}
            onBack={() => setView("menu")}
          />
        </div>
      )}

      {view === "csv" && (
        <div className={`${PANEL_POSITION} z-20`}>
          <ImportCsvPanel
            onImport={onImportCsv}
            onBack={() => setView("menu")}
            onClose={() => setView("closed")}
          />
        </div>
      )}
    </div>
  );
}
