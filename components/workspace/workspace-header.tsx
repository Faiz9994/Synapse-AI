"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { AiMagicIcon } from "@hugeicons/core-free-icons";

export function WorkspaceHeaderActions({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={onOpen}
        aria-pressed={open}
        className="workspace-ai-button flex h-9 items-center gap-2 rounded-xl border border-[#9ce43e] bg-[#a7f33e] px-3 text-xs font-bold text-zinc-950 shadow-[2px_3px_0_#17171d] hover:bg-[#98e62f]"
      >
        <HugeiconsIcon icon={AiMagicIcon} size={17} />
        AI Agent
      </button>
    </div>
  );
}
