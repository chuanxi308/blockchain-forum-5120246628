import { verifyRecord } from "../../../shared/verify-record.mjs";
import type { CommentRecord, PostRecord, PostSummary, VerifyTarget } from "../types";
import { deployment, readProvider, requireReadForum } from "./contract";

export async function fetchPostCount(): Promise<bigint> {
  const forum = requireReadForum();
  return BigInt(await forum.postCount());
}

export async function fetchPosts(offset: number, limit: number): Promise<PostSummary[]> {
  const forum = requireReadForum();
  const result = await forum.getPosts(BigInt(offset), BigInt(limit));
  const ids = result[0] as ArrayLike<bigint>;
  const authors = result[1] as ArrayLike<string>;
  const createdAt = result[2] as ArrayLike<bigint>;
  const titles = result[3] as ArrayLike<string>;
  const commentCounts = result[4] as ArrayLike<bigint>;

  return Array.from({ length: ids.length }, (_, index) => ({
    type: "post",
    id: BigInt(ids[index]),
    author: String(authors[index]),
    createdAt: BigInt(createdAt[index]),
    title: String(titles[index]),
    commentCount: BigInt(commentCounts[index]),
  }));
}

export async function fetchPost(postId: bigint): Promise<PostRecord> {
  const forum = requireReadForum();
  const result = await forum.getPost(postId);
  return {
    type: "post",
    id: postId,
    author: String(result[0]),
    createdAt: BigInt(result[1]),
    title: String(result[2]),
    content: String(result[3]),
    recordHash: String(result[4]),
  };
}

export async function fetchCommentCount(postId: bigint): Promise<bigint> {
  const forum = requireReadForum();
  return BigInt(await forum.getCommentCount(postId));
}

export async function fetchComments(
  postId: bigint,
  offset: number,
  limit: number,
): Promise<CommentRecord[]> {
  const forum = requireReadForum();
  const result = await forum.getComments(postId, BigInt(offset), BigInt(limit));
  const ids = result[0] as ArrayLike<bigint>;
  const authors = result[1] as ArrayLike<string>;
  const createdAt = result[2] as ArrayLike<bigint>;
  const contents = result[3] as ArrayLike<string>;
  const recordHashes = result[4] as ArrayLike<string>;

  return Array.from({ length: ids.length }, (_, index) => ({
    type: "comment",
    id: BigInt(ids[index]),
    postId,
    author: String(authors[index]),
    createdAt: BigInt(createdAt[index]),
    content: String(contents[index]),
    recordHash: String(recordHashes[index]),
  }));
}

export async function verifyPostRecord(record: PostRecord) {
  const forum = requireReadForum();
  return verifyRecord({
    contract: forum,
    provider: readProvider,
    type: "post",
    id: record.id,
    expectedRecord: record,
    fromBlock: deployment.deploymentBlock ?? 0,
  });
}

export async function verifyCommentRecord(record: CommentRecord) {
  const forum = requireReadForum();
  return verifyRecord({
    contract: forum,
    provider: readProvider,
    type: "comment",
    id: record.id,
    expectedRecord: record,
    fromBlock: deployment.deploymentBlock ?? 0,
  });
}

export function verifyTarget(target: VerifyTarget) {
  return target.type === "post"
    ? verifyPostRecord(target)
    : verifyCommentRecord(target);
}
