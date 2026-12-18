export interface DeploymentConfig {
  network: string;
  chainId: number;
  contractAddress: string;
  deploymentBlock: number;
  deploymentTxHash: string;
  deployedAt: string;
  deployer: string;
  rpcUrl: string;
}

export interface PostSummary {
  type: "post";
  id: bigint;
  author: string;
  createdAt: bigint;
  title: string;
  commentCount: bigint;
}

export interface PostRecord {
  type: "post";
  id: bigint;
  author: string;
  createdAt: bigint;
  title: string;
  content: string;
  recordHash: string;
}

export interface CommentRecord {
  type: "comment";
  id: bigint;
  postId: bigint;
  author: string;
  createdAt: bigint;
  content: string;
  recordHash: string;
}

export type VerifyTarget = PostRecord | CommentRecord;
