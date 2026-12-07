import React from "react";
import { Minus, Square, X, Plus } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import logoMark from "../assets/logo-mark.png";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");

const run = async (label: string, fn: (w: ReturnType<typeof getCurrentWindow>) => Promise<unknown>) => {
  try {
    await fn(getCurrentWindow());
  } catch (e) {
    console.error(`Window ${label} error:`, e);
  }
};

const minimize = () => run("minimize", (w) => w.minimize());
const toggleMaximize = () => run("toggleMaximize", (w) => w.toggleMaximize());
const close = () => run("close", (w) => w.close());

interface TitleBarProps {
  /** True once a license key has been confirmed on this PC. Shows the "Active" pill. */
  licensed?: boolean;
  /** Whole days left of the free trial while it runs (no license yet). Shows the "Free trial" pill. */
  trialDaysLeft?: number;
  /** Opens the license dialog (the pill is a button). */
  onOpenLicense?: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({ licensed = false, trialDaysLeft, onOpenLicense }) => {
  return (
    <div
      data-tauri-drag-region
      className="h-12 w-full flex items-center justify-between pl-5 select-none bg-[var(--bg-panel)] z-50 text-[var(--text-secondary)]"
    >
      {/* Left: App Logo + Title */}
      <div className="flex items-center gap-3 pointer-events-none">
        {/* The BoltGrab mark (bolt + arrow) with its background removed, drawn in the text colour: black in the light theme. */}
        <span
          aria-hidden="true"
          className="block h-6 w-6 bg-[var(--text-primary)]"
          style={{
            WebkitMaskImage: `url(${logoMark})`,
            maskImage: `url(${logoMark})`,
            WebkitMaskSize: "contain",
            maskSize: "contain",
            WebkitMaskRepeat: "no-repeat",
            maskRepeat: "no-repeat",
            WebkitMaskPosition: "center",
            maskPosition: "center",
          }}
        />
        <span className="text-[13px] text-[var(--text-primary)]">
          BoltGrab <span className="text-[var(--text-secondary)]">1.0</span>
        </span>
        {licensed && (
          <button
            type="button"
            onClick={onOpenLicense}
            title="License active on this PC. Click for details."
            data-tauri-drag-region="false"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500 transition hover:bg-emerald-500/20"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            License active
          </button>
        )}
        {!licensed && trialDaysLeft !== undefined && (
          <button
            type="button"
            onClick={onOpenLicense}
            title="Your free trial gives you everything in BoltGrab Pro. Click to enter a license key or buy."
            data-tauri-drag-region="false"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 transition hover:bg-amber-500/20"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
            Free trial: {trialDaysLeft} {trialDaysLeft === 1 ? "day" : "days"} left
          </button>
        )}
      </div>

      {/* Middle Draggable Area */}
      <div data-tauri-drag-region className="flex-1 h-full cursor-default" />

      {/* Right: Window Controls (platform specific) */}
      <div className="flex items-center h-full relative pointer-events-auto" data-tauri-drag-region="false">
        {isMac ? (
          /* macOS: traffic-light dots */
          <div className="group flex items-center gap-2 pr-5">
            <button
              type="button"
              onClick={close}
              title="Close"
              className="w-3 h-3 rounded-full bg-[#FF5F57] flex items-center justify-center text-black/60 cursor-pointer"
            >
              <X className="w-2 h-2 opacity-0 group-hover:opacity-100" strokeWidth={3} />
            </button>
            <button
              type="button"
              onClick={minimize}
              title="Minimize"
              className="w-3 h-3 rounded-full bg-[#FEBC2E] flex items-center justify-center text-black/60 cursor-pointer"
            >
              <Minus className="w-2 h-2 opacity-0 group-hover:opacity-100" strokeWidth={3} />
            </button>
            <button
              type="button"
              onClick={toggleMaximize}
              title="Zoom"
              className="w-3 h-3 rounded-full bg-[#28C840] flex items-center justify-center text-black/60 cursor-pointer"
            >
              <Plus className="w-2 h-2 opacity-0 group-hover:opacity-100" strokeWidth={3} />
            </button>
          </div>
        ) : (
          /* Windows / Linux: minimize, maximize, close */
          <div className="flex items-center h-full">
            <button
              type="button"
              onClick={minimize}
              title="Minimize"
              className="w-12 h-full flex items-center justify-center text-amber-400 hover:bg-amber-400/15 transition-colors cursor-pointer"
            >
              <Minus className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={toggleMaximize}
              title="Maximize"
              className="w-12 h-full flex items-center justify-center text-emerald-400 hover:bg-emerald-400/15 transition-colors cursor-pointer"
            >
              <Square className="w-4 h-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={close}
              title="Close"
              className="w-12 h-full flex items-center justify-center text-rose-500 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
