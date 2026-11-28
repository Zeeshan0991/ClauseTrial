"use client";

export function usePortfolio() {
  // The dashboard page loads the actual portfolio data. Keep the sidebar
  // review counter at zero until a dedicated portfolio summary is available.
  return { stats: { fields_needing_review: 0 } };
}
