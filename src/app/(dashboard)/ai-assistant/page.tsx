"use client";

import { useEffect } from "react";
import { AiAssistantWorkspace } from "@/modules/ai-assistant/components/AiAssistantWorkspace";

export default function AiAssistantPage() {
  useEffect(() => {
    const mainEl = document.querySelector("main");
    if (mainEl) {
      const originalOverflow = mainEl.style.overflow;
      const originalPadding = mainEl.style.padding;
      mainEl.style.overflow = "hidden";
      mainEl.style.padding = "12px";
      return () => {
        mainEl.style.overflow = originalOverflow;
        mainEl.style.padding = originalPadding;
      };
    }
  }, []);

  return (
    <div className="h-full w-full">
      <AiAssistantWorkspace />
    </div>
  );
}
