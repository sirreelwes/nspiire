-- Store what the platform said about a posted cut.
--
-- Until now a posted link was the creator's word and nothing else. The post id
-- is in the TikTok URL and the post list is fetched with the creator's own
-- access token, so the claim is checkable: the token proves the account, the
-- id proves the post.
--
-- Json rather than columns because the verdict is a reading taken at a moment
-- — counts that move, an outcome that can change when a post comes down, and
-- a per-requirement breakdown whose shape follows the brand's free-text brief.
-- verifiedAt is separate so "when was this true" is queryable without opening
-- the blob.

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "verification" JSONB,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);
