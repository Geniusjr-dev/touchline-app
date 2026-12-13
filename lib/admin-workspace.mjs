export function adminWorkspaceSections(role) {
  return [
    { id: "setup", label: "Match setup" },
    { id: "lineups", label: "Lineups" },
    { id: "live", label: "Live scoring" },
    { id: "stats", label: "Statistics" },
    { id: "events", label: "Events" },
    ...(role === "admin" ? [{ id: "admin", label: "Administration" }] : []),
  ];
}

export function activeAdminWorkspaceSection(selected, status, role) {
  const allowed = adminWorkspaceSections(role);
  if (allowed.some((section) => section.id === selected)) return selected;
  return status === "scheduled" ? "setup" : "live";
}
