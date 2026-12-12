// One OAuth scope per access level. A user granted full access holds all three.
export const SCOPES = {
  read: "saas:read",
  write: "saas:write",
  full: "saas:admin",
} as const;
