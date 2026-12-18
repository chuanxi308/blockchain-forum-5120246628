export interface PostHashInput {
  postId: bigint | string | number;
  author: string;
  createdAt: bigint | string | number;
  title: string;
  content: string;
}

export interface CommentHashInput {
  postId: bigint | string | number;
  commentId: bigint | string | number;
  author: string;
  createdAt: bigint | string | number;
  content: string;
}

export function computePostRecordHash(input: PostHashInput): string;
export function computeCommentRecordHash(input: CommentHashInput): string;
