"use client";

import { useState } from "react";
import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";

export function MarkAllReadButton() {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function markAll() {
    setLoading(true);
    await fetch("/api/notifications/mark-read", { method: "PATCH" });
    setLoading(false);
    router.refresh();
  }

  return (
    <button
      onClick={markAll}
      disabled={loading}
      className="btn btn-outline"
    >
      <CheckCheck size={14} />
      {loading ? "Marking..." : "Mark all read"}
    </button>
  );
}
