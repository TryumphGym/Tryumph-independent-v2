export function isBoundedStorageGrant(
  url: string,
  baseUrl: string,
  bucket: string,
  path: string,
  deadline: number,
) {
  try {
    // Storage computes relative TTL on its clock. Check the returned expiry
    // before sharing a link that might outlast the entitlement.
    const signed = new URL(url);
    const storage = new URL(baseUrl);
    if (
      signed.origin !== storage.origin ||
      signed.username ||
      signed.password ||
      decodeURIComponent(signed.pathname) !==
        `/storage/v1/object/sign/${bucket}/${path}`
    )
      return false;
    const payload = signed.searchParams.get("token")?.split(".")[1];
    const expires = payload
      ? JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))?.exp
      : undefined;
    return (
      Number.isSafeInteger(expires) &&
      expires * 1000 <= deadline &&
      expires * 1000 > Date.now()
    );
  } catch {
    return false;
  }
}
