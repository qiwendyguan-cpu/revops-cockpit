/**
 * Front-line managers. The dataset stores manager IDs (M-SMB, M-MM, …); these are the people behind them,
 * so every action on the WBR names a person, not a role.
 */
export const MANAGERS: Record<string, string> = {
  SMB: "Lena Park",
  MM: "Sam Ortiz",
  ENT: "Grace Liu",
  SDR: "Ben Carter",
  Partnerships: "Nadia Reyes",
  RevOps: "RevOps",
};

/** "Grace Liu (ENT manager)" */
export const managerOf = (segment: string) => `${MANAGERS[segment] ?? "Sales manager"} (${segment} manager)`;
