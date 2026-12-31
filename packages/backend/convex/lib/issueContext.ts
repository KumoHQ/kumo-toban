export interface RawAttachment {
  _id: string;
  type: "file" | "image" | "video" | "link";
  name: string;
  storageId?: string;
  url?: string;
  mimeType?: string;
  size?: number;
}

export interface ShapedAttachment {
  _id: string;
  type: "file" | "image" | "video" | "link";
  name: string;
  signedUrl?: string;
  mimeType?: string;
  size?: number;
}

export function shapeAttachment(a: RawAttachment, signedUrl: string | null | undefined): ShapedAttachment {
  return {
    _id: a._id,
    type: a.type,
    name: a.name,
    signedUrl: a.url ?? signedUrl ?? undefined,
    mimeType: a.mimeType,
    size: a.size,
  };
}

export interface LinkedIssueRef {
  _id: string;
  identifier: string;
  title: string;
  status: string;
}

export function shapeLinkedIssue(
  rel: { type: string },
  related: LinkedIssueRef | null,
): { type: string; issue: LinkedIssueRef } | null {
  return related ? { type: rel.type, issue: related } : null;
}
