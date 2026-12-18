const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");

const { ethers, network, artifacts } = hre;

let forum;
let owner;
let other;
let computePostRecordHash;
let computeCommentRecordHash;
let artifact;

async function deployForum() {
  const Forum = await ethers.getContractFactory("Forum");
  forum = await Forum.deploy();
  await forum.waitForDeployment();
}

function arr(value) {
  return Array.from(value);
}

function findEvent(contract, receipt, eventName) {
  for (const log of receipt.logs) {
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed && parsed.name === eventName) return parsed;
    } catch {
      // Not a Forum event.
    }
  }
  throw new Error(`Event ${eventName} not found`);
}

function findRevertData(error) {
  const candidates = [
    error?.data,
    error?.error?.data,
    error?.info?.error?.data,
    error?.revert?.data,
    error?.value?.data,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string") return candidate;
    if (candidate && typeof candidate.data === "string") return candidate.data;
  }

  const message = String(error?.message || "");
  const match = message.match(/0x[0-9a-fA-F]{8,}/);
  return match ? match[0] : null;
}

async function assertRevertWith(promise, errorName) {
  let error;
  try {
    await promise;
    assert.fail(`Expected revert with ${errorName}`);
  } catch (caught) {
    error = caught;
  }

  const data = findRevertData(error);
  if (data) {
    try {
      const parsed = forum.interface.parseError(data);
      if (parsed) {
        assert.equal(parsed.name, errorName);
        return;
      }
    } catch {
      // Fall through to checking the error message.
    }
  }

  assert.match(
    String(error?.message || ""),
    new RegExp(errorName),
    `Expected custom error ${errorName}, got: ${error?.message}`,
  );
}

before(async () => {
  const hashModule = await import("../shared/record-hash.mjs");
  computePostRecordHash = hashModule.computePostRecordHash;
  computeCommentRecordHash = hashModule.computeCommentRecordHash;
  artifact = await artifacts.readArtifact("Forum");
});

beforeEach(async () => {
  [owner, other] = await ethers.getSigners();
  await deployForum();
});

describe("Forum", () => {
  it("starts with no posts or comments", async () => {
    assert.equal(await forum.postCount(), 0n);
    assert.equal(await forum.commentCount(), 0n);
  });

  it("creates a post with msg.sender, block timestamp, stored text and matching hash", async () => {
    const title = "标题 😀";
    const content = "第一行\n第二行 with UTF-8 内容";
    const tx = await forum.connect(owner).createPost(title, content);
    const receipt = await tx.wait(1);

    assert.equal(await forum.postCount(), 1n);
    assert.equal(await forum.commentCount(), 0n);

    const post = await forum.getPost(1n);
    const block = await ethers.provider.getBlock(receipt.blockNumber);

    assert.equal(post[0], owner.address);
    assert.equal(post[1], BigInt(block.timestamp));
    assert.equal(post[2], title);
    assert.equal(post[3], content);

    const expectedHash = computePostRecordHash({
      postId: 1n,
      author: owner.address,
      createdAt: post[1],
      title,
      content,
    });
    assert.equal(post[4], expectedHash);

    const event = findEvent(forum, receipt, "PostCreated");
    assert.equal(event.args[0], 1n);
    assert.equal(event.args[1], owner.address);
    assert.equal(event.args[2], post[1]);
    assert.equal(event.args[3], post[4]);
  });

  it("uses the block timestamp and different authors for different accounts", async () => {
    await network.provider.send("evm_setAutomine", [false]);
    await network.provider.send("evm_mine");

    await forum.connect(owner).createPost("owner post", "content");
    await forum.connect(other).createPost("other post", "content");
    await network.provider.send("evm_mine");
    await network.provider.send("evm_setAutomine", [true]);

    const posts = await forum.getPosts(0n, 10n);
    assert.deepEqual(arr(posts[0]), [2n, 1n]);
    const postOne = await forum.getPost(1n);
    const postTwo = await forum.getPost(2n);
    assert.equal(postOne[0], owner.address);
    assert.equal(postTwo[0], other.address);
    assert.equal(postOne[1], postTwo[1]);
    assert.equal(postOne[1], BigInt((await ethers.provider.getBlock("latest")).timestamp));
  });

  it("rejects empty or whitespace-only titles and bodies", async () => {
    await assertRevertWith(forum.createPost("", "body"), "EmptyTitle");
    await assertRevertWith(forum.createPost(" \t\n", "body"), "EmptyTitle");
    await assertRevertWith(forum.createPost("\u3000", "body"), "EmptyTitle");
    await assertRevertWith(forum.createPost("title", ""), "EmptyContent");
    await assertRevertWith(forum.createPost("title", " \n\t"), "EmptyContent");
    await assertRevertWith(forum.createPost("title", "\u3000\u00a0"), "EmptyContent");
    assert.equal(await forum.postCount(), 0n);
  });

  it("rejects titles, bodies and comments over their byte limits", async () => {
    const maxTitle = "a".repeat(120);
    const tooLongTitle = "a".repeat(121);
    const maxBody = "b".repeat(6000);
    const tooLongBody = "b".repeat(6001);
    const maxComment = "c".repeat(1200);
    const tooLongComment = "c".repeat(1201);

    await forum.createPost(maxTitle, maxBody);
    assert.equal((await forum.getPost(1n))[2], maxTitle);
    assert.equal((await forum.getPost(1n))[3], maxBody);

    await assertRevertWith(forum.createPost(tooLongTitle, "body"), "TitleTooLong");
    await assertRevertWith(forum.createPost("title", tooLongBody), "ContentTooLong");
    await assertRevertWith(forum.createComment(1n, ""), "EmptyComment");
    await assertRevertWith(forum.createComment(1n, " \n"), "EmptyComment");

    await forum.createComment(1n, maxComment);
    assert.equal((await forum.getComment(1n))[3], maxComment);
    await assertRevertWith(forum.createComment(1n, tooLongComment), "CommentTooLong");
  });

  it("measures limits in UTF-8 bytes, not characters", async () => {
    // "测" is 3 bytes in UTF-8, so 40 characters are exactly 120 bytes.
    await forum.createPost("测".repeat(40), "文".repeat(2000));
    assert.equal((await forum.getPost(1n))[2], "测".repeat(40));
    await assertRevertWith(forum.createPost("测".repeat(41), "body"), "TitleTooLong");
    await assertRevertWith(forum.createPost("title", "文".repeat(2001)), "ContentTooLong");
  });

  it("returns RecordNotFound-style errors for missing records", async () => {
    await assertRevertWith(forum.getPost(0n), "PostNotFound");
    await assertRevertWith(forum.getPost(1n), "PostNotFound");
    await assertRevertWith(forum.getComment(0n), "CommentNotFound");
    await assertRevertWith(forum.getComment(1n), "CommentNotFound");
    await assertRevertWith(forum.getCommentCount(1n), "PostNotFound");
    await assertRevertWith(forum.createComment(1n, "hello"), "PostNotFound");
  });

  it("stores comments under the correct post, with author, timestamp, hash and event", async () => {
    await forum.connect(owner).createPost("post", "body");
    const tx = await forum.connect(other).createComment(1n, "first comment");
    const receipt = await tx.wait(1);

    assert.equal(await forum.commentCount(), 1n);
    assert.equal(await forum.getCommentCount(1n), 1n);

    const comment = await forum.getComment(1n);
    const block = await ethers.provider.getBlock(receipt.blockNumber);
    assert.equal(comment[0], 1n);
    assert.equal(comment[1], other.address);
    assert.equal(comment[2], BigInt(block.timestamp));
    assert.equal(comment[3], "first comment");

    const expectedHash = computeCommentRecordHash({
      postId: 1n,
      commentId: 1n,
      author: other.address,
      createdAt: comment[2],
      content: comment[3],
    });
    assert.equal(comment[4], expectedHash);

    const event = findEvent(forum, receipt, "CommentCreated");
    assert.equal(event.args[0], 1n);
    assert.equal(event.args[1], 1n);
    assert.equal(event.args[2], other.address);
    assert.equal(event.args[3], comment[2]);
    assert.equal(event.args[4], comment[4]);
  });

  it("paginates posts newest-first and reports comment counts", async () => {
    await forum.createPost("post 1", "body 1");
    await forum.createPost("post 2", "body 2");
    await forum.createPost("post 3", "body 3");
    await forum.createComment(1n, "comment on 1");
    await forum.createComment(1n, "second comment on 1");

    const firstPage = await forum.getPosts(0n, 2n);
    assert.deepEqual(arr(firstPage[0]), [3n, 2n]);
    assert.deepEqual(arr(firstPage[1]), [owner.address, owner.address]);
    assert.deepEqual(arr(firstPage[3]), ["post 3", "post 2"]);
    assert.deepEqual(arr(firstPage[4]), [0n, 0n]);

    const secondPage = await forum.getPosts(2n, 2n);
    assert.deepEqual(arr(secondPage[0]), [1n]);
    assert.deepEqual(arr(secondPage[3]), ["post 1"]);
    assert.deepEqual(arr(secondPage[4]), [2n]);

    const emptyPage = await forum.getPosts(3n, 2n);
    assert.deepEqual(arr(emptyPage[0]), []);

    await assertRevertWith(forum.getPosts(0n, 0n), "InvalidPageLimit");
    await assertRevertWith(forum.getPosts(0n, 51n), "InvalidPageLimit");
  });

  it("paginates comments in creation order", async () => {
    await forum.createPost("post", "body");
    await forum.createComment(1n, "comment 1");
    await forum.createComment(1n, "comment 2");
    await forum.createComment(1n, "comment 3");

    const page = await forum.getComments(1n, 1n, 2n);
    assert.deepEqual(arr(page[0]), [2n, 3n]);
    assert.deepEqual(arr(page[3]), ["comment 2", "comment 3"]);
    assert.deepEqual(
      arr(page[4]),
      [
        computeCommentRecordHash({
          postId: 1n,
          commentId: 2n,
          author: owner.address,
          createdAt: (await forum.getComment(2n))[2],
          content: "comment 2",
        }),
        computeCommentRecordHash({
          postId: 1n,
          commentId: 3n,
          author: owner.address,
          createdAt: (await forum.getComment(3n))[2],
          content: "comment 3",
        }),
      ],
    );

    const emptyPage = await forum.getComments(1n, 3n, 2n);
    assert.deepEqual(arr(emptyPage[0]), []);
    await assertRevertWith(forum.getComments(1n, 0n, 0n), "InvalidPageLimit");
    await assertRevertWith(forum.getComments(2n, 0n, 10n), "PostNotFound");
  });

  it("keeps the ABI non-upgradeable and free of privileged mutation functions", async () => {
    const functionItems = artifact.abi.filter((item) => item.type === "function");
    const mutatingFunctions = functionItems
      .filter((item) => item.stateMutability !== "view" && item.stateMutability !== "pure")
      .map((item) => item.name)
      .sort();

    assert.deepEqual(mutatingFunctions, ["createComment", "createPost"]);

    const forbidden = [
      "owner",
      "admin",
      "update",
      "delete",
      "remove",
      "pause",
      "upgrade",
      "set",
    ];
    const names = functionItems.map((item) => item.name.toLowerCase());
    for (const name of names) {
      for (const part of forbidden) {
        assert.equal(
          name.includes(part),
          false,
          `Forbidden ABI function found: ${name}`,
        );
      }
    }
    assert.equal(artifact.abi.some((item) => item.type === "receive"), false);
    assert.equal(artifact.abi.some((item) => item.type === "fallback"), false);
    assert.deepEqual(
      artifact.abi.filter((item) => item.type === "error").map((item) => item.name).sort(),
      [
        "CommentNotFound",
        "CommentTooLong",
        "ContentTooLong",
        "EmptyComment",
        "EmptyContent",
        "EmptyTitle",
        "InvalidPageLimit",
        "PostNotFound",
        "TitleTooLong",
      ],
    );
  });

  it("source contains no self-destruct, delegatecall, upgrade or admin entry points", async () => {
    const source = fs.readFileSync(
      path.join(__dirname, "..", "contracts", "Forum.sol"),
      "utf8",
    );
    for (const term of ["selfdestruct", "delegatecall", "suicide", "upgradeTo", "onlyOwner"]) {
      assert.equal(source.includes(term), false, `Unexpected source term: ${term}`);
    }
  });
});

