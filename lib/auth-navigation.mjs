export const initialSession = { user: null, identity: 0, loading: true, error: "" };

// Token refreshes often return a new user object for the same account. Keep
// the identity stable so an already verified portal is not remounted.
export function sessionForUser(previous, user) {
  const nextUser = user || null;
  const sameIdentity = (previous.user?.id || null) === (nextUser?.id || null);
  return {
    user: sameIdentity && previous.user ? previous.user : nextUser,
    identity: previous.identity + (sameIdentity ? 0 : 1),
    loading: false,
    error: "",
  };
}

export function currentAccess(session, access) {
  return session.user && access?.identity === session.identity ? access : null;
}

export function isProtectedArea(path) {
  return /^\/(admin|team-rep)(\/|$)/.test(path || "");
}

export function withAuthDeadline(request, milliseconds = 8000) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("The access check timed out. Check your connection.")), milliseconds);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}
