export const ok = (detail) => ({ status: "ok", detail });
export const missing = (detail, fix) => ({ status: "missing", detail, fix });
export const unknown = (detail) => ({ status: "unknown", detail });
export const notNeeded = (detail) => ({ status: "notNeeded", detail });
export const notOffered = (setting) => ({ status: "notOffered", setting });
// Someone may still bypass it
export const hidden = () => ({
  ...ok("for you. Only an admin can see who else can skip it"),
  isPartial: true,
});
