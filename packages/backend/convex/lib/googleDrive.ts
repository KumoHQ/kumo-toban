/**
 * Google Drive API helper for workspace document management.
 *
 * Uses the Drive REST API v3 directly with fetch + Web Crypto API for JWT auth.
 * No Node.js-specific imports at module level so the Convex bundler can analyze
 * this file in any runtime context.
 */

// ─── Auth ──────────────────────────────────────────────────────────────────

type DriveCredentials = { email: string; key: string; impersonateEmail?: string };

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";

/** Cache access tokens per service account email for their lifetime. */
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

function base64url(input: Uint8Array | string): string {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  // Convert to base64 then make URL-safe
  let base64 = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < len ? bytes[i + 1]! : 0;
    const c = i + 2 < len ? bytes[i + 2]! : 0;
    const triplet = (a << 16) | (b << 8) | c;
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    base64 += chars[(triplet >> 18) & 0x3f];
    base64 += chars[(triplet >> 12) & 0x3f];
    base64 += i + 1 < len ? chars[(triplet >> 6) & 0x3f] : "=";
    base64 += i + 2 < len ? chars[triplet & 0x3f] : "=";
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Parse a PEM-encoded private key and import it as a CryptoKey for RS256 signing.
 */
async function importPrivateKey(pem: string): Promise<CryptoKey> {
  const pemBody = pem
    .replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----/g, "")
    .replace(/-----END (?:RSA )?PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");

  const binaryString = atob(pemBody);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  return await crypto.subtle.importKey(
    "pkcs8",
    bytes.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/**
 * Create a signed JWT and exchange it for a Google OAuth2 access token.
 * Caches tokens until 60 s before expiry.
 */
async function getAccessToken(
  email: string,
  privateKey: string,
  impersonateEmail?: string,
): Promise<string> {
  const cacheKey = impersonateEmail ? `${email}:${impersonateEmail}` : email;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.token;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims: Record<string, string | number> = {
    iss: email,
    scope: "https://www.googleapis.com/auth/drive",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  };
  if (impersonateEmail) {
    claims.sub = impersonateEmail;
  }
  const payload = base64url(JSON.stringify(claims));

  const signInput = `${header}.${payload}`;
  const key = await importPrivateKey(privateKey);
  const signatureBuffer = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signInput),
  );
  const signature = base64url(new Uint8Array(signatureBuffer));

  const jwt = `${signInput}.${signature}`;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${text}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };

  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  });

  return data.access_token;
}

async function authHeaders(
  creds: DriveCredentials,
): Promise<Record<string, string>> {
  const token = await getAccessToken(creds.email, creds.key, creds.impersonateEmail);
  return { Authorization: `Bearer ${token}` };
}

// ─── Folder Operations ─────────────────────────────────────────────────────

export async function createFolder(
  credentials: DriveCredentials,
  parentId: string | null,
  name: string,
): Promise<{ id: string }> {
  const headers = await authHeaders(credentials);
  const res = await fetch(`${DRIVE_API}/files?fields=id`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: parentId ? [parentId] : undefined,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to create folder (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { id: string };
  if (!data.id) throw new Error("Failed to create folder in Google Drive");
  return { id: data.id };
}

/** Find a folder by exact name under a parent; null when absent. */
export async function findFolder(
  credentials: DriveCredentials,
  parentId: string,
  name: string,
): Promise<{ id: string } | null> {
  const headers = await authHeaders(credentials);
  const escaped = name.replace(/[\\']/g, "\\$&");
  const q = encodeURIComponent(
    `name = '${escaped}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const res = await fetch(`${DRIVE_API}/files?q=${q}&fields=files(id)&pageSize=1`, { headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to search folder (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files && data.files.length > 0 ? { id: data.files[0].id } : null;
}

/**
 * Find a folder by exact name under a parent, creating it if missing.
 */
export async function findOrCreateFolder(
  credentials: DriveCredentials,
  parentId: string,
  name: string,
): Promise<{ id: string }> {
  return (await findFolder(credentials, parentId, name)) ?? createFolder(credentials, parentId, name);
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  md5Checksum?: string;
  size?: string;
}

/** Every non-trashed child of a folder (paginated). */
export async function listFiles(
  credentials: DriveCredentials,
  parentId: string,
): Promise<DriveFileMeta[]> {
  const headers = await authHeaders(credentials);
  const q = encodeURIComponent(`'${parentId}' in parents and trashed = false`);
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;
  do {
    const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const res = await fetch(
      `${DRIVE_API}/files?q=${q}&fields=nextPageToken,files(id,name,mimeType,parents,md5Checksum,size)&pageSize=1000${page}`,
      { headers },
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to list folder (${res.status}): ${text}`);
    }
    const data = (await res.json()) as { files?: DriveFileMeta[]; nextPageToken?: string };
    files.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return files;
}

export async function getFileMeta(
  credentials: DriveCredentials,
  fileId: string,
): Promise<DriveFileMeta | null> {
  const headers = await authHeaders(credentials);
  const res = await fetch(`${DRIVE_API}/files/${fileId}?fields=id,name,mimeType,parents`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to read file (${res.status}): ${text}`);
  }
  return (await res.json()) as DriveFileMeta;
}

/** Re-parent a file (Drive v3: addParents/removeParents on update). */
export async function moveFile(
  credentials: DriveCredentials,
  fileId: string,
  toParentId: string,
  fromParentIds: string[],
): Promise<void> {
  const headers = await authHeaders(credentials);
  const remove = fromParentIds.length ? `&removeParents=${encodeURIComponent(fromParentIds.join(","))}` : "";
  const res = await fetch(
    `${DRIVE_API}/files/${fileId}?addParents=${encodeURIComponent(toParentId)}${remove}&fields=id`,
    { method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: "{}" },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to move file (${res.status}): ${text}`);
  }
}

// ─── File Creation ─────────────────────────────────────────────────────────

const GOOGLE_DOC_MIME_TYPES = {
  document: "application/vnd.google-apps.document",
  spreadsheet: "application/vnd.google-apps.spreadsheet",
  presentation: "application/vnd.google-apps.presentation",
} as const;

export type GoogleDocType = keyof typeof GOOGLE_DOC_MIME_TYPES;

export async function createGoogleFile(
  credentials: DriveCredentials,
  parentId: string,
  name: string,
  type: GoogleDocType,
): Promise<{ id: string; url: string; mimeType: string }> {
  const mimeType = GOOGLE_DOC_MIME_TYPES[type];
  const headers = await authHeaders(credentials);

  const res = await fetch(`${DRIVE_API}/files?fields=id,webViewLink`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      mimeType,
      parents: [parentId],
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to create file (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { id: string; webViewLink: string };
  if (!data.id || !data.webViewLink) {
    throw new Error("Failed to create file in Google Drive");
  }

  return { id: data.id, url: data.webViewLink, mimeType };
}

// ─── File Upload ───────────────────────────────────────────────────────────

export async function uploadFile(
  credentials: DriveCredentials,
  parentId: string,
  name: string,
  mimeType: string,
  content: Uint8Array,
): Promise<{ id: string; url: string; size: number }> {
  const headers = await authHeaders(credentials);

  // Multipart upload: metadata + file content
  const boundary = `----ConvexUpload${Date.now()}`;
  const metadata = JSON.stringify({ name, parents: [parentId] });
  const encoder = new TextEncoder();

  const prefix = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
  );
  const mediaHeader = encoder.encode(
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
  );
  const suffix = encoder.encode(`\r\n--${boundary}--`);

  // Concatenate all parts into a single Uint8Array
  const body = new Uint8Array(
    prefix.length + mediaHeader.length + content.length + suffix.length,
  );
  body.set(prefix, 0);
  body.set(mediaHeader, prefix.length);
  body.set(content, prefix.length + mediaHeader.length);
  body.set(suffix, prefix.length + mediaHeader.length + content.length);

  const res = await fetch(
    `${UPLOAD_API}/files?uploadType=multipart&fields=id,webViewLink,size`,
    {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to upload file (${res.status}): ${text}`);
  }

  const data = (await res.json()) as {
    id: string;
    webViewLink: string;
    size?: string;
  };
  if (!data.id || !data.webViewLink) {
    throw new Error("Failed to upload file to Google Drive");
  }

  return {
    id: data.id,
    url: data.webViewLink,
    size: parseInt(data.size ?? "0", 10),
  };
}

/** Raw bytes of a binary file (not Google Docs — use exportFileContent for those). */
export async function downloadFile(
  credentials: DriveCredentials,
  fileId: string,
): Promise<Uint8Array> {
  const headers = await authHeaders(credentials);
  const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, { headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to download file (${res.status}): ${text}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

// ─── File Rename ──────────────────────────────────────────────────────────

export async function renameFile(
  credentials: DriveCredentials,
  fileId: string,
  newName: string,
): Promise<void> {
  const headers = await authHeaders(credentials);
  const res = await fetch(`${DRIVE_API}/files/${fileId}`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ name: newName }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to rename file (${res.status}): ${text}`);
  }
}

// ─── Sharing ───────────────────────────────────────────────────────────────

type DriveRole = "reader" | "commenter" | "writer";

export async function shareFile(
  credentials: DriveCredentials,
  fileId: string,
  email: string,
  role: DriveRole,
): Promise<void> {
  const headers = await authHeaders(credentials);

  const res = await fetch(
    `${DRIVE_API}/files/${fileId}/permissions?sendNotificationEmail=false`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "user",
        role,
        emailAddress: email,
      }),
    },
  );

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to share file (${res.status}): ${text}`);
  }
}

// ─── Sharing (anyone with link) ────────────────────────────────────────────

export async function shareFileWithAnyone(
  credentials: DriveCredentials,
  fileId: string,
  role: "reader" | "writer",
): Promise<void> {
  const headers = await authHeaders(credentials);

  const res = await fetch(`${DRIVE_API}/files/${fileId}/permissions`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "anyone", role }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to share file publicly (${res.status}): ${text}`);
  }
}

// ─── Deletion ──────────────────────────────────────────────────────────────

export async function deleteFile(
  credentials: DriveCredentials,
  fileId: string,
): Promise<void> {
  const headers = await authHeaders(credentials);
  const res = await fetch(`${DRIVE_API}/files/${fileId}`, {
    method: "DELETE",
    headers,
  });

  // 204 No Content = success, 404 = already gone — both fine
  if (!res.ok && res.status !== 404) {
    const text = await res.text();
    throw new Error(`Failed to delete file (${res.status}): ${text}`);
  }
}

// ─── Content Export (for AI knowledge base) ────────────────────────────────

export async function exportFileContent(
  credentials: DriveCredentials,
  fileId: string,
  mimeType: string,
): Promise<string> {
  const headers = await authHeaders(credentials);

  if (mimeType.startsWith("application/vnd.google-apps.")) {
    const res = await fetch(
      `${DRIVE_API}/files/${fileId}/export?mimeType=text/plain`,
      { headers },
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Failed to export file (${res.status}): ${text}`);
    }
    return await res.text();
  }

  const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, {
    headers,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to download file (${res.status}): ${text}`);
  }
  return await res.text();
}
