import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENT_MB, uploadProblem } from "@kumo-toban/backend/convex/lib/uploads";
import { useMutation } from "convex/react";
import { isVideo } from "@/components/issues/video-attachment-extension";

/** Uploads a file and attaches it to an issue. Throws, in words fit to show, when it can't. */
export function useAttachFile() {
  const generateUploadUrl = useMutation(api.attachments.generateUploadUrl);
  const addFile = useMutation(api.attachments.addFile);

  return async (issueId: Id<"issues">, file: File) => {
    // The server checks again; asking first saves sending a file it would refuse.
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw new Error(`${file.name} is larger than ${MAX_ATTACHMENT_MB} MB. Upload it elsewhere and add it as a link instead.`);
    }
    const problem = uploadProblem({ size: file.size, contentType: file.type });
    if (problem) throw new Error(`${file.name}: ${problem}`);

    const response = await fetch(await generateUploadUrl({ issueId }), {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!response.ok) throw new Error(`Could not upload ${file.name}`);
    const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };

    await addFile({
      issueId,
      storageId,
      name: file.name,
      type: file.type.startsWith("image/") ? "image" : isVideo(file.type) ? "video" : "file",
      mimeType: file.type,
      size: file.size,
    });
  };
}
