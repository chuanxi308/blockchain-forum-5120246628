// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title Forum
/// @notice 轻量级去中心化论坛的链上数据层。
/// @dev 只提供创建与读取接口。没有管理员、没有更新/删除、没有暂停、没有可升级代理。
contract Forum {
    uint256 public constant MAX_TITLE_BYTES = 120;
    uint256 public constant MAX_CONTENT_BYTES = 6000;
    uint256 public constant MAX_COMMENT_BYTES = 1200;
    uint256 public constant MAX_PAGE_SIZE = 50;

    struct Post {
        address author;
        uint64 createdAt;
        string title;
        string content;
        bytes32 recordHash;
    }

    struct Comment {
        uint256 postId;
        address author;
        uint64 createdAt;
        string content;
        bytes32 recordHash;
    }

    /// @notice 帖子总数；帖子 ID 从 1 开始，按创建顺序递增。
    uint256 public postCount;

    /// @notice 评论总数；评论 ID 从 1 开始，按创建顺序递增。
    uint256 public commentCount;

    mapping(uint256 => Post) private _posts;
    mapping(uint256 => Comment) private _comments;
    mapping(uint256 => uint256[]) private _postCommentIds;

    event PostCreated(
        uint256 indexed postId,
        address indexed author,
        uint64 createdAt,
        bytes32 recordHash
    );

    event CommentCreated(
        uint256 indexed postId,
        uint256 indexed commentId,
        address indexed author,
        uint64 createdAt,
        bytes32 recordHash
    );

    error EmptyTitle();
    error TitleTooLong(uint256 length, uint256 maxLength);
    error EmptyContent();
    error ContentTooLong(uint256 length, uint256 maxLength);
    error EmptyComment();
    error CommentTooLong(uint256 length, uint256 maxLength);
    error PostNotFound(uint256 postId);
    error CommentNotFound(uint256 commentId);
    error InvalidPageLimit(uint256 limit, uint256 maxLimit);

    /// @notice 发布帖子。作者与时间由合约根据交易和区块写入，不接受调用者指定。
    function createPost(
        string calldata title,
        string calldata content
    ) external returns (uint256 postId) {
        _validateTitle(title);
        _validateContent(content);

        postId = ++postCount;
        uint64 createdAt = uint64(block.timestamp);
        bytes32 recordHash = keccak256(
            abi.encode(postId, msg.sender, createdAt, title, content)
        );

        _posts[postId] = Post({
            author: msg.sender,
            createdAt: createdAt,
            title: title,
            content: content,
            recordHash: recordHash
        });

        emit PostCreated(postId, msg.sender, createdAt, recordHash);
    }

    /// @notice 对已存在的帖子发表评论。
    function createComment(
        uint256 postId,
        string calldata content
    ) external returns (uint256 commentId) {
        if (postId == 0 || postId > postCount) revert PostNotFound(postId);
        _validateComment(content);

        commentId = ++commentCount;
        uint64 createdAt = uint64(block.timestamp);
        bytes32 recordHash = keccak256(
            abi.encode(postId, commentId, msg.sender, createdAt, content)
        );

        _comments[commentId] = Comment({
            postId: postId,
            author: msg.sender,
            createdAt: createdAt,
            content: content,
            recordHash: recordHash
        });
        _postCommentIds[postId].push(commentId);

        emit CommentCreated(postId, commentId, msg.sender, createdAt, recordHash);
    }

    /// @notice 读取单条帖子。
    function getPost(
        uint256 postId
    )
        external
        view
        returns (
            address author,
            uint64 createdAt,
            string memory title,
            string memory content,
            bytes32 recordHash
        )
    {
        if (postId == 0 || postId > postCount) revert PostNotFound(postId);
        Post storage post = _posts[postId];
        return (post.author, post.createdAt, post.title, post.content, post.recordHash);
    }

    /// @notice 读取单条评论。
    function getComment(
        uint256 commentId
    )
        external
        view
        returns (
            uint256 postId,
            address author,
            uint64 createdAt,
            string memory content,
            bytes32 recordHash
        )
    {
        if (commentId == 0 || commentId > commentCount) {
            revert CommentNotFound(commentId);
        }
        Comment storage comment = _comments[commentId];
        return (
            comment.postId,
            comment.author,
            comment.createdAt,
            comment.content,
            comment.recordHash
        );
    }

    /// @notice 分页读取帖子摘要，按帖子 ID 倒序返回（最新在前）。
    function getPosts(
        uint256 offset,
        uint256 limit
    )
        external
        view
        returns (
            uint256[] memory ids,
            address[] memory authors,
            uint64[] memory createdAt,
            string[] memory titles,
            uint256[] memory commentCounts
        )
    {
        if (limit == 0 || limit > MAX_PAGE_SIZE) {
            revert InvalidPageLimit(limit, MAX_PAGE_SIZE);
        }

        if (offset >= postCount) {
            return (
                new uint256[](0),
                new address[](0),
                new uint64[](0),
                new string[](0),
                new uint256[](0)
            );
        }

        uint256 remaining = postCount - offset;
        uint256 size = limit < remaining ? limit : remaining;

        ids = new uint256[](size);
        authors = new address[](size);
        createdAt = new uint64[](size);
        titles = new string[](size);
        commentCounts = new uint256[](size);

        for (uint256 i = 0; i < size; i++) {
            uint256 postId = postCount - offset - i;
            Post storage post = _posts[postId];
            ids[i] = postId;
            authors[i] = post.author;
            createdAt[i] = post.createdAt;
            titles[i] = post.title;
            commentCounts[i] = _postCommentIds[postId].length;
        }
    }

    /// @notice 分页读取某帖子下的评论，按评论 ID 正序返回（较早在前）。
    function getComments(
        uint256 postId,
        uint256 offset,
        uint256 limit
    )
        external
        view
        returns (
            uint256[] memory ids,
            address[] memory authors,
            uint64[] memory createdAt,
            string[] memory contents,
            bytes32[] memory recordHashes
        )
    {
        if (postId == 0 || postId > postCount) revert PostNotFound(postId);
        if (limit == 0 || limit > MAX_PAGE_SIZE) {
            revert InvalidPageLimit(limit, MAX_PAGE_SIZE);
        }

        uint256[] storage allCommentIds = _postCommentIds[postId];
        if (offset >= allCommentIds.length) {
            return (
                new uint256[](0),
                new address[](0),
                new uint64[](0),
                new string[](0),
                new bytes32[](0)
            );
        }

        uint256 remaining = allCommentIds.length - offset;
        uint256 size = limit < remaining ? limit : remaining;

        ids = new uint256[](size);
        authors = new address[](size);
        createdAt = new uint64[](size);
        contents = new string[](size);
        recordHashes = new bytes32[](size);

        for (uint256 i = 0; i < size; i++) {
            uint256 commentId = allCommentIds[offset + i];
            Comment storage comment = _comments[commentId];
            ids[i] = commentId;
            authors[i] = comment.author;
            createdAt[i] = comment.createdAt;
            contents[i] = comment.content;
            recordHashes[i] = comment.recordHash;
        }
    }

    /// @notice 返回某帖子的评论总数。
    function getCommentCount(uint256 postId) external view returns (uint256) {
        if (postId == 0 || postId > postCount) revert PostNotFound(postId);
        return _postCommentIds[postId].length;
    }

    function _validateTitle(string calldata title) private pure {
        if (_isBlank(title)) revert EmptyTitle();
        uint256 length = bytes(title).length;
        if (length > MAX_TITLE_BYTES) {
            revert TitleTooLong(length, MAX_TITLE_BYTES);
        }
    }

    function _validateContent(string calldata content) private pure {
        if (_isBlank(content)) revert EmptyContent();
        uint256 length = bytes(content).length;
        if (length > MAX_CONTENT_BYTES) {
            revert ContentTooLong(length, MAX_CONTENT_BYTES);
        }
    }

    function _validateComment(string calldata content) private pure {
        if (_isBlank(content)) revert EmptyComment();
        uint256 length = bytes(content).length;
        if (length > MAX_COMMENT_BYTES) {
            revert CommentTooLong(length, MAX_COMMENT_BYTES);
        }
    }

    /// @dev 拒绝空串以及只包含空白字符的内容。
    /// 除 ASCII 空格外，还覆盖常见的 Unicode 空白（如全角空格、不换行空格）。
    function _isBlank(string memory value) private pure returns (bool) {
        bytes memory data = bytes(value);
        uint256 i = 0;

        while (i < data.length) {
            uint8 b = uint8(data[i]);

            // ASCII: space, tab, LF, CR
            if (b == 0x20 || b == 0x09 || b == 0x0A || b == 0x0D) {
                i += 1;
                continue;
            }

            // U+00A0 NO-BREAK SPACE: C2 A0
            if (b == 0xC2 && i + 1 < data.length && uint8(data[i + 1]) == 0xA0) {
                i += 2;
                continue;
            }

            // U+3000 IDEOGRAPHIC SPACE: E3 80 80
            if (
                b == 0xE3 &&
                i + 2 < data.length &&
                uint8(data[i + 1]) == 0x80 &&
                uint8(data[i + 2]) == 0x80
            ) {
                i += 3;
                continue;
            }

            // U+2000..U+200A, U+2028, U+2029, U+202F and U+205F
            if (b == 0xE2 && i + 2 < data.length) {
                uint8 b1 = uint8(data[i + 1]);
                uint8 b2 = uint8(data[i + 2]);
                if (b1 == 0x80) {
                    if (
                        (b2 >= 0x80 && b2 <= 0x8A) ||
                        b2 == 0xA8 ||
                        b2 == 0xA9 ||
                        b2 == 0xAF
                    ) {
                        i += 3;
                        continue;
                    }
                } else if (b1 == 0x81 && b2 == 0x9F) {
                    i += 3;
                    continue;
                }
            }

            return false;
        }

        return true;
    }
}
