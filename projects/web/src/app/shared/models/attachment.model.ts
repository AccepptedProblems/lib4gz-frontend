/** Only `IMAGE` today; the server's attachment kind leaves room for video later. */
export type AttachmentKind = 'IMAGE';

/** A photo the server checked, redrew and stored. Only ready ones are ever sent, so `url` is always set. */
export interface AttachmentResponse {
  id: string;
  kind: AttachmentKind;
  contentType: string;
  sizeBytes: number;
  /** A viewing link that works until `urlExpiresAt`. */
  url: string;
  urlExpiresAt: number;
  createdAt: number;
}

/** The answer to an upload: the attachment, and the caller's submission it joined (created as a draft when none existed). */
export interface AttachmentUploadResponse {
  submissionId: string;
  attachment: AttachmentResponse;
}
