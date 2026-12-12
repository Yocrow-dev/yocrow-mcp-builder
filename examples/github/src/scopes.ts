// One OAuth scope per access level. A user granted full access holds all three.
export const SCOPES = {
  read: "github:read",
  write: "github:write",
  full: "github:admin",
} as const;
