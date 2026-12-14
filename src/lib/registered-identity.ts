type SessionIdentity = { id: string; is_anonymous?: boolean };

export function registeredUserId(user: SessionIdentity | null | undefined) {
  return user && !user.is_anonymous ? user.id : null;
}
