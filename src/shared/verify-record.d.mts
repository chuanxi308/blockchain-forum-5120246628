import type { Contract, Provider } from "ethers";

export type RecordType = "post" | "comment";

export interface RecordLike {
  type?: RecordType;
  id: bigint | string | number;
  postId?: bigint | string | number;
  author: string;
  createdAt: bigint | string | number;
  title?: string;
  content: string;
  recordHash: string;
}

export interface SerializedRecord {
  type: RecordType;
  id: string;
  postId?: string;
  author: string;
  createdAt: string;
  title?: string;
  content: string;
  recordHash: string;
}

export interface VerifyDifference {
  field: string;
  expected: string;
  actual: string;
}

export interface VerifyChecks {
  exists: boolean;
  storedHashMatches: boolean;
  eventFound: boolean;
  eventAuthorMatches: boolean;
  eventTimestampMatches: boolean;
  eventHashMatches: boolean;
  blockTimestampMatches: boolean;
  expectedMatches: boolean | null;
}

export interface VerifyEvent {
  found: boolean;
  transactionHash: string;
  blockNumber: number;
  blockTimestamp: string | null;
  author: string;
  createdAt: string;
  recordHash: string;
}

export interface VerifyResult {
  type: RecordType;
  id: string;
  network: {
    chainId: string;
    name: string;
  };
  contractAddress: string;
  chain: SerializedRecord;
  expected: SerializedRecord | null;
  computedHash: string;
  checks: VerifyChecks;
  differences: VerifyDifference[];
  event: VerifyEvent | null;
  passed: boolean;
}

export function verifyRecord(params: {
  contract: Contract;
  provider: Provider;
  type: RecordType;
  id: bigint | string | number;
  expectedRecord?: RecordLike | null;
  fromBlock?: number | string;
}): Promise<VerifyResult>;
