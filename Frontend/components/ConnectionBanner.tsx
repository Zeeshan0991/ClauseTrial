"use client";

import { useSyncExternalStore } from "react";
import { getConnection, subscribeConnection } from "@/lib/api";

export function ConnectionBanner() {
  const connection = useSyncExternalStore(
    subscribeConnection,
    getConnection,
    getConnection
  );

  if (connection !== "offline") return null;

  return (
    <div role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      The API connection was interrupted. Check that the backend is running, then try again.
    </div>
  );
}
