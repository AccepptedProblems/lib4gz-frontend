/** Where the signed-in person stands in the course an invite link opens. */
export type InviteStanding = 'NEW' | 'PENDING' | 'ACTIVE' | 'REJECTED' | 'INACTIVE';

/** `POST /v1/courses/{courseId}/invite-link`. The page address is built on the frontend. */
export interface InviteLinkResponse {
  token: string;
}

/** `GET /v1/invites/{token}`, open to anyone holding the link. */
export interface InvitePreviewResponse {
  courseTitle: string;
  teacherName: string;
}

/** `GET /v1/invites/{token}/standing`. `courseId` is set only for `ACTIVE`. */
export interface InviteStandingResponse {
  standing: InviteStanding;
  courseId: string | null;
}

/** `POST /v1/invites/{token}/accept`. */
export interface InviteAcceptResponse {
  courseId: string;
}
