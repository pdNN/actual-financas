// >>> CUSTOM: actual-financas — short owner label from Pluggy identity

type IdentityName = {
  fullName?: string | null;
  socialName?: string | null;
};

/**
 * The account name only needs to tell the couple's connections apart, so keep
 * the first name and nothing else from the identity (no document, no surname).
 */
export function ownerLabelFromIdentity(
  identity: IdentityName | null | undefined,
): string | undefined {
  const name = (identity?.socialName || identity?.fullName || '').trim();
  const first = name.split(/\s+/)[0];
  if (!first) {
    return undefined;
  }
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

// <<< CUSTOM
